import { describe, expect, it } from 'vitest';
import { assignment, funcFromCover } from '../../src/engine/boolean/func';
import { fixHazards, staticHazards } from '../../src/engine/boolean/hazards';
import { minimize } from '../../src/engine/boolean/minimize';
import type { BoolFunc, Cell } from '../../src/engine/boolean/types';
import { pathsBetween, withDelays } from '../../src/engine/netlist/analyze';
import { synthesize } from '../../src/engine/netlist/synth';
import { rng } from '../../src/engine/problems/rng';
import { detectGlitches, hazardStimulus, searchHazards } from '../../src/engine/sim/glitches';
import { DEFAULT_SIM, simulate } from '../../src/engine/sim/simulate';
import { parseStimulus } from '../../src/engine/sim/stimulus';
import { comb, gate, inertial, minimalCircuit } from '../helpers';

const ABC = ['A', 'B', 'C'];

describe('glitches and hazards', () => {
  it("shows a one-unit glitch when B falls in AB' + BC, but not when it rises", () => {
    const { net } = minimalCircuit("AB' + BC");
    const s = parseStimulus('ABC: 111 @0, 101 @5, 111 @15', ABC);
    expect(detectGlitches(simulate(net, s), s, ['F'])).toEqual([
      { net: 'F', kind: 'static1', start: 7, end: 8, width: 1, cause: 5 },
    ]);
  });
  it('inertial delay filters that glitch once the OR gate is slower than the pulse', () => {
    const { net } = minimalCircuit("AB' + BC");
    const s = parseStimulus('ABC: 111 @0, 101 @5', ABC);
    const slow = withDelays(net, { 'out:F': 2 });
    const count = (n: typeof net, o = DEFAULT_SIM) =>
      detectGlitches(simulate(n, s, o), s, ['F']).length;
    expect([count(slow), count(slow, inertial), count(net, inertial)]).toEqual([1, 0, 1]);
  });
  it('detects static-0 and dynamic hazards', () => {
    const { net } = minimalCircuit("(A+B')(B+C)", 'POS');
    expect(searchHazards(net, DEFAULT_SIM).map((h) => h.kind)).toEqual(['static0']);
    // Three paths of different length: the output should change once but changes three times.
    const dynamic = comb(
      ['A'],
      [
        gate('i', 'NOT', ['A'], 'n', 1),
        gate('a', 'AND', ['A', 'n'], 'p', 1),
        gate('b', 'BUF', ['A'], 's', 6),
        gate('o', 'OR', ['p', 's'], 'F', 1),
      ],
    );
    expect(searchHazards(dynamic, DEFAULT_SIM).map((h) => h.kind)).toEqual(['dynamic']);
  });
  it('enumerates the reconvergent paths with their delays', () => {
    const { net } = minimalCircuit("AB' + BC");
    expect(pathsBetween(net, 'B', 'F').map((p) => [p.delay, p.inverting])).toEqual([
      [3, true],
      [2, false],
    ]);
  });
  it('builds a stimulus that puts the glitching direction first', () => {
    const { net } = minimalCircuit("AB' + BC");
    const r = hazardStimulus(net, { A: 1, B: 0, C: 1 }, 'B', DEFAULT_SIM);
    expect(r.glitches).toBe(true);
    expect(r.stimulus.initial.B).toBe(1);
    expect(r.stimulus.changes[0]).toEqual({ t: 5, net: 'B', v: 0 });
  });
  it('agrees with the cover analysis on random functions, and fixing removes every glitch', () => {
    const r = rng(11);
    const vars = ['A', 'B', 'C', 'D'];
    const key = (v: string, env: Record<string, number>) =>
      v + vars.map((x) => (x === v ? '-' : env[x])).join('');
    let found = 0;
    for (let i = 0; i < 150; i++) {
      const f: BoolFunc = { vars, cells: Array.from({ length: 16 }, () => r.int(0, 1) as Cell) };
      const { cover } = minimize(f, r.pick(['SOP', 'POS'] as const));
      const net = synthesize([{ name: 'F', vars, cover }]);
      const predicted = new Set(
        staticHazards(cover, vars).map((h) => key(h.variable, assignment(vars, h.low))),
      );
      const seen = (n: typeof net) =>
        searchHazards(n, DEFAULT_SIM).filter((h) => h.kind !== 'dynamic');
      for (const h of seen(net)) expect(predicted).toContain(key(h.variable, h.initial));
      // Slow inverters expose every predicted hazard, whatever the unit-delay result was.
      const slow = withDelays(net, Object.fromEntries(vars.map((v) => [`inv:${v}`, 5])));
      const exposed = new Set(seen(slow).map((h) => key(h.variable, h.initial)));
      for (const k of predicted) expect(exposed).toContain(k);
      found += predicted.size;

      const fixed = fixHazards(cover, vars).cover;
      expect(funcFromCover(fixed, vars)).toEqual(f);
      expect(seen(synthesize([{ name: 'F', vars, cover: fixed }]))).toEqual([]);
    }
    expect(found).toBeGreaterThan(50);
  });
});
