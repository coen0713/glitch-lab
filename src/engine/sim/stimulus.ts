import type { NetId } from '../netlist/types';
import type { Stimulus } from './simulate';

export class StimulusError extends Error {}

/**
 * Parses `ABCD: 0111 @0, 1111 @5`. Each entry sets every listed input at the given time.
 * Multi-letter names are separated by commas, for example `X1,X0: 01 @0`.
 */
export function parseStimulus(text: string, inputs: NetId[]): Stimulus {
  const m = /^\s*([^:]+):(.*)$/s.exec(text);
  if (!m)
    throw new StimulusError('Start with the input names and a colon, for example "AB: 01 @0".');
  const raw = m[1].trim();
  const names = raw.includes(',') ? raw.split(',').map((s) => s.trim()) : splitNames(raw, inputs);
  const unknown = names.find((n) => !inputs.includes(n));
  if (unknown !== undefined)
    throw new StimulusError(`"${unknown}" is not an input of this circuit (${inputs.join(', ')}).`);
  const stim: Stimulus = { initial: Object.fromEntries(inputs.map((i) => [i, 0])), changes: [] };
  const now = { ...stim.initial };
  let last = -1;
  m[2].split(',').forEach((part, k) => {
    const entry = part.trim();
    const e = /^([01\s]+)@\s*(\d+)$/.exec(entry);
    if (!e)
      throw new StimulusError(`Write each step as "values @time". Could not read "${entry}".`);
    const bits = e[1].replace(/\s/g, '');
    const t = Number(e[2]);
    if (bits.length !== names.length)
      throw new StimulusError(
        `"${entry}" needs ${names.length} value${names.length === 1 ? '' : 's'}, one per input.`,
      );
    if (k === 0 && t !== 0) throw new StimulusError('The first step must be at time 0.');
    if (t <= last) throw new StimulusError(`Times must increase, but ${t} comes after ${last}.`);
    last = t;
    names.forEach((n, i) => {
      const v = bits[i] === '1' ? 1 : 0;
      if (k === 0) stim.initial[n] = v;
      else if (now[n] !== v) stim.changes.push({ t, net: n, v });
      now[n] = v;
    });
  });
  return stim;
}

/** Greedy match, so multi-letter names such as X1X0 also work without commas. */
function splitNames(raw: string, inputs: NetId[]): string[] {
  const sorted = [...inputs].sort((a, b) => b.length - a.length);
  const out: string[] = [];
  for (let rest = raw.replace(/\s/g, ''); rest;) {
    const hit = sorted.find((i) => rest.startsWith(i)) ?? rest[0];
    out.push(hit);
    rest = rest.slice(hit.length);
  }
  return out;
}

export function formatStimulus(stim: Stimulus, inputs: NetId[]): string {
  const now = { ...stim.initial };
  const bits = () => inputs.map((i) => now[i] ?? 0).join('');
  const steps = [`${bits()} @0`];
  const times = [...new Set(stim.changes.map((c) => c.t))].sort((a, b) => a - b);
  for (const t of times) {
    for (const c of stim.changes) if (c.t === t) now[c.net] = c.v;
    steps.push(`${bits()} @${t}`);
  }
  const names = inputs.some((i) => i.length > 1) ? inputs.join(',') : inputs.join('');
  return `${names}: ${steps.join(', ')}`;
}

/** Flips one input at time `t`. Doing it twice at the same time undoes it. */
export function toggleInputAt(stim: Stimulus, net: NetId, t: number): Stimulus {
  if (t <= 0) return { ...stim, initial: { ...stim.initial, [net]: stim.initial[net] ? 0 : 1 } };
  const existing = stim.changes.find((c) => c.net === net && c.t === t);
  if (existing) return { ...stim, changes: stim.changes.filter((c) => c !== existing) };
  const earlier = stim.changes.filter((c) => c.net === net && c.t < t).sort((a, b) => b.t - a.t)[0];
  const v: 0 | 1 = (earlier ? earlier.v : (stim.initial[net] ?? 0)) ? 0 : 1;
  return { ...stim, changes: [...stim.changes, { t, net, v }].sort((a, b) => a.t - b.t) };
}

export interface ClockPlan {
  clock: NetId;
  edge: 'pos' | 'neg';
  period: number;
  cycles: number;
}

/** Time of active clock edge `k`. Inputs change half a period earlier, at `k * period`. */
export const edgeTime = (p: ClockPlan, k: number) => k * p.period + Math.ceil(p.period / 2);

/** Builds a free-running clock plus one input value per cycle. */
export function clockedStimulus(p: ClockPlan, sequences: Record<NetId, (0 | 1)[]>): Stimulus {
  const idle = p.edge === 'pos' ? 0 : 1;
  const stim: Stimulus = { initial: { [p.clock]: idle }, changes: [] };
  for (const [net, seq] of Object.entries(sequences)) {
    let now: 0 | 1 = seq[0] ?? 0;
    stim.initial[net] = now;
    for (let k = 1; k < Math.min(p.cycles, seq.length); k++) {
      if (seq[k] !== now) stim.changes.push({ t: k * p.period, net, v: seq[k] });
      now = seq[k];
    }
  }
  for (let k = 0; k < p.cycles; k++) {
    stim.changes.push({ t: edgeTime(p, k), net: p.clock, v: idle ? 0 : 1 });
    stim.changes.push({ t: (k + 1) * p.period, net: p.clock, v: idle });
  }
  return stim;
}
