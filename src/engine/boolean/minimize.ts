import { covers, cubeKey, literalCount, popcount } from './cube';
import { indicesOf } from './func';
import type { BoolFunc, Cover, Cube, Form } from './types';

/** Quine-McCluskey step 1: merge cubes that differ in one literal until nothing merges. */
export function primeImplicants(n: number, care: number[], dontCares: number[]): Cube[] {
  const mask = (1 << n) - 1;
  let level = new Map<string, Cube>();
  for (const value of [...care, ...dontCares]) level.set(cubeKey({ mask, value }), { mask, value });
  const primes: Cube[] = [];
  while (level.size) {
    const next = new Map<string, Cube>();
    for (const c of level.values()) {
      let merged = false;
      for (let bit = 1; bit <= mask; bit <<= 1) {
        if (!(c.mask & bit) || !level.has(cubeKey({ mask: c.mask, value: c.value ^ bit })))
          continue;
        merged = true;
        const bigger = { mask: c.mask & ~bit, value: c.value & ~bit };
        next.set(cubeKey(bigger), bigger);
      }
      if (!merged) primes.push(c);
    }
    level = next;
  }
  // A prime that covers only don't-cares can never help the cover.
  return primes
    .filter((p) => care.some((m) => covers(p, m)))
    .sort((a, b) => popcount(a.mask) - popcount(b.mask) || b.mask - a.mask || a.value - b.value);
}

const bitCount = (p: bigint) => {
  let n = 0;
  for (; p; p &= p - 1n) n++;
  return n;
};

/**
 * Petrick's method. Each uncovered minterm contributes a sum (P1 + P2 + ...), and the product of
 * those sums is expanded with absorption (X + XY = X). Partial products that cannot beat a known
 * cover are dropped, which keeps the answer exact and the expansion small.
 * Cost order: fewest terms, then fewest literals.
 * Returns every cheapest selection, as index lists into `primes`.
 */
export function petrick(primes: Cube[], minterms: number[]): number[][] {
  if (!minterms.length) return [[]];
  // A row that contains another row is satisfied automatically.
  const rows = minterms
    .map((m) => primes.flatMap((p, i) => (covers(p, m) ? [i] : [])))
    .sort((a, b) => a.length - b.length)
    .filter((r, i, all) => !all.slice(0, i).some((q) => q.every((x) => r.includes(x))));
  const bound = greedyCoverSize(rows);
  const bit = primes.map((_, i) => 1n << BigInt(i));
  const rowMasks = rows.map((r) => r.reduce((s, i) => s | bit[i], 0n));

  /** Unsatisfied rows that share no prime each need a term of their own. */
  const atLeast = (product: bigint, from: number) => {
    let used = 0n;
    let need = 0;
    for (let i = from; i < rowMasks.length; i++)
      if (!(rowMasks[i] & product) && !(rowMasks[i] & used)) {
        used |= rowMasks[i];
        need++;
      }
    return need;
  };

  let products = [0n];
  rows.forEach((row, ri) => {
    const next = new Set<bigint>();
    for (const p of products) {
      if (p & rowMasks[ri]) next.add(p);
      else for (const i of row) next.add(p | bit[i]);
    }
    const viable = [...next]
      .map((p) => ({ p, n: bitCount(p) }))
      .filter(({ p, n }) => n + atLeast(p, ri + 1) <= bound)
      .sort((a, b) => a.n - b.n);
    products = [];
    for (const { p } of viable) if (!products.some((q) => (q & p) === q)) products.push(p);
  });

  const fewest = Math.min(...products.map(bitCount));
  const sets = products
    .filter((p) => bitCount(p) === fewest)
    .map((p) => primes.flatMap((_, i) => (p & bit[i] ? [i] : [])));
  const literals = (s: number[]) => literalCount(s.map((i) => primes[i]));
  const best = Math.min(...sets.map(literals));
  return sets.filter((s) => literals(s) === best);
}

/** Size of a quick, valid cover. It only serves as an upper bound for Petrick's method. */
function greedyCoverSize(rows: number[][]): number {
  let left = rows;
  let n = 0;
  while (left.length) {
    const count = new Map<number, number>();
    for (const r of left) for (const i of r) count.set(i, (count.get(i) ?? 0) + 1);
    const [pick] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
    left = left.filter((r) => !r.includes(pick));
    n++;
  }
  return n;
}

export interface Minimization {
  form: Form;
  vars: string[];
  primes: Cube[];
  /** `because` is a minterm that no other prime implicant covers. */
  essential: { cube: Cube; because: number }[];
  /** Terms picked by Petrick's method for what the essential primes leave uncovered. */
  extra: Cube[];
  /** Cells still uncovered after the essential primes. */
  uncovered: number[];
  cover: Cover;
  /** Every equally cheap cover, including `cover`. */
  alternatives: Cover[];
}

export function minimize(f: BoolFunc, form: Form): Minimization {
  const care = indicesOf(f, form === 'SOP' ? 1 : 0);
  const primes = primeImplicants(f.vars.length, care, indicesOf(f, 'X'));
  const essential: { cube: Cube; because: number }[] = [];
  for (const m of care) {
    const hits = primes.filter((p) => covers(p, m));
    if (hits.length === 1 && !essential.some((e) => e.cube === hits[0]))
      essential.push({ cube: hits[0], because: m });
  }
  const uncovered = care.filter((m) => !essential.some((e) => covers(e.cube, m)));
  const rest = primes.filter((p) => uncovered.some((m) => covers(p, m)));
  const choices = petrick(rest, uncovered).map((s) => s.map((i) => rest[i]));
  const base = essential.map((e) => e.cube);
  // Print terms in the same order as the prime implicant list.
  const alternatives = choices.map((extra) => ({
    form,
    cubes: primes.filter((p) => base.includes(p) || extra.includes(p)),
  }));
  return {
    form,
    vars: f.vars,
    primes,
    essential,
    extra: choices[0],
    uncovered,
    cover: alternatives[0],
    alternatives,
  };
}
