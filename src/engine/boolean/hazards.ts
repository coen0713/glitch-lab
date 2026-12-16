import { covers, popcount, varBit } from './cube';
import { assignment, funcFromCover, indicesOf } from './func';
import { primeImplicants } from './minimize';
import type { Cover, Cube } from './types';

export interface Hazard {
  kind: 'static0' | 'static1';
  variable: string;
  /** The adjacent cells. The changing variable is 0 in `low` and 1 in `high`. */
  low: number;
  high: number;
  /** A group covering each cell. No group covers both. */
  lowCube: Cube;
  highCube: Cube;
  /** The consensus group that bridges both cells. */
  fix: Cube;
  text: string;
}

/**
 * Finds every pair of adjacent covered cells that no single group contains.
 * In a two-level circuit those are exactly the single-input static hazards:
 * static-1 for SOP (adjacent 1s) and static-0 for POS (adjacent 0s).
 * Cells are judged by what the circuit outputs, so a don't-care used as a 1 counts as a 1.
 */
export function staticHazards(cover: Cover, vars: string[]): Hazard[] {
  const { on, primes } = implemented(cover, vars);
  const kind = cover.form === 'SOP' ? 'static1' : 'static0';
  const out: Hazard[] = [];
  vars.forEach((variable, i) => {
    const bit = varBit(i, vars.length);
    for (const low of on) {
      const high = low | bit;
      if (low & bit || !on.includes(high)) continue;
      if (cover.cubes.some((c) => covers(c, low) && covers(c, high))) continue;
      const env = assignment(vars, low);
      const others = vars.filter((v) => v !== variable).map((v) => `${v}=${env[v]}`);
      out.push({
        kind,
        variable,
        low,
        high,
        lowCube: cover.cubes.find((c) => covers(c, low))!,
        highCube: cover.cubes.find((c) => covers(c, high))!,
        // `primes` is sorted largest group first, so this is the cheapest bridging term.
        fix: primes.find((p) => covers(p, low) && covers(p, high))!,
        text: `Static-${kind === 'static1' ? 1 : 0} hazard when ${variable} changes${others.length ? ` with ${others.join(', ')}` : ''}.`,
      });
    }
  });
  return out;
}

/** Adds bridging groups, most useful first, until no adjacent pair is left exposed. */
export function fixHazards(cover: Cover, vars: string[]): { cover: Cover; added: Cube[] } {
  const added: Cube[] = [];
  let left = staticHazards(cover, vars);
  const { primes } = implemented(cover, vars);
  while (left.length) {
    const bridges = (p: Cube, h: Hazard) => covers(p, h.low) && covers(p, h.high);
    const score = (p: Cube) => left.filter((h) => bridges(p, h)).length * 10 - popcount(p.mask);
    const best = primes.reduce((a, b) => (score(b) > score(a) ? b : a));
    added.push(best);
    left = left.filter((h) => !bridges(best, h));
  }
  return { cover: { form: cover.form, cubes: [...cover.cubes, ...added] }, added };
}

function implemented(cover: Cover, vars: string[]) {
  const on = indicesOf(funcFromCover(cover, vars), cover.form === 'SOP' ? 1 : 0);
  return { on, primes: primeImplicants(vars.length, on, []) };
}
