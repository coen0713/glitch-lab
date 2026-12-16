import type { Cover, Cube, Form } from './types';

export function popcount(x: number): number {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
}

export const cubeKey = (c: Cube) => `${c.mask}:${c.value}`;
export const sameCube = (a: Cube, b: Cube) => a.mask === b.mask && a.value === b.value;
export const covers = (c: Cube, m: number) => (m & c.mask) === c.value;

export function cubeMinterms(c: Cube, n: number): number[] {
  const out: number[] = [];
  for (let m = 0; m < 1 << n; m++) if (covers(c, m)) out.push(m);
  return out;
}

export const varBit = (index: number, n: number) => 1 << (n - 1 - index);
export const literalCount = (cubes: Cube[]) => cubes.reduce((s, c) => s + popcount(c.mask), 0);

export interface Literal {
  name: string;
  negated: boolean;
}

/** The literals of a cube as they are printed: a POS cube covers 0s, so its literals flip. */
export function cubeLiterals(c: Cube, vars: string[], form: Form): Literal[] {
  const out: Literal[] = [];
  vars.forEach((name, i) => {
    const bit = varBit(i, vars.length);
    if (c.mask & bit) out.push({ name, negated: !(c.value & bit) === (form === 'SOP') });
  });
  return out;
}

export const literalText = (l: Literal) => l.name + (l.negated ? "'" : '');

export function formatCube(c: Cube, vars: string[], form: Form): string {
  const lits = cubeLiterals(c, vars, form).map(literalText);
  if (!lits.length) return form === 'SOP' ? '1' : '0';
  // Multi-letter names such as Q1 need a separator to stay readable.
  if (form === 'SOP') return lits.join(vars.some((v) => v.length > 1) ? '·' : '');
  return lits.length === 1 ? lits[0] : `(${lits.join(' + ')})`;
}

export function formatCover(cover: Cover, vars: string[]): string {
  if (!cover.cubes.length) return cover.form === 'SOP' ? '0' : '1';
  const terms = cover.cubes.map((c) => formatCube(c, vars, cover.form));
  if (cover.form === 'SOP') return terms.join(' + ');
  return terms.join(terms.every((t) => t.startsWith('(')) ? '' : '·');
}

export function evalCover(cover: Cover, m: number): 0 | 1 {
  const hit = cover.cubes.some((c) => covers(c, m));
  return hit === (cover.form === 'SOP') ? 1 : 0;
}
