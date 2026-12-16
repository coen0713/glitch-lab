/**
 * A finite state machine stored as a complete table: one entry per state and input combination.
 * The state diagram is a view of this table, so it can never be non-deterministic.
 */
export type StateId = string;

export interface Entry {
  /** Next state, '-' for an explicit don't-care, or null when the user has not defined it. */
  to: StateId | '-' | null;
  /** Mealy output bits for this transition, each '0', '1' or '-'. Unused for Moore. */
  out: string;
}

export interface State {
  id: StateId;
  name: string;
  x: number;
  y: number;
  /** Moore output bits. Unused for Mealy. */
  out: string;
  /** Indexed by input combination, first input as the most significant bit. */
  next: Entry[];
}

export interface Fsm {
  kind: 'moore' | 'mealy';
  inputs: string[];
  outputs: string[];
  states: State[];
  reset: StateId;
}

export const MAX_STATES = 16;
export const comboCount = (m: Pick<Fsm, 'inputs'>) => 1 << m.inputs.length;
export const comboText = (k: number, bits: number) =>
  bits ? k.toString(2).padStart(bits, '0') : '';
export const stateById = (m: Fsm, id: StateId) => m.states.find((s) => s.id === id);
export const nameOf = (m: Fsm, to: Entry['to']) =>
  to === '-' ? '-' : to === null ? '?' : (stateById(m, to)?.name ?? '?');
export const outputOf = (m: Fsm, s: State, k: number) =>
  m.kind === 'moore' ? s.out : s.next[k].out;

export interface Issue {
  level: 'error' | 'warning';
  text: string;
  state?: StateId;
}

export function reachable(m: Fsm): Set<StateId> {
  const seen = new Set<StateId>([m.reset]);
  for (const id of seen)
    for (const e of stateById(m, id)?.next ?? []) if (e.to && e.to !== '-') seen.add(e.to);
  return seen;
}

export function validate(m: Fsm): Issue[] {
  const out: Issue[] = [];
  if (!m.states.length) return [{ level: 'error', text: 'Add at least one state.' }];
  if (!stateById(m, m.reset)) out.push({ level: 'error', text: 'Choose a reset state.' });
  const names = new Set<string>();
  for (const s of m.states) {
    if (names.has(s.name))
      out.push({ level: 'error', text: `Two states are named ${s.name}.`, state: s.id });
    names.add(s.name);
    s.next.forEach((e, k) => {
      if (e.to === null)
        out.push({
          level: 'error',
          text: m.inputs.length
            ? `State ${s.name} has no transition for ${m.inputs.join('')}=${comboText(k, m.inputs.length)}.`
            : `State ${s.name} has no next state.`,
          state: s.id,
        });
    });
  }
  const live = reachable(m);
  for (const s of m.states)
    if (!live.has(s.id))
      out.push({
        level: 'warning',
        text: `State ${s.name} cannot be reached from the reset state.`,
        state: s.id,
      });
  return out;
}

export interface TraceStep {
  /** State during this cycle, or null once a don't-care transition was taken. */
  state: StateId | null;
  input: number;
  /** Expected output just before the clock edge. */
  out: string;
}

/** The behavioral model: what the diagram says should happen, one step per clock cycle. */
export function runFsm(m: Fsm, inputs: number[]): TraceStep[] {
  let at: StateId | null = m.reset;
  return inputs.map((input) => {
    const s = at === null ? undefined : stateById(m, at);
    if (!s) return { state: null, input, out: '-'.repeat(m.outputs.length) };
    const step = { state: at, input, out: outputOf(m, s, input) };
    const to = s.next[input].to;
    at = to === '-' ? null : to;
    return step;
  });
}

/** Builds a machine from a compact table, for examples and tests. */
export function fsmFromTable(
  kind: Fsm['kind'],
  inputs: string[],
  outputs: string[],
  rows: Record<string, { out?: string; next: string[]; outs?: string[]; at?: [number, number] }>,
): Fsm {
  const names = Object.keys(rows);
  const R = names.length > 8 ? 190 : 140;
  return {
    kind,
    inputs,
    outputs,
    reset: names[0],
    states: names.map((name, i) => {
      const a = (2 * Math.PI * i) / names.length - Math.PI / 2;
      const row = rows[name];
      const [x, y] = row.at ?? [
        Math.round(330 + 1.45 * R * Math.cos(a)),
        Math.round(R + 60 + R * Math.sin(a)),
      ];
      return {
        id: name,
        name,
        x,
        y,
        out: row.out ?? '0'.repeat(outputs.length),
        next: row.next.map((to, k) => ({ to, out: row.outs?.[k] ?? '0'.repeat(outputs.length) })),
      };
    }),
  };
}
