import { minimize } from '../boolean/minimize';
import { indicesOf } from '../boolean/func';
import type { BoolFunc, Cell, Cover, Cube } from '../boolean/types';
import { synthesize } from '../netlist/synth';
import { FF_PINS, type FFType, type NetId, type Netlist } from '../netlist/types';
import { encodeStates, excitation, type Encoding, type EncodingKind } from './encode';
import { comboCount, outputOf, type Fsm, type State } from './model';

export const CLOCK = 'CLK';

export interface TableRow {
  state: State;
  code: string;
  input: number;
  next: string;
  /** One group of input values per flip-flop, most significant flip-flop first. */
  pins: Cell[][];
  out: string;
}

export interface Equation {
  name: NetId;
  vars: string[];
  cover: Cover;
  /** The truth table behind a K-map. Missing for one-hot machines, which are read off the arcs. */
  func?: BoolFunc;
}

export interface FsmSynthesis {
  encoding: Encoding;
  ff: FFType;
  /** Flip-flop outputs, most significant first. */
  stateVars: string[];
  rows: TableRow[];
  equations: Equation[];
  /** True when the equations came from inspecting the arcs instead of K-maps. */
  byInspection: boolean;
  netlist: Netlist;
}

/** State variable names that do not collide with the machine's own signals. */
function stateNames(m: Fsm, bits: number): string[] {
  const taken = [...m.inputs, ...m.outputs];
  const letter = ['Q', 'Y', 'W'].find((l) => !taken.some((t) => t.startsWith(l))) ?? 'QQ';
  return Array.from({ length: bits }, (_, i) => `${letter}${bits - 1 - i}`);
}

export function synthesizeFsm(
  m: Fsm,
  ff: FFType,
  kind: EncodingKind,
  custom?: Encoding,
): FsmSynthesis {
  const encoding = encodeStates(m, kind, custom);
  const bits = encoding[m.states[0].id].length;
  const stateVars = stateNames(m, bits);
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);

  const rows: TableRow[] = m.states.flatMap((state) =>
    combos.map((input) => {
      const code = encoding[state.id];
      const { to } = state.next[input];
      const next = to === null || to === '-' ? '-'.repeat(bits) : encoding[to];
      const pins = [...code].map((q, i): Cell[] =>
        next[i] === '-'
          ? FF_PINS[ff].map(() => 'X')
          : excitation(ff, Number(q) as 0 | 1, Number(next[i]) as 0 | 1),
      );
      return { state, code, input, next, pins, out: outputOf(m, state, input) };
    }),
  );

  const byInspection = kind === 'onehot';
  const equations = byInspection
    ? inspectOneHot(m, ff, stateVars)
    : equationsFromTable(m, ff, stateVars, rows);

  const complements = Object.fromEntries(stateVars.map((v) => [v, `${v}'`]));
  const logic = synthesize(equations, 'basic', complements);
  // A flip-flop input that is a constant or a plain signal needs a wire, not a gate.
  const direct = new Map<NetId, NetId>();
  const gates = logic.gates.filter((g) => {
    if (g.type !== 'BUF' || m.outputs.includes(g.output)) return true;
    direct.set(g.output, g.inputs[0]);
    return false;
  });
  const resetCode = encoding[m.reset] ?? '0'.repeat(bits);
  const netlist: Netlist = {
    inputs: [...m.inputs, CLOCK],
    outputs: m.outputs,
    gates,
    ffs: stateVars.map((q, i) => ({
      id: `ff:${q}`,
      type: ff,
      edge: 'pos',
      clk: CLOCK,
      inputs: FF_PINS[ff].map((p) => {
        const pin = `${p}${q.slice(1)}`;
        return direct.get(pin) ?? pin;
      }),
      q,
      qn: `${q}'`,
      tcq: 1,
      init: resetCode[i] === '1' ? 1 : 0,
    })),
  };
  return { encoding, ff, stateVars, rows, equations, byInspection, netlist };
}

const outputCell = (c: string): Cell => (c === '-' ? 'X' : c === '1' ? 1 : 0);

/** Fills one K-map per flip-flop input and output. Unused state codes are don't-cares. */
function equationsFromTable(m: Fsm, ff: FFType, stateVars: string[], rows: TableRow[]): Equation[] {
  const vars = [...stateVars, ...m.inputs];
  const build = (name: string, over: string[], value: (r: TableRow) => Cell): Equation => {
    const cells: Cell[] = Array.from({ length: 1 << over.length }, () => 'X');
    for (const r of rows) {
      const state = parseInt(r.code, 2);
      const index = over.length === vars.length ? (state << m.inputs.length) | r.input : state;
      cells[index] = value(r);
    }
    const func = { vars: over, cells };
    return { name, vars: over, cover: minimize(func, 'SOP').cover, func };
  };
  const inputs = stateVars.flatMap((q, i) =>
    FF_PINS[ff].map((p, k) => build(`${p}${q.slice(1)}`, vars, (r) => r.pins[i][k])),
  );
  const outputs = m.outputs.map((name, i) =>
    build(name, m.kind === 'moore' ? stateVars : vars, (r) => outputCell(r.out[i])),
  );
  return [...inputs, ...outputs];
}

/**
 * One-hot equations straight from the diagram: a state's flip-flop turns on for every arc that
 * enters it. With up to 18 variables this is far beyond a K-map, and nobody does it that way.
 */
function inspectOneHot(m: Fsm, ff: FFType, stateVars: string[]): Equation[] {
  const n = stateVars.length;
  const inBits = m.inputs.length;
  const vars = [...stateVars, ...m.inputs];
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);
  // State i drives bit i, and the variable list runs from the highest bit down.
  const stateBit = (i: number) => 1 << (inBits + i);

  /** Minimal input condition for a set of combinations, optionally ANDed with a state bit. */
  const when = (i: number | null, on: number[], free: number[]): Cube[] => {
    const cells = combos.map((k): Cell => (on.includes(k) ? 1 : free.includes(k) ? 'X' : 0));
    if (!indicesOf({ vars: m.inputs, cells }, 1).length) return [];
    const bit = i === null ? 0 : stateBit(i);
    return minimize({ vars: m.inputs, cells }, 'SOP').cover.cubes.map((c) => ({
      mask: c.mask | bit,
      value: c.value | bit,
    }));
  };
  const arcs = (from: number, test: (to: string) => boolean) => {
    const next = m.states[from].next;
    return when(
      from,
      combos.filter((k) => next[k].to !== '-' && next[k].to !== null && test(next[k].to!)),
      combos.filter((k) => next[k].to === '-'),
    );
  };
  const sop = (name: string, cubes: Cube[], over = vars): Equation => ({
    name,
    vars: over,
    cover: { form: 'SOP', cubes },
  });

  const equations: Equation[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const id = m.states[i].id;
    const enter = m.states.flatMap((_, j) => (j === i ? [] : arcs(j, (to) => to === id)));
    const stay = arcs(i, (to) => to === id);
    const leave = arcs(i, (to) => to !== id);
    // While state i is off, K is a don't-care, so the state literal can be dropped.
    const leaveK = leave.map((c) => ({
      mask: c.mask & ~stateBit(i),
      value: c.value & ~stateBit(i),
    }));
    if (ff === 'D') equations.push(sop(`D${i}`, [...enter, ...stay]));
    if (ff === 'T') equations.push(sop(`T${i}`, [...enter, ...leave]));
    if (ff === 'JK') equations.push(sop(`J${i}`, enter), sop(`K${i}`, leaveK));
    if (ff === 'SR') equations.push(sop(`S${i}`, enter), sop(`R${i}`, leave));
  }
  m.outputs.forEach((name, b) => {
    const cubes = m.states.flatMap((s, i) =>
      m.kind === 'moore'
        ? s.out[b] === '1'
          ? [{ mask: stateBit(i), value: stateBit(i) }]
          : []
        : when(
            i,
            combos.filter((k) => s.next[k].out[b] === '1'),
            combos.filter((k) => s.next[k].out[b] === '-'),
          ),
    );
    equations.push(sop(name, cubes));
  });
  return equations;
}
