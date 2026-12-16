import { describe, expect, it } from 'vitest';
import { settle, topoGates } from '../../src/engine/netlist/analyze';
import { evalGate, GATE_TYPES, type Gate, type Logic } from '../../src/engine/netlist/types';
import { rng } from '../../src/engine/problems/rng';
import { DEFAULT_SIM, simulate, valueAt, type Stimulus } from '../../src/engine/sim/simulate';
import { parseStimulus } from '../../src/engine/sim/stimulus';
import { comb, gate, inertial } from '../helpers';

describe('gates', () => {
  it.each([
    ['AND', '00000001'],
    ['OR', '01111111'],
    ['NAND', '11111110'],
    ['NOR', '10000000'],
    ['XOR', '01101001'],
    ['XNOR', '10010110'],
  ] as const)('%s has the right 3-input truth table', (type, want) => {
    const rows = Array.from({ length: 8 }, (_, m) =>
      evalGate(type, [(m >> 2) & 1, (m >> 1) & 1, m & 1] as Logic[]),
    );
    expect(rows.join('')).toBe(want);
  });
  it('propagates X only when the output is really unknown', () => {
    expect(evalGate('NOT', [1])).toBe(0);
    expect(evalGate('AND', ['X', 0])).toBe(0);
    expect(evalGate('OR', ['X', 0])).toBe('X');
  });
});

describe('event simulator', () => {
  it('delays each transition by the gate delay', () => {
    const n = comb(['A'], [gate('g1', 'NOT', ['A'], 'n', 2), gate('g2', 'BUF', ['n'], 'F', 3)]);
    const r = simulate(n, parseStimulus('A: 0 @0, 1 @4', ['A']));
    expect(r.waves.n.slice(1)).toEqual([{ t: 6, v: 0 }]);
    expect(r.waves.F.slice(1)).toEqual([{ t: 9, v: 0 }]);
    expect(r.lastChange).toBe(9);
  });
  it('adds wire delay to every gate input', () => {
    const n = comb(['A'], [gate('g1', 'NOT', ['A'], 'F', 2)]);
    const r = simulate(n, parseStimulus('A: 0 @0, 1 @4', ['A']), { ...DEFAULT_SIM, wireDelay: 3 });
    expect(r.waves.F[1]).toEqual({ t: 9, v: 0 });
  });
  it('transport keeps short pulses; inertial drops only those shorter than the delay', () => {
    const n = comb(['A'], [gate('g', 'BUF', ['A'], 'F', 3)]);
    const times = (width: number, opts = DEFAULT_SIM) =>
      simulate(n, parseStimulus(`A: 0 @0, 1 @5, 0 @${5 + width}`, ['A']), opts).waves.F.map(
        (c) => c.t,
      );
    expect(times(2)).toEqual([0, 8, 10]);
    expect(times(2, inertial)).toEqual([0]);
    expect(times(3, inertial)).toEqual([0, 8, 11]);
    expect(times(4, inertial)).toEqual([0, 8, 12]);
  });
  it('inertial delay passes a lasting change that follows a filtered pulse', () => {
    const n = comb(['A'], [gate('g', 'BUF', ['A'], 'F', 3)]);
    const r = simulate(n, parseStimulus('A: 0 @0, 1 @5, 0 @6, 1 @7', ['A']), inertial);
    expect(r.waves.F.slice(1)).toEqual([{ t: 10, v: 1 }]);
  });
  it('evaluates once for simultaneous events, whatever their order', () => {
    const n = comb(['A', 'B'], [gate('g', 'XOR', ['A', 'B'], 'F')]);
    const s: Stimulus = {
      initial: { A: 0, B: 1 },
      changes: [
        { t: 3, net: 'A', v: 1 },
        { t: 3, net: 'B', v: 0 },
      ],
    };
    expect(simulate(n, s).waves.F).toEqual([{ t: 0, v: 1 }]);
    expect(simulate(n, { ...s, changes: [...s.changes].reverse() })).toEqual(simulate(n, s));
  });
  it('supports zero-delay gates and cuts off zero-delay oscillation', () => {
    const n = comb(['A'], [gate('g', 'NOT', ['A'], 'F', 0)]);
    expect(simulate(n, parseStimulus('A: 0 @0, 1 @2', ['A'])).waves.F[1]).toEqual({ t: 2, v: 0 });
    const ring = comb(['E'], [gate('g', 'NAND', ['E', 'F'], 'F', 0)]);
    expect(simulate(ring, parseStimulus('E: 0 @0, 1 @2', ['E'])).oscillates).toBe(true);
  });
  it('simulates feedback: a ring oscillator and an SR latch', () => {
    const ring = comb(['E'], [gate('g', 'NAND', ['E', 'F'], 'F', 2)]);
    const r = simulate(ring, parseStimulus('E: 0 @0, 1 @1', ['E']), { ...DEFAULT_SIM, until: 8 });
    expect(r.waves.F.map((c) => c.t)).toEqual([0, 3, 5, 7]);
    const latch = comb(
      ['S', 'R'],
      [gate('a', 'NOR', ['R', 'Qn'], 'Q'), gate('b', 'NOR', ['S', 'Q'], 'Qn')],
      ['Q'],
    );
    const l = simulate(latch, parseStimulus('SR: 01 @0, 00 @3, 10 @6, 00 @12', ['S', 'R']));
    expect([2, 5, 9, 20].map((t) => valueAt(l.waves.Q, t))).toEqual([0, 0, 1, 1]);
    expect(topoGates(latch).loop).toHaveLength(2);
  });
  it('always ends at the zero-delay steady state (random circuits, both delay models)', () => {
    const r = rng(3);
    const inputs = ['A', 'B', 'C', 'D'];
    for (let i = 0; i < 200; i++) {
      const nets = [...inputs];
      const gates = Array.from({ length: 8 }, (_, k): Gate => {
        const type = r.pick(GATE_TYPES);
        const count = type === 'NOT' || type === 'BUF' ? 1 : r.int(2, 4);
        const from = Array.from({ length: count }, () => r.pick(nets));
        nets.push(`n${k}`);
        return gate(`g${k}`, type, from, `n${k}`, r.int(0, 4));
      });
      const n = comb(inputs, gates, ['n7']);
      const stim: Stimulus = {
        initial: { A: 0, B: 1, C: 0, D: 1 },
        changes: Array.from({ length: 6 }, (_, k) => ({
          t: 1 + 2 * k,
          net: r.pick(inputs),
          v: r.int(0, 1) as 0 | 1,
        })),
      };
      const last = { ...stim.initial };
      stim.changes.forEach((c) => (last[c.net] = c.v));
      const want = settle(n, last);
      for (const opts of [DEFAULT_SIM, inertial]) {
        const { waves } = simulate(n, stim, opts);
        for (const net of nets) expect(waves[net].at(-1)!.v).toBe(want[net]);
      }
    }
  });
});
