import { describe, expect, it } from 'vitest';
import { mealy101, moore101, redundantMachine } from '../../src/engine/examples/machines';
import { analyzeCircuit } from '../../src/engine/fsm/analyze';
import { encodeStates, encodingProblem, excitation } from '../../src/engine/fsm/encode';
import {
  classesFromTable,
  implicationTable,
  minimizeFsm,
  partitionRefinement,
} from '../../src/engine/fsm/minimizeStates';
import { fsmFromTable, runFsm, validate, type Entry, type Fsm } from '../../src/engine/fsm/model';
import { synthesizeFsm } from '../../src/engine/fsm/synth';
import { describeMismatch, runAndVerify } from '../../src/engine/fsm/verify';
import { FF_TYPES, nextQ } from '../../src/engine/netlist/types';
import { rng, type Rng } from '../../src/engine/problems/rng';

function randomFsm(r: Rng, n: number, opts: { dontCares?: boolean } = {}): Fsm {
  const bits = (k: number) =>
    Array.from({ length: k }, () =>
      r.pick(opts.dontCares && r.next() < 0.15 ? ['-'] : ['0', '1']),
    ).join('');
  const nIn = r.int(0, 2);
  const nOut = r.int(1, 2);
  const id = (i: number) => `s${i}`;
  return {
    kind: r.pick(['moore', 'mealy'] as const),
    inputs: ['X1', 'X0'].slice(0, nIn),
    outputs: ['Z1', 'Z0'].slice(0, nOut),
    reset: id(r.int(0, n - 1)),
    states: Array.from({ length: n }, (_, i) => ({
      id: id(i),
      name: `N${i}`,
      x: 0,
      y: 0,
      out: bits(nOut),
      next: Array.from({ length: 1 << nIn }, (): Entry => {
        const free = opts.dontCares && r.next() < 0.1;
        return { to: free ? '-' : id(r.int(0, n - 1)), out: bits(nOut) };
      }),
    })),
  };
}
const randomInputs = (r: Rng, m: Fsm, n: number) =>
  Array.from({ length: n }, () => r.int(0, (1 << m.inputs.length) - 1));

describe('validation', () => {
  it('lists undefined transitions and unreachable states', () => {
    const m = moore101();
    m.states[0].next[1].to = null;
    const issues = validate(m);
    expect(issues[0].text).toBe('State S0 has no transition for X=1.');
    expect(issues.filter((i) => i.level === 'warning')).toHaveLength(3);
    m.states[0].next[1].to = '-';
    expect(validate(m).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('accepts the built-in detectors', () => {
    expect(validate(moore101())).toEqual([]);
    expect(validate(mealy101())).toEqual([]);
  });
});

describe('101 detector behavior', () => {
  const bits = [1, 0, 1, 0, 1, 1, 0, 1];
  it('Mealy output appears in the same cycle as the last 1', () => {
    expect(
      runFsm(mealy101(), bits)
        .map((s) => s.out)
        .join(''),
    ).toBe('00101001');
  });
  it('Moore output appears one cycle later', () => {
    expect(
      runFsm(moore101(), [...bits, 0])
        .map((s) => s.out)
        .join(''),
    ).toBe('000101001');
  });
});

describe('state minimization', () => {
  it('reduces the textbook machine from 7 states', () => {
    const m = redundantMachine();
    const t = implicationTable(m);
    const classes = classesFromTable(t);
    expect(classes.map((c) => c.join(''))).toEqual(
      partitionRefinement(m)
        .at(-1)!
        .map((c) => c.join('')),
    );
    expect(classes.map((c) => c.join(''))).toContain('ADF');
    expect(minimizeFsm(m).states.length).toBe(classes.length);
  });
  it('leaves machines that are already minimal alone', () => {
    expect(minimizeFsm(moore101()).states).toHaveLength(4);
    expect(minimizeFsm(mealy101()).states).toHaveLength(3);
  });
  it('agrees with partition refinement and preserves behavior on random machines', () => {
    const r = rng(21);
    let merged = 0;
    for (let i = 0; i < 400; i++) {
      const m = randomFsm(r, r.int(1, 9), { dontCares: i % 4 === 0 });
      const byTable = classesFromTable(implicationTable(m));
      const sort = (c: string[][]) => c.map((x) => [...x].sort().join()).sort();
      expect(sort(byTable)).toEqual(sort(partitionRefinement(m).at(-1)!));
      const small = minimizeFsm(m);
      merged += m.states.length - small.states.length;
      const inputs = randomInputs(r, m, 40);
      expect(runFsm(small, inputs).map((s) => s.out)).toEqual(runFsm(m, inputs).map((s) => s.out));
      expect(minimizeFsm(small).states).toHaveLength(small.states.length);
    }
    expect(merged).toBeGreaterThan(50);
  });
  it('crosses pairs out in the same order as doing it by hand', () => {
    const t = implicationTable(redundantMachine());
    const cell = (a: string, b: string) => t.cells.find((c) => c.a === a && c.b === b)!;
    expect(cell('A', 'E').crossed).toBe(0);
    expect(cell('A', 'D').crossed).toBeNull();
    expect(cell('A', 'D').implied).toEqual([]);
    expect(cell('A', 'B').crossed).toBe(1);
  });
});

describe('encoding and excitation', () => {
  it('produces binary, Gray and one-hot codes', () => {
    const codes = (k: 'binary' | 'gray' | 'onehot') => Object.values(encodeStates(moore101(), k));
    expect(codes('binary')).toEqual(['00', '01', '10', '11']);
    expect(codes('gray')).toEqual(['00', '01', '11', '10']);
    expect(codes('onehot')).toEqual(['0001', '0010', '0100', '1000']);
  });
  it('rejects bad custom codes', () => {
    const m = mealy101();
    expect(encodingProblem(m, { S0: '00', S1: '01', S2: '01' })).toContain('used twice');
    expect(encodingProblem(m, { S0: '00', S1: '1', S2: '01' })).toContain('same length');
    expect(encodingProblem(m, { S0: '00', S1: '11', S2: '01' })).toBeNull();
  });
  it.each(FF_TYPES)('%s excitation really produces the wanted next state', (type) => {
    for (const q of [0, 1] as const)
      for (const want of [0, 1] as const) {
        const pins = excitation(type, q, want);
        // Every way of filling in the don't-cares must work.
        for (const fill of [0, 1] as const)
          expect(
            nextQ(
              type,
              pins.map((p) => (p === 'X' ? fill : p)),
              q,
            ),
          ).toBe(want);
      }
  });
});

describe('synthesis', () => {
  it('finds the textbook equations for the Mealy 101 detector with D flip-flops', () => {
    const s = synthesizeFsm(mealy101(), 'D', 'binary');
    expect(s.equations.map((e) => e.name)).toEqual(['D1', 'D0', 'Z']);
    expect(s.netlist.ffs.find((f) => f.q === 'Q0')!.inputs).toEqual(['X']);
  });
  it('matches the diagram for every flip-flop type and assignment on random machines', () => {
    const r = rng(33);
    for (let i = 0; i < 240; i++) {
      const m = randomFsm(r, r.int(1, 16), { dontCares: i % 3 === 0 });
      const ff = FF_TYPES[i % 4];
      const kind = (['binary', 'gray', 'onehot'] as const)[i % 3];
      const s = synthesizeFsm(m, ff, kind);
      const run = runAndVerify(m, s, randomInputs(r, m, 30));
      expect(describeMismatch(m, run)).toBeNull();
      expect(run.rows).toHaveLength(30);
    }
  });
  it('reports a mismatch when the circuit is wrong', () => {
    const m = moore101();
    const s = synthesizeFsm(m, 'D', 'binary');
    const broken = {
      ...s.netlist,
      gates: s.netlist.gates.map((g) => (g.type === 'AND' ? { ...g, type: 'OR' as const } : g)),
    };
    const run = runAndVerify(m, s, [1, 0, 1, 1, 0, 1, 0, 0], broken);
    expect(run.ok).toBe(false);
    expect(describeMismatch(m, run)).toMatch(/^Cycle \d+: expected S\d/);
  });
});

describe('circuit analysis', () => {
  it('recovers the machine from its synthesized circuit', () => {
    const r = rng(44);
    for (let i = 0; i < 80; i++) {
      const m = randomFsm(r, r.int(2, 8));
      const { netlist } = synthesizeFsm(m, FF_TYPES[i % 4], i % 2 ? 'gray' : 'binary');
      const back = analyzeCircuit(netlist).fsm;
      const inputs = randomInputs(r, m, 40);
      expect(runFsm(back, inputs).map((s) => s.out)).toEqual(runFsm(m, inputs).map((s) => s.out));
    }
  });
  it('tells Moore from Mealy and prints equations', () => {
    const run = (m: Fsm) => analyzeCircuit(synthesizeFsm(m, 'JK', 'binary').netlist);
    expect(run(moore101()).fsm.kind).toBe('moore');
    expect(run(mealy101()).fsm.kind).toBe('mealy');
    expect(run(mealy101()).equations.map((e) => e.name)).toEqual([
      'J(Q1)',
      'K(Q1)',
      'J(Q0)',
      'K(Q0)',
      'Z',
    ]);
  });
  it('starts from the reset state', () => {
    const m = fsmFromTable('moore', [], ['Z'], {
      P: { out: '1', next: ['R'] },
      R: { out: '0', next: ['P'] },
    });
    const { fsm } = analyzeCircuit(synthesizeFsm({ ...m, reset: 'R' }, 'D', 'binary').netlist);
    expect(fsm.states[0].name).toBe('1');
  });
});
