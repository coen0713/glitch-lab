import type { FFType, FlipFlop, Gate, Netlist } from '../netlist/types';
import { valueAt, type Waves } from '../sim/simulate';
import { edgeTime, type ClockPlan } from '../sim/stimulus';
import { fsmFromTable, type Fsm } from './model';
import { CLOCK, synthesizeFsm } from './synth';

export interface CounterSpec {
  bits: number;
  modulus: number;
  /** 'updown' adds an input U: 1 counts up and 0 counts down. */
  direction: 'up' | 'down' | 'updown';
  ff: Exclude<FFType, 'SR'>;
  style: 'sync' | 'ripple';
}

export const counterBits = (c: CounterSpec) =>
  Array.from({ length: c.bits }, (_, i) => `Q${c.bits - 1 - i}`);

/** Why a combination is not offered, or null when it is fine. */
export function counterProblem(c: CounterSpec): string | null {
  if (c.modulus < 2 || c.modulus > 1 << c.bits)
    return `With ${c.bits} bits, the modulus must be from 2 to ${1 << c.bits}.`;
  if (c.style === 'sync') return null;
  if (c.direction === 'updown') return 'Ripple counters here count one way. Pick up or down.';
  if (c.direction === 'down' && c.modulus !== 1 << c.bits)
    return 'A ripple down counter here uses the full range. Pick up, or synchronous.';
  return null;
}

export function counterFsm(c: CounterSpec): Fsm {
  const n = c.modulus;
  const rows = Object.fromEntries(
    Array.from({ length: n }, (_, i) => {
      const up = `S${(i + 1) % n}`;
      const down = `S${(i + n - 1) % n}`;
      const next = c.direction === 'updown' ? [down, up] : [c.direction === 'up' ? up : down];
      return [`S${i}`, { next }];
    }),
  );
  return fsmFromTable('moore', c.direction === 'updown' ? ['U'] : [], [], rows);
}

/**
 * Synchronous counters reuse the state machine synthesizer with one state per count.
 *
 * Ripple counters chain toggling flip-flops: each one is clocked by the previous output, so a
 * change has to travel down the chain. Counting up uses falling edges of Q, counting down uses
 * falling edges of Q'. A shorter modulus is made by decoding the modulus itself and clearing
 * every flip-flop asynchronously, which makes that count appear briefly.
 */
export function buildCounter(c: CounterSpec): Netlist {
  const names = counterBits(c);
  if (c.style === 'sync') {
    const n = synthesizeFsm(counterFsm(c), c.ff, 'binary').netlist;
    // A modulus that needs fewer bits leaves the upper flip-flops out of the circuit.
    return { ...n, outputs: n.ffs.map((f) => f.q) };
  }
  const gates: Gate[] = [];
  const partial = c.modulus < 1 << c.bits;
  if (partial) {
    const ones = names.filter((_, i) => (c.modulus >> (c.bits - 1 - i)) & 1);
    gates.push({ id: 'clear', type: 'NAND', inputs: ones, output: "CLR'", delay: 1 });
  }
  const ffs = names.map((q, i): FlipFlop => {
    const previous = names[i + 1];
    return {
      id: `ff:${q}`,
      type: c.ff,
      edge: 'neg',
      clk: previous ? (c.direction === 'up' ? previous : `${previous}'`) : CLOCK,
      inputs: c.ff === 'D' ? [`${q}'`] : c.ff === 'T' ? ['1'] : ['1', '1'],
      q,
      qn: `${q}'`,
      clearN: partial ? "CLR'" : undefined,
      tcq: 1,
      init: 0,
    };
  });
  return { inputs: [CLOCK], outputs: names, gates, ffs };
}

export interface CountSegment {
  t: number;
  text: string;
  /** True for a count that only appears while the flip-flops are still changing. */
  bad: boolean;
}

/** The count over time, marking transient values that are neither the old nor the new count. */
export function countWave(
  waves: Waves,
  bits: string[],
  plan: ClockPlan,
  end: number,
): CountSegment[] {
  const times = new Set([0, ...bits.flatMap((b) => waves[b].map((x) => x.t))]);
  const read = (t: number) => parseInt(bits.map((b) => valueAt(waves[b], t)).join(''), 2);
  const edges = Array.from({ length: plan.cycles }, (_, k) => edgeTime(plan, k));
  return [...times]
    .sort((a, b) => a - b)
    .map((t) => {
      const value = read(t);
      const k = edges.filter((e) => e <= t).length - 1;
      const from = k < 0 ? value : read(edges[k] - 0.5);
      const to = read((edges[k + 1] ?? end) - 0.5);
      return {
        t,
        text: Number.isNaN(value) ? 'X' : String(value),
        bad: value !== from && value !== to,
      };
    });
}
