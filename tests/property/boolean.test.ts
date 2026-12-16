import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatCover } from '../../src/engine/boolean/cube';
import { funcFromCover, funcFromExpr, implementsFunc, widen } from '../../src/engine/boolean/func';
import { fixHazards, staticHazards } from '../../src/engine/boolean/hazards';
import { minimize } from '../../src/engine/boolean/minimize';
import { parseExpr } from '../../src/engine/boolean/parser';
import type { BoolFunc, Cell } from '../../src/engine/boolean/types';

const anyFunc = fc
  .integer({ min: 1, max: 5 })
  .chain((n) =>
    fc
      .array(fc.constantFrom<Cell>(0, 1, 'X'), { minLength: 1 << n, maxLength: 1 << n })
      .map((cells): BoolFunc => ({ vars: ['A', 'B', 'C', 'D', 'E'].slice(0, n), cells })),
  );
const anyForm = fc.constantFrom('SOP' as const, 'POS' as const);

describe('Boolean engine properties', () => {
  it('a minimized expression always implements the original function', () => {
    fc.assert(
      fc.property(anyFunc, anyForm, (f, form) => {
        const { cover } = minimize(f, form);
        expect(implementsFunc(funcFromCover(cover, f.vars), f)).toBe(true);
      }),
      { numRuns: 400 },
    );
  });
  it('printing and re-parsing a cover gives the same function', () => {
    fc.assert(
      fc.property(anyFunc, anyForm, (f, form) => {
        const { cover } = minimize(f, form);
        const back = widen(funcFromExpr(parseExpr(formatCover(cover, f.vars))), f.vars);
        expect(back).toEqual(funcFromCover(cover, f.vars));
      }),
    );
  });
  it('adding consensus terms removes every hazard and never changes the function', () => {
    fc.assert(
      fc.property(anyFunc, anyForm, (f, form) => {
        const { cover } = minimize(f, form);
        const fixed = fixHazards(cover, f.vars).cover;
        expect(funcFromCover(fixed, f.vars)).toEqual(funcFromCover(cover, f.vars));
        expect(staticHazards(fixed, f.vars)).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
