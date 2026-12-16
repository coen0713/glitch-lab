import type { Netlist, NetId } from '../netlist/types';
import { simulate, valueAt, type SimOptions, type SimResult, type Stimulus } from './simulate';

export interface Glitch {
  net: NetId;
  /**
   * static0 / static1: the signal should have stayed at 0 / 1 but pulsed.
   * dynamic: the signal should have changed once but changed three or more times.
   */
  kind: 'static0' | 'static1' | 'dynamic';
  start: number;
  end: number;
  width: number;
  /** When the input change that caused it happened. */
  cause: number;
}

/**
 * Flags unwanted pulses. The run is split at each input change, and within one interval the
 * first and last values are compared: any extra transition in between is a glitch.
 */
export function detectGlitches(res: SimResult, stim: Stimulus, nets: NetId[]): Glitch[] {
  const times = [...new Set(stim.changes.map((c) => c.t))].sort((a, b) => a - b);
  const out: Glitch[] = [];
  for (const net of nets) {
    const wave = res.waves[net] ?? [];
    times.forEach((cause, i) => {
      const end = times[i + 1] ?? Infinity;
      const inside = wave.filter((c) => c.t >= cause && c.t < end);
      if (inside.length < 2) return;
      const first = valueAt(wave, cause - 0.5);
      const last = inside.at(-1)!.v;
      if (first === 'X' || last === 'X') return;
      const stable = first === last;
      const kind = !stable ? 'dynamic' : first ? 'static1' : 'static0';
      // In a dynamic hazard the first transition is the wanted one.
      for (let k = stable ? 0 : 1; k + 1 < inside.length; k += 2) {
        const [start, stop] = [inside[k].t, inside[k + 1].t];
        out.push({ net, kind, start, end: stop, width: stop - start, cause });
      }
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

export interface FoundHazard {
  kind: Glitch['kind'];
  variable: NetId;
  output: NetId;
  from: 0 | 1;
  initial: Record<NetId, 0 | 1>;
  glitch: Glitch;
  text: string;
}

export const MAX_SEARCH_INPUTS = 8;
const KIND_NAME = { static0: 'Static-0', static1: 'Static-1', dynamic: 'Dynamic' };

/**
 * Finds hazards in any combinational circuit by simulating every single-input change.
 * Unlike the cover-based analysis, this depends on the actual gate delays.
 */
export function searchHazards(n: Netlist, opts: SimOptions): FoundHazard[] {
  if (n.ffs.length || n.inputs.length > MAX_SEARCH_INPUTS) return [];
  const out: FoundHazard[] = [];
  for (const variable of n.inputs)
    for (let m = 0; m < 1 << n.inputs.length; m++) {
      const initial = Object.fromEntries(
        n.inputs.map((x, i) => [x, ((m >> (n.inputs.length - 1 - i)) & 1) as 0 | 1]),
      );
      const from = initial[variable];
      const stim: Stimulus = { initial, changes: [{ t: 1, net: variable, v: from ? 0 : 1 }] };
      const res = simulate(n, stim, opts);
      if (res.oscillates) continue;
      const [glitch] = detectGlitches(res, stim, n.outputs);
      if (!glitch) continue;
      const others = n.inputs.filter((i) => i !== variable).map((i) => `${i}=${initial[i]}`);
      out.push({
        kind: glitch.kind,
        variable,
        output: glitch.net,
        from,
        initial,
        glitch,
        text: `${KIND_NAME[glitch.kind]} hazard on ${glitch.net} when ${variable} goes ${from}→${from ? 0 : 1}${others.length ? ` with ${others.join(', ')}` : ''}.`,
      });
    }
  return out;
}

/**
 * A stimulus that exercises one hazard in both directions: the variable changes, the circuit
 * settles, and the variable changes back. The direction that glitches with the current delays
 * goes first, because usually only one of the two does.
 */
export function hazardStimulus(
  n: Netlist,
  initial: Record<NetId, 0 | 1>,
  variable: NetId,
  opts: SimOptions,
): { stimulus: Stimulus; glitches: boolean } {
  const build = (from: 0 | 1): Stimulus => {
    const to = from ? 0 : 1;
    const start = { ...initial, [variable]: from };
    const probe = simulate(n, { initial: start, changes: [{ t: 1, net: variable, v: to }] }, opts);
    const back = 5 + Math.max(5, probe.lastChange + 3);
    return {
      initial: start,
      changes: [
        { t: 5, net: variable, v: to },
        { t: back, net: variable, v: from },
      ],
    };
  };
  const glitchesFirst = (s: Stimulus) =>
    detectGlitches(simulate(n, s, opts), s, n.outputs).some((g) => g.cause === 5);
  const falling = build(1);
  if (glitchesFirst(falling)) return { stimulus: falling, glitches: true };
  const rising = build(0);
  return glitchesFirst(rising)
    ? { stimulus: rising, glitches: true }
    : { stimulus: falling, glitches: false };
}
