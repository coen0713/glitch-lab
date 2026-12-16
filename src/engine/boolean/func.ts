import { evalExpr, exprVars, type Expr, type TermList } from './parser';
import { evalCover, formatCube, varBit } from './cube';
import type { BoolFunc, Cell, Cover } from './types';

export function assignment(vars: string[], m: number): Record<string, 0 | 1> {
  return Object.fromEntries(vars.map((v, i) => [v, m & varBit(i, vars.length) ? 1 : 0]));
}

export function funcFromExpr(e: Expr, vars = exprVars(e)): BoolFunc {
  const cells = Array.from({ length: 1 << vars.length }, (_, m) =>
    evalExpr(e, assignment(vars, m)),
  );
  return { vars, cells };
}

export function funcFromTerms(list: TermList, vars: string[]): BoolFunc {
  const [listed, other]: Cell[] = list.kind === 'minterm' ? [1, 0] : [0, 1];
  const cells = Array.from({ length: 1 << vars.length }, (_, m): Cell => {
    if (list.dontCares.includes(m)) return 'X';
    return list.terms.includes(m) ? listed : other;
  });
  return { vars, cells };
}

export const funcFromCover = (cover: Cover, vars: string[]): BoolFunc => ({
  vars,
  cells: Array.from({ length: 1 << vars.length }, (_, m) => evalCover(cover, m)),
});

export const indicesOf = (f: BoolFunc, v: Cell): number[] =>
  f.cells.flatMap((c, m) => (c === v ? [m] : []));

export function termListText(f: BoolFunc, kind: 'minterm' | 'maxterm'): string {
  const terms = indicesOf(f, kind === 'minterm' ? 1 : 0).join(',');
  const dc = indicesOf(f, 'X').join(',');
  const head = kind === 'minterm' ? `Σm(${terms})` : `ΠM(${terms})`;
  return dc ? `${head} + ${kind === 'minterm' ? 'd' : 'D'}(${dc})` : head;
}

/** Canonical form: one full product term per 1, or one full sum term per 0. */
export function canonicalText(f: BoolFunc, form: 'SOP' | 'POS'): string {
  const mask = (1 << f.vars.length) - 1;
  const terms = indicesOf(f, form === 'SOP' ? 1 : 0).map((value) =>
    formatCube({ mask, value }, f.vars, form),
  );
  if (!terms.length) return form === 'SOP' ? '0' : '1';
  return terms.join(form === 'SOP' ? ' + ' : '');
}

/** Names the output F, or another letter when F is already an input. */
export const outputName = (vars: string[]) =>
  [...'FZYGWHPQRSTUV'].find((c) => !vars.includes(c)) ?? 'OUT';

/** True when `g` agrees with `f` everywhere `f` is specified. */
export const implementsFunc = (g: BoolFunc, f: BoolFunc) =>
  f.cells.length === g.cells.length && f.cells.every((c, m) => c === 'X' || c === g.cells[m]);

/** Re-expresses `f` over `vars`, which must include every variable of `f`. */
export function widen(f: BoolFunc, vars: string[]): BoolFunc {
  const cells = Array.from({ length: 1 << vars.length }, (_, m) => {
    const env = assignment(vars, m);
    return f.cells[f.vars.reduce((acc, v) => acc * 2 + env[v], 0)];
  });
  return { vars, cells };
}
