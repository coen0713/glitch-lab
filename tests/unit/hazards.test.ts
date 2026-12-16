import { describe, expect, it } from 'vitest';
import { formatCube } from '../../src/engine/boolean/cube';
import { funcFromCover, funcFromExpr } from '../../src/engine/boolean/func';
import { fixHazards, staticHazards } from '../../src/engine/boolean/hazards';
import { groupPieces, kmapLayout } from '../../src/engine/boolean/kmap';
import { minimize } from '../../src/engine/boolean/minimize';
import { parseExpr } from '../../src/engine/boolean/parser';
import type { Form } from '../../src/engine/boolean/types';

const minimal = (s: string, form: Form = 'SOP') => {
  const f = funcFromExpr(parseExpr(s));
  return { vars: f.vars, cover: minimize(f, form).cover };
};

describe('static hazards', () => {
  it("finds the textbook static-1 hazard in AB' + BC and fixes it with AC", () => {
    const { vars, cover } = minimal("AB' + BC");
    const h = staticHazards(cover, vars);
    expect(h).toHaveLength(1);
    expect(h[0].text).toBe('Static-1 hazard when B changes with A=1, C=1.');
    expect([h[0].low, h[0].high]).toEqual([5, 7]);
    expect(formatCube(h[0].fix, vars, 'SOP')).toBe('AC');
    expect(staticHazards(fixHazards(cover, vars).cover, vars)).toEqual([]);
  });
  it('finds the dual static-0 hazard in a POS cover', () => {
    const { vars, cover } = minimal("(A+B')(B+C)", 'POS');
    const h = staticHazards(cover, vars);
    expect(h.map((x) => x.text)).toEqual(['Static-0 hazard when B changes with A=0, C=0.']);
    expect(formatCube(h[0].fix, vars, 'POS')).toBe('(A + C)');
  });
  it('lists one hazard per exposed pair when another variable is free', () => {
    const { vars, cover } = minimal("AB' + BC + 0·D");
    const h = staticHazards(cover, vars);
    expect(h.map((x) => x.text)).toEqual([
      'Static-1 hazard when B changes with A=1, C=1, D=0.',
      'Static-1 hazard when B changes with A=1, C=1, D=1.',
    ]);
    expect(fixHazards(cover, vars).added).toHaveLength(1);
  });
  it.each(['A + B', 'ABC', 'A^B', 'AB + CD'])('reports nothing for %s', (s) => {
    const { vars, cover } = minimal(s);
    expect(staticHazards(cover, vars)).toEqual([]);
    expect(fixHazards(cover, vars).cover).toEqual(cover);
  });
  it('never changes the function when it adds terms', () => {
    const { vars, cover } = minimal("AB'D + BCD + A'CD'");
    const fixed = fixHazards(cover, vars).cover;
    expect(fixed.cubes.length).toBeGreaterThan(cover.cubes.length);
    expect(funcFromCover(fixed, vars)).toEqual(funcFromCover(cover, vars));
  });
});

describe('K-map layout', () => {
  it('uses Gray code on both axes', () => {
    const k = kmapLayout(['A', 'B', 'C', 'D']);
    expect([0, 1, 2, 3].map((c) => k.cell(0, 0, c))).toEqual([0, 4, 12, 8]);
    expect([0, 1, 2, 3].map((r) => k.cell(0, r, 0))).toEqual([0, 1, 3, 2]);
    const s = kmapLayout(['A', 'B', 'C', 'D'], true);
    expect([0, 1, 2, 3].map((c) => s.cell(0, 0, c))).toEqual([0, 1, 3, 2]);
  });
  it.each([1, 2, 3, 4, 5, 6])('visits every cell once with %i variables', (n) => {
    const k = kmapLayout(['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n));
    const all = k.mapCodes.flatMap((_, m) =>
      k.rowCodes.flatMap((_, r) => k.colCodes.map((_, c) => k.cell(m, r, c))),
    );
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: 1 << n }, (_, i) => i));
  });
  it('splits the four corners into four open pieces', () => {
    const k = kmapLayout(['A', 'B', 'C', 'D']);
    const corners = groupPieces({ mask: 0b0101, value: 0 }, k, 0);
    expect(corners).toHaveLength(4);
    expect(corners[0].open).toEqual({ top: true, left: true, bottom: false, right: false });
    expect(groupPieces({ mask: 0, value: 0 }, k, 0)).toHaveLength(1);
  });
});
