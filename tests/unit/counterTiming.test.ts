import { describe, expect, it } from 'vitest';
import { moore101 } from '../../src/engine/examples/machines';
import { fsmTestbench, fsmToVerilog } from '../../src/engine/export/verilogFsm';
import { netlistToVerilog, verilogNames } from '../../src/engine/export/verilog';
import {
  buildCounter,
  countWave,
  counterProblem,
  type CounterSpec,
} from '../../src/engine/fsm/counter';
import { synthesizeFsm } from '../../src/engine/fsm/synth';
import { withDelays } from '../../src/engine/netlist/analyze';
import { simulate } from '../../src/engine/sim/simulate';
import { clockedStimulus, edgeTime, type ClockPlan } from '../../src/engine/sim/stimulus';
import { circuitTiming, safePeriod } from '../../src/engine/timing/criticalPath';
import { analyzeTiming, type TimingParams } from '../../src/engine/timing/setupHold';
import { comb, ff, gate, minimalCircuit } from '../helpers';

function count(c: CounterSpec, cycles: number, up: (0 | 1)[] = []) {
  const n = buildCounter(c);
  const plan: ClockPlan = {
    clock: 'CLK',
    edge: n.ffs[0].edge,
    period: Math.max(20, safePeriod(n)),
    cycles,
  };
  const { waves } = simulate(n, clockedStimulus(plan, c.direction === 'updown' ? { U: up } : {}));
  const end = cycles * plan.period;
  const bits = n.ffs.map((f) => f.q);
  const wave = countWave(waves, bits, plan, end);
  const at = (t: number) => wave.filter((s) => s.t <= t).at(-1)!.text;
  return {
    wave,
    settled: plan.cycles,
    values: Array.from({ length: cycles }, (_, k) => Number(at(edgeTime(plan, k) - 0.5))),
  };
}

describe('counters', () => {
  it.each(['T', 'JK', 'D'] as const)('synchronous %s counters follow any modulus', (type) => {
    for (let modulus = 2; modulus <= 16; modulus++) {
      const spec = { bits: 4, modulus, ff: type, style: 'sync' } as const;
      expect(count({ ...spec, direction: 'up' }, 18).values).toEqual(
        Array.from({ length: 18 }, (_, i) => i % modulus),
      );
      expect(count({ ...spec, direction: 'down' }, 5).values).toEqual(
        Array.from({ length: 5 }, (_, i) => ((-i % modulus) + modulus) % modulus),
      );
    }
  });
  it('counts up and down under control of U', () => {
    const spec = { bits: 3, modulus: 8, ff: 'T', style: 'sync', direction: 'updown' } as const;
    expect(count(spec, 8, [1, 1, 1, 0, 0, 0, 0, 0]).values).toEqual([0, 1, 2, 3, 2, 1, 0, 7]);
  });
  it.each(['T', 'JK', 'D'] as const)('ripple %s counters settle to the right count', (type) => {
    const spec = { bits: 3, ff: type, style: 'ripple' } as const;
    const seq = (n: number, m: number, sign: number) =>
      Array.from({ length: n }, (_, i) => (((sign * i) % m) + m) % m);
    expect(count({ ...spec, modulus: 8, direction: 'up' }, 10).values).toEqual(seq(10, 8, 1));
    expect(count({ ...spec, modulus: 8, direction: 'down' }, 10).values).toEqual(seq(10, 8, -1));
    for (const modulus of [3, 5, 6, 7])
      expect(count({ ...spec, modulus, direction: 'up' }, 16).values).toEqual(seq(16, modulus, 1));
  });
  it('shows the transient counts of a 3-bit ripple counter at 3 to 4', () => {
    const { wave } = count({ bits: 3, modulus: 8, ff: 'T', style: 'ripple', direction: 'up' }, 5);
    const i = wave.findIndex((s) => s.text === '3');
    expect(wave.slice(i, i + 4).map((s) => [s.text, s.bad])).toEqual([
      ['3', false],
      ['2', true],
      ['0', true],
      ['4', false],
    ]);
  });
  it('explains combinations it does not build', () => {
    const base = { bits: 3, modulus: 6, ff: 'T', style: 'ripple', direction: 'down' } as const;
    expect(counterProblem(base)).toBeTruthy();
    expect(counterProblem({ ...base, modulus: 9 })).toContain('2 to 8');
    expect(counterProblem({ ...base, style: 'sync' })).toBeNull();
  });
});

describe('setup, hold and skew', () => {
  const p: TimingParams = {
    tcqMin: 1,
    tcqMax: 2,
    logicMin: 1,
    logicMax: 5,
    setup: 1,
    hold: 0.5,
    period: 10,
    skew: 0,
  };
  it('computes slack and fmax without skew', () => {
    const r = analyzeTiming(p);
    expect([r.minPeriod, r.setupSlack, r.holdSlack, r.fMax]).toEqual([8, 2, 1.5, 125]);
  });
  it('positive skew helps setup and hurts hold', () => {
    const r = analyzeTiming({ ...p, skew: 2 });
    expect([r.minPeriod, r.setupSlack, r.holdSlack]).toEqual([6, 4, -0.5]);
    expect([r.setupOk, r.holdOk]).toEqual([true, false]);
    const neg = analyzeTiming({ ...p, skew: -3 });
    expect([neg.setupSlack, neg.setupOk, neg.holdSlack]).toEqual([-1, false, 4.5]);
  });
  it('a hold violation does not depend on the period', () => {
    const bad = { ...p, skew: 2 };
    expect(analyzeTiming({ ...bad, period: 1000 }).holdSlack).toBe(analyzeTiming(bad).holdSlack);
  });
  it('is free of floating-point noise and exact at the limit', () => {
    const r = analyzeTiming({ ...p, tcqMax: 0.1, logicMax: 0.2, setup: 0.3, period: 0.6 });
    expect(r.setupSlack).toBe(0);
    expect(r.setupOk).toBe(true);
  });
});

describe('critical path', () => {
  it('finds the longest and shortest register-to-register paths', () => {
    const n = {
      ...comb(
        ['X', 'CLK'],
        [
          gate('a', 'NOT', ['Q1'], 'n1', 2),
          gate('b', 'AND', ['n1', 'X'], 'n2', 3),
          gate('c', 'BUF', ['Q0'], 'n3', 1),
          gate('d', 'AND', ['X', 'X'], 'n4', 9),
        ],
        ['n4'],
      ),
      ffs: [
        ff({ id: 'f1', q: 'Q1', qn: "Q1'", inputs: ['n3'] }),
        ff({ id: 'f0', q: 'Q0', qn: "Q0'", inputs: ['n2'] }),
      ],
    };
    const t = circuitTiming(n);
    expect([t.longest!.logic, t.longest!.nets, t.longest!.to]).toEqual([
      5,
      ['Q1', 'n1', 'n2'],
      'D of Q0',
    ]);
    expect([t.shortest!.logic, t.shortest!.from]).toEqual([1, 'Q0']);
    expect(t.worstLogic).toBe(9);
  });
  it('reports no path for purely combinational circuits', () => {
    expect(circuitTiming(minimalCircuit("AB' + BC").net).longest).toBeNull();
  });
  it('follows gate delay overrides in a synthesized machine', () => {
    const { netlist } = synthesizeFsm(moore101(), 'D', 'binary');
    const base = circuitTiming(netlist).longest!;
    const slow = withDelays(netlist, { [base.gates[0]]: 10 });
    expect(circuitTiming(slow).longest!.logic).toBe(base.logic + 9);
  });
});

describe('Verilog export', () => {
  it('maps net names to unique legal identifiers', () => {
    const names = [...verilogNames(["B'", "AB'", '(A + B)', '(A+B)', '1x', 'reg']).values()];
    expect(new Set(names).size).toBe(6);
    for (const n of names) expect(n).toMatch(/^[A-Za-z_]\w*$/);
  });
  it('writes structural and behavioral modules', () => {
    const m = moore101();
    const s = synthesizeFsm(m, 'JK', 'binary');
    const text = netlistToVerilog(s.netlist, 'detector');
    expect(text.match(/always @\(posedge CLK\)/g)).toHaveLength(2);
    expect(netlistToVerilog(minimalCircuit("AB' + BC").net, 'f')).toContain(
      'and #(1) gate_inst_2 (AB_n, A, B_n);',
    );
    const beh = fsmToVerilog(m, s.encoding, 'detector');
    expect(beh).toContain("localparam S_S3 = 2'b11;");
    expect(beh).toContain('always @(posedge clk)');
    expect(fsmTestbench(m, 'detector', [1, 0, 1])).toContain(
      'detector dut (.clk(clk), .reset(reset), .X(X), .Z(Z));',
    );
  });
});
