import { describe, expect, it } from 'vitest';
import { nextQ, type FlipFlop, type Logic, type Netlist } from '../../src/engine/netlist/types';
import { simulate, type Stimulus } from '../../src/engine/sim/simulate';
import { clockedStimulus } from '../../src/engine/sim/stimulus';
import { ff } from '../helpers';

function run(f: FlipFlop, D: (0 | 1)[], extra: Stimulus['changes'] = [], init = {}) {
  const n: Netlist = { inputs: ['CLK', 'D', 'P', 'C'], outputs: ['Q'], gates: [], ffs: [f] };
  const plan = { clock: 'CLK', edge: f.edge, period: 10, cycles: D.length };
  const s = clockedStimulus(plan, { D });
  const initial = { ...s.initial, P: 1 as const, C: 1 as const, ...init };
  return simulate(n, { initial, changes: [...s.changes, ...extra] }).waves;
}
const controls = ff({ presetN: 'P', clearN: 'C' });

describe('flip-flops', () => {
  it.each([
    ['JK', '01 00 11 10'],
    ['SR', '01 00 11 XX'],
  ] as const)('%s follows its characteristic table', (type, want) => {
    const rows = [0, 1, 2, 3].map((m) =>
      [0, 1].map((q) => nextQ(type, [(m >> 1) & 1, m & 1] as Logic[], q as Logic)).join(''),
    );
    expect(rows.join(' ')).toBe(want);
  });
  it('D copies and T toggles', () => {
    expect([nextQ('D', [1], 0), nextQ('D', [0], 1)]).toEqual([1, 0]);
    expect([nextQ('T', [1], 0), nextQ('T', [1], 1), nextQ('T', [0], 1)]).toEqual([1, 0, 1]);
  });
  it('samples on the chosen edge and changes after clock-to-Q', () => {
    expect(run(ff({ tcq: 2 }), [1, 0, 1]).Q.map((c) => c.t)).toEqual([0, 7, 17, 27]);
    const neg = run(ff({ edge: 'neg' }), [1, 0]);
    expect(neg.CLK[0].v).toBe(1);
    expect(neg.Q.map((c) => c.t)).toEqual([0, 6, 16]);
    expect(neg["Q'"].map((c) => c.v)).toEqual([1, 0, 1]);
  });
  it('uses the value from before the edge when D changes at the same instant', () => {
    const n: Netlist = { inputs: ['CLK', 'D'], outputs: ['Q'], gates: [], ffs: [ff()] };
    const r = simulate(n, {
      initial: { CLK: 0, D: 0 },
      changes: [
        { t: 5, net: 'D', v: 1 },
        { t: 5, net: 'CLK', v: 1 },
      ],
    });
    expect(r.waves.Q).toEqual([{ t: 0, v: 0 }]);
  });
  it('obeys active-low preset and clear without a clock edge', () => {
    const w = run(
      controls,
      [0, 0, 0],
      [
        { t: 7, net: 'P', v: 0 },
        { t: 8, net: 'P', v: 1 },
        { t: 12, net: 'C', v: 0 },
      ],
    );
    expect(w.Q).toEqual([
      { t: 0, v: 0 },
      { t: 8, v: 1 },
      { t: 13, v: 0 },
    ]);
    expect(run(controls, [0], [], { P: 0 }).Q[0].v).toBe(1);
    expect(run(controls, [0], [], { P: 0, C: 0 }).Q[0].v).toBe('X');
  });
  it('shifts one stage per clock when flip-flops are chained', () => {
    const n: Netlist = {
      inputs: ['CLK', 'D'],
      outputs: ['Q2'],
      gates: [],
      ffs: [
        ff({ id: 'a', q: 'Q1', qn: undefined }),
        ff({ id: 'b', inputs: ['Q1'], q: 'Q2', qn: undefined }),
      ],
    };
    const plan = { clock: 'CLK', edge: 'pos' as const, period: 10, cycles: 4 };
    const { waves } = simulate(n, clockedStimulus(plan, { D: [1, 0, 0, 0] }));
    expect(waves.Q1.map((c) => c.t)).toEqual([0, 6, 16]);
    expect(waves.Q2.map((c) => c.t)).toEqual([0, 16, 26]);
  });
});
