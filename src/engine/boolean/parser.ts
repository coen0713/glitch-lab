import { MAX_VARS } from './types';

export type Expr =
  | { k: 'const'; v: 0 | 1 }
  | { k: 'var'; name: string }
  | { k: 'not'; a: Expr }
  | { k: 'and' | 'or' | 'xor'; args: Expr[] };

/** `pos` is a zero-based index into the text the user typed. */
export class ParseError extends Error {
  constructor(
    message: string,
    public readonly pos: number,
  ) {
    super(message);
    this.name = 'ParseError';
  }
}

const AND_OPS = new Set(['·', '*', '&', '.']);
const OR_OPS = new Set(['+', '|']);
const POSTFIX_NOT = new Set(["'", '’', '′']);
const PREFIX_NOT = new Set(['!', '~', '¬']);
const XOR_OPS = new Set(['^', '⊕']);

/** Accepts an optional left-hand side such as `F =` or `F(A,B,C) =`. */
const LHS = /^\s*[A-Za-z]\w*\s*(\(\s*[A-Z](\s*,\s*[A-Z])*\s*\))?\s*=/;

/**
 * Recursive-descent parser. Precedence, tightest first: NOT, AND, XOR, OR.
 * XOR binds tighter than OR and looser than AND, so AB ^ C + D is ((AB) ^ C) + D.
 */
export function parseExpr(text: string): Expr {
  let i = LHS.exec(text)?.[0].length ?? 0;

  const peek = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
    return text[i] ?? '';
  };
  const startsFactor = (c: string) => /[A-Za-z01(]/.test(c) || PREFIX_NOT.has(c);

  function nary(k: 'or' | 'xor', ops: Set<string>, next: () => Expr): Expr {
    const args = [next()];
    while (ops.has(peek())) {
      i++;
      args.push(next());
    }
    return args.length === 1 ? args[0] : { k, args };
  }
  const parseOr = (): Expr => nary('or', OR_OPS, parseXor);
  const parseXor = (): Expr => nary('xor', XOR_OPS, parseAnd);

  function parseAnd(): Expr {
    const args = [parseFactor()];
    for (;;) {
      const c = peek();
      if (AND_OPS.has(c)) i++;
      else if (!startsFactor(c)) break;
      args.push(parseFactor());
    }
    return args.length === 1 ? args[0] : { k: 'and', args };
  }

  function parseFactor(): Expr {
    if (PREFIX_NOT.has(peek())) {
      i++;
      return { k: 'not', a: parseFactor() };
    }
    let e = parsePrimary();
    while (POSTFIX_NOT.has(peek())) {
      i++;
      e = { k: 'not', a: e };
    }
    return e;
  }

  function parsePrimary(): Expr {
    const c = peek();
    const at = i;
    if (!c)
      throw new ParseError('Expected a variable, but the expression ended here.', text.length);
    if (/[A-Z]/.test(c)) {
      i++;
      return { k: 'var', name: c };
    }
    if (c === '0' || c === '1') {
      i++;
      return { k: 'const', v: c === '1' ? 1 : 0 };
    }
    if (c === '(') {
      i++;
      if (peek() === ')') throw new ParseError('These parentheses are empty.', at);
      const e = parseOr();
      const close = peek();
      if (!close) throw new ParseError('This "(" is never closed.', at);
      if (close !== ')') throw new ParseError(`Unexpected character "${close}".`, i);
      i++;
      return e;
    }
    if (/[a-z]/.test(c))
      throw new ParseError(`Variables must be uppercase: use "${c.toUpperCase()}".`, at);
    if (c === ')') throw new ParseError('Expected a variable before this ")".', at);
    if (POSTFIX_NOT.has(c))
      throw new ParseError("A ' must come right after a variable or a closing parenthesis.", at);
    if (AND_OPS.has(c) || OR_OPS.has(c) || XOR_OPS.has(c))
      throw new ParseError(`Expected a variable before "${c}".`, at);
    throw new ParseError(`Unexpected character "${c}".`, at);
  }

  if (!peek()) throw new ParseError("Enter an expression, for example AB' + BC.", i);
  const e = parseOr();
  const rest = peek();
  if (rest === ')') throw new ParseError('This ")" has no matching "(".', i);
  if (rest) throw new ParseError(`Unexpected character "${rest}".`, i);
  const vars = exprVars(e);
  if (vars.length > MAX_VARS)
    throw new ParseError(
      `Up to ${MAX_VARS} variables are supported, but this uses ${vars.length}.`,
      text.lastIndexOf(vars[MAX_VARS]),
    );
  return e;
}

export function exprVars(e: Expr): string[] {
  const set = new Set<string>();
  const walk = (x: Expr) => {
    if (x.k === 'var') set.add(x.name);
    else if (x.k === 'not') walk(x.a);
    else if (x.k !== 'const') x.args.forEach(walk);
  };
  walk(e);
  return [...set].sort();
}

export function evalExpr(e: Expr, env: Record<string, 0 | 1>): 0 | 1 {
  switch (e.k) {
    case 'const':
      return e.v;
    case 'var':
      return env[e.name];
    case 'not':
      return evalExpr(e.a, env) ? 0 : 1;
    case 'and':
      return e.args.every((a) => evalExpr(a, env)) ? 1 : 0;
    case 'or':
      return e.args.some((a) => evalExpr(a, env)) ? 1 : 0;
    case 'xor':
      return (e.args.reduce<number>((s, a) => s + evalExpr(a, env), 0) % 2) as 0 | 1;
  }
}

export interface TermList {
  kind: 'minterm' | 'maxterm';
  terms: number[];
  dontCares: number[];
}

/** Parses `Σm(1,3) + d(2)` or `ΠM(0,2) + D(5)`. ASCII spellings `m(...)` and `M(...)` also work. */
export function parseTermList(text: string, nVars: number): TermList {
  let i = LHS.exec(text)?.[0].length ?? 0;
  const skip = () => {
    while (i < text.length && /\s/.test(text[i])) i++;
  };
  const match = (re: RegExp) => {
    skip();
    const sticky = new RegExp(re.source, 'y');
    sticky.lastIndex = i;
    const m = sticky.exec(text);
    if (m) i += m[0].length;
    return m;
  };
  const limit = 1 << nVars;

  function list(): number[] {
    skip();
    const open = i;
    if (!match(/\(/)) throw new ParseError('Expected "(" to start the list of terms.', i);
    const out: number[] = [];
    if (match(/\)/)) return out;
    for (;;) {
      skip();
      const at = i;
      const num = match(/\d+/);
      if (!num) throw new ParseError('Expected a term number.', i);
      const v = Number(num[0]);
      if (v >= limit)
        throw new ParseError(
          `Term ${v} is out of range: ${nVars} variables allow 0 to ${limit - 1}.`,
          at,
        );
      if (!out.includes(v)) out.push(v);
      if (match(/,/)) continue;
      if (match(/\)/)) return out;
      if (i >= text.length) throw new ParseError('This list is never closed with ")".', open);
      throw new ParseError('Expected "," or ")".', i);
    }
  }

  const max = match(/(?:Π|∏|π)\s*M?|M/);
  const min = !max && match(/(?:Σ|∑|σ)\s*m?|m/);
  if (!max && !min) throw new ParseError('Start with Σm( ... ) or ΠM( ... ).', i);
  const terms = list();
  let dontCares: number[] = [];
  match(/[+·*]/);
  skip();
  if (i < text.length) {
    if (!match(/[dD]/)) throw new ParseError("Expected d( ... ) for the don't-cares.", i);
    const at = i;
    dontCares = list();
    const clash = dontCares.find((d) => terms.includes(d));
    if (clash !== undefined)
      throw new ParseError(`Term ${clash} is listed both as a term and as a don't-care.`, at);
  }
  skip();
  if (i < text.length) throw new ParseError(`Unexpected "${text[i]}" after the list.`, i);
  const asc = (a: number, b: number) => a - b;
  return {
    kind: max ? 'maxterm' : 'minterm',
    terms: terms.sort(asc),
    dontCares: dontCares.sort(asc),
  };
}
