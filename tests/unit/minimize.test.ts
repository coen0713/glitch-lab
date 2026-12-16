import { describe, expect, it } from 'vitest';
import { covers, formatCover, literalCount, popcount } from '../../src/engine/boolean/cube';
import { funcFromCover, funcFromExpr, implementsFunc } from '../../src/engine/boolean/func';
import { minimize, petrick } from '../../src/engine/boolean/minimize';
import { minimizationSteps } from '../../src/engine/boolean/steps';
import { parseExpr } from '../../src/engine/boolean/parser';
import type { BoolFunc, Cell, Cube } from '../../src/engine/boolean/types';
import { rng } from '../../src/engine/problems/rng';

const VARS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * Independent oracle: the cheapest SOP cost of every n-variable function, by shortest path.
 * Nodes are functions (bit m = value of minterm m) and each edge ORs in one cube.
 * It shares no algorithm with Quine-McCluskey or Petrick. Cost = 1000 * terms + literals.
 */
function bruteForceCosts(n: number): Int32Array {
  const cubes: { set: number; lits: number }[] = [];
  for (let mask = 0; mask < 1 << n; mask++)
    for (let value = 0; value < 1 << n; value++) {
      if (value & ~mask) continue;
      let set = 0;
      for (let m = 0; m < 1 << n; m++) if ((m & mask) === value) set |= 1 << m;
      cubes.push({ set, lits: popcount(mask) });
    }
  const cost = new Int32Array(2 ** (1 << n)).fill(1e9);
  cost[0] = 0;
  let frontier = [0];
  while (frontier.length) {
    const next = new Set<number>();
    for (const f of frontier)
      for (const c of cubes) {
        const g = f | c.set;
        if (g !== f && cost[f] + 1000 + c.lits < cost[g]) {
          cost[g] = cost[f] + 1000 + c.lits;
          next.add(g);
        }
      }
    frontier = [...next];
  }
  return cost;
}
const costOf = (cubes: Cube[]) => 1000 * cubes.length + literalCount(cubes);

describe('Quine-McCluskey + Petrick', () => {
  it.each([2, 3, 4])('is exact for every %i-variable function, SOP and POS', (n) => {
    const best = bruteForceCosts(n);
    const vars = VARS.slice(0, n);
    const all = 2 ** (1 << n) - 1;
    let wrong = 0;
    for (let bits = 0; bits <= all; bits++) {
      const cells = Array.from({ length: 1 << n }, (_, m) => ((bits >> m) & 1) as Cell);
      const f: BoolFunc = { vars, cells };
      const sop = minimize(f, 'SOP').cover;
      const pos = minimize(f, 'POS').cover;
      if (
        !implementsFunc(funcFromCover(sop, vars), f) ||
        !implementsFunc(funcFromCover(pos, vars), f) ||
        costOf(sop.cubes) !== best[bits] ||
        costOf(pos.cubes) !== best[all ^ bits]
      )
        wrong++;
    }
    expect(wrong).toBe(0);
  });

  it("is exact with don't-cares (all 3-variable, random 4-variable)", () => {
    const check = (n: number, cells: Cell[], best: Int32Array) => {
      const f = { vars: VARS.slice(0, n), cells };
      const set = (v: Cell) => cells.reduce<number>((s, c, m) => (c === v ? s | (1 << m) : s), 0);
      const dc = set('X');
      // Try every way to fill the don't-cares.
      let want = 1e9;
      for (let sub = dc; ; sub = (sub - 1) & dc) {
        want = Math.min(want, best[set(1) | sub]);
        if (!sub) break;
      }
      const got = minimize(f, 'SOP').cover;
      return implementsFunc(funcFromCover(got, f.vars), f) && costOf(got.cubes) === want;
    };
    const digits = [0, 1, 'X'] as const;
    const best3 = bruteForceCosts(3);
    let wrong = 0;
    for (let code = 0; code < 3 ** 8; code++) {
      const cells = Array.from({ length: 8 }, (_, i) => digits[Math.floor(code / 3 ** i) % 3]);
      if (!check(3, cells, best3)) wrong++;
    }
    const best4 = bruteForceCosts(4);
    const r = rng(7);
    for (let i = 0; i < 1500; i++)
      if (
        !check(
          4,
          Array.from({ length: 16 }, () => r.pick(digits)),
          best4,
        )
      )
        wrong++;
    expect(wrong).toBe(0);
  });

  it('is correct, irredundant and fast on random 5 and 6 variable functions', () => {
    const r = rng(42);
    const pools: Cell[][] = [
      [0, 1],
      [0, 1, 1],
      [0, 1, 'X'],
    ];
    let slowest = 0;
    for (let i = 0; i < 300; i++) {
      const n = 5 + (i % 2);
      const cells = Array.from({ length: 1 << n }, () => r.pick(pools[i % 3]));
      const f: BoolFunc = { vars: VARS.slice(0, n), cells };
      const start = performance.now();
      const { cover } = minimize(f, 'SOP');
      slowest = Math.max(slowest, performance.now() - start);
      expect(implementsFunc(funcFromCover(cover, f.vars), f)).toBe(true);
      for (const c of cover.cubes) {
        const others = cover.cubes.filter((o) => o !== c);
        const needed = cells.some(
          (v, m) => v === 1 && covers(c, m) && !others.some((o) => covers(o, m)),
        );
        expect(needed).toBe(true);
      }
    }
    console.log(`slowest 5-6 variable minimization: ${slowest.toFixed(0)} ms`);
    expect(slowest).toBeLessThan(2000);
  });

  it('handles constants', () => {
    const text = (c: Cell, form: 'SOP' | 'POS') =>
      formatCover(minimize({ vars: ['A', 'B'], cells: [c, c, c, c] }, form).cover, ['A', 'B']);
    expect(text(0, 'SOP') + text(0, 'POS')).toBe('00');
    expect(text(1, 'SOP') + text(1, 'POS')).toBe('11');
  });

  it("solves a cyclic chart with Petrick's method and reports the tie", () => {
    const m = minimize(funcFromExpr(parseExpr("A'B' + BC' + AC")), 'SOP');
    expect(m.primes).toHaveLength(6);
    expect(m.essential).toHaveLength(0);
    expect(m.alternatives).toHaveLength(2);
    expect(m.cover.cubes).toHaveLength(3);
    expect(petrick(m.primes, [])).toEqual([[]]);
  });

  it('explains the result step by step', () => {
    const m = minimize(funcFromExpr(parseExpr("AB' + BC")), 'SOP');
    const steps = minimizationSteps(m);
    expect(steps[0].groups).toHaveLength(3);
    expect(steps.at(-1)!.text).toContain(`F = ${formatCover(m.cover, m.vars)}`);
    expect(steps.at(-1)!.groups).toEqual(expect.arrayContaining(m.cover.cubes));
  });
});
