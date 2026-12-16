import { describe, expect, it } from 'vitest';
import { parseExpr, parseTermList, ParseError } from '../../src/engine/boolean/parser';
import {
  canonicalText,
  funcFromExpr,
  funcFromTerms,
  termListText,
} from '../../src/engine/boolean/func';

const bits = (s: string) => funcFromExpr(parseExpr(s)).cells.join('');
const err = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return e as ParseError;
  }
  throw new Error('expected a parse error');
};

describe('expression parser', () => {
  it('builds truth tables with A as the most significant bit', () => {
    expect(bits("AB' + BC")).toBe('00011101');
    expect(bits('A')).toBe('01');
  });
  it('gives NOT > AND > XOR > OR precedence', () => {
    expect(bits('A + BC')).toBe(bits('A + (B*C)'));
    expect(bits('A + BC')).not.toBe(bits('(A + B)C'));
    expect(bits('A ^ BC + D')).toBe(bits('(A ^ (BC)) + D'));
    expect(bits('!AB')).toBe(bits('(!A)B'));
    expect(bits("(AB)'")).toBe(bits("A' + B'"));
  });
  it.each(['!A·B', '~A*B', "(A)'B", "F = A' B", "F(A,B) = A'·B", 'A’B'])(
    'accepts the spelling %s',
    (s) => expect(bits(s)).toBe('0100'),
  );
  it('handles double negation, constants and nested parentheses', () => {
    expect(bits("A''")).toBe('01');
    expect(bits("((A+B)(A'+C))'")).toBe(bits("(A+B)' + (A'+C)'"));
    expect(bits('A·0 + 1')).toBe('11');
  });
  it.each([
    ['', 0],
    ['A +', 3],
    ['A + * B', 4],
    ['(A + B', 0],
    ['A + B)', 5],
    ['A b', 2],
    ["'A", 0],
    ['A # B', 2],
    ['(A # B)', 3],
    ['A()', 1],
    ['ABCDEFG', 6],
  ])('reports the error position in %j', (text, pos) => {
    const e = err(() => parseExpr(text));
    expect(e).toBeInstanceOf(ParseError);
    expect(e.pos).toBe(pos);
  });
});

describe('term lists', () => {
  it("parses minterms and maxterms with don't-cares", () => {
    expect(parseTermList('Σm(5,1,3) + d(2,6)', 3)).toEqual({
      kind: 'minterm',
      terms: [1, 3, 5],
      dontCares: [2, 6],
    });
    expect(parseTermList('F = ΠM(0,2,4)·D(7)', 3)).toEqual({
      kind: 'maxterm',
      terms: [0, 2, 4],
      dontCares: [7],
    });
    expect(parseTermList('m()', 2).terms).toEqual([]);
  });
  it.each([
    ['Σm(1,9)', 5],
    ['Σm(1,2', 2],
    ['Σm(1) + d(1)', 9],
    ['(1,2)', 0],
    ['Σm(1) x', 6],
  ])('reports the error position in %j', (text, pos) => {
    expect(err(() => parseTermList(text, 3)).pos).toBe(pos);
  });
  it('round-trips through both notations', () => {
    const f = funcFromTerms(parseTermList('Σm(1,3)+d(2)', 2), ['A', 'B']);
    expect(termListText(f, 'minterm')).toBe('Σm(1,3) + d(2)');
    expect(termListText(f, 'maxterm')).toBe('ΠM(0) + D(2)');
    expect(funcFromTerms(parseTermList(termListText(f, 'maxterm'), 2), ['A', 'B'])).toEqual(f);
  });
  it('writes canonical forms', () => {
    const f = funcFromExpr(parseExpr('A^B'));
    expect(canonicalText(f, 'SOP')).toBe("A'B + AB'");
    expect(canonicalText(f, 'POS')).toBe("(A + B)(A' + B')");
  });
});
