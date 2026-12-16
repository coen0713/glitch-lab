import { comboCount, outputOf, reachable, stateById, type Fsm, type StateId } from './model';

export interface PairCell {
  a: StateId;
  b: StateId;
  /** Next-state pairs that must also be equivalent. Pairs of identical states are left out. */
  implied: [StateId, StateId][];
  /** 0 = outputs differ, 1 and up = crossed out in that pass, null = equivalent. */
  crossed: number | null;
  /** The implied pair that caused the cross. */
  because?: [StateId, StateId];
}

export interface ImplicationTable {
  states: StateId[];
  cells: PairCell[];
  /** Number of passes that crossed something out, not counting the output comparison. */
  passes: number;
}

const key = (a: StateId, b: StateId) => JSON.stringify([a, b].sort());

/**
 * Implication-table method. Unreachable states are dropped first.
 * A don't-care only matches another don't-care. That is always safe, but it can miss mergers,
 * because compatibility of incompletely specified states is not transitive.
 */
export function implicationTable(m: Fsm): ImplicationTable {
  const live = reachable(m);
  const states = m.states.filter((s) => live.has(s.id));
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);
  const cells: PairCell[] = [];
  const byKey = new Map<string, PairCell>();
  states.forEach((b, j) =>
    states.slice(0, j).forEach((a) => {
      const implied = new Map<string, [StateId, StateId]>();
      let clash = false;
      for (const k of combos) {
        if (outputOf(m, a, k) !== outputOf(m, b, k)) clash = true;
        const [p, q] = [a.next[k].to, b.next[k].to];
        if (p === q) continue;
        // A defined state can never match a don't-care or a missing entry.
        if (p === null || q === null || p === '-' || q === '-') clash = true;
        else if (key(p, q) !== key(a.id, b.id)) implied.set(key(p, q), [p, q]);
      }
      const cell: PairCell = {
        a: a.id,
        b: b.id,
        implied: [...implied.values()],
        crossed: clash ? 0 : null,
      };
      cells.push(cell);
      byKey.set(key(a.id, b.id), cell);
    }),
  );
  let passes = 0;
  for (;;) {
    const pass = passes + 1;
    let any = false;
    for (const c of cells) {
      if (c.crossed !== null) continue;
      // Only crosses from earlier passes count, so each pass matches one sweep done by hand.
      const bad = c.implied.find(([p, q]) => {
        const x = byKey.get(key(p, q))!.crossed;
        return x !== null && x < pass;
      });
      if (!bad) continue;
      c.crossed = pass;
      c.because = bad;
      any = true;
    }
    if (!any) break;
    passes = pass;
  }
  return { states: states.map((s) => s.id), cells, passes };
}

/** Equivalence classes from the uncrossed pairs, in state order. */
export function classesFromTable(t: ImplicationTable): StateId[][] {
  const equal = new Set(t.cells.filter((c) => c.crossed === null).map((c) => key(c.a, c.b)));
  const classes: StateId[][] = [];
  for (const s of t.states) {
    const home = classes.find((c) => equal.has(key(c[0], s)));
    if (home) home.push(s);
    else classes.push([s]);
  }
  return classes;
}

/** Partition refinement: split by outputs, then by next-state blocks, until nothing changes. */
export function partitionRefinement(m: Fsm): StateId[][][] {
  const live = reachable(m);
  const states = m.states.filter((s) => live.has(s.id));
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);
  const split = (sig: (id: StateId) => string) => {
    const blocks = new Map<string, StateId[]>();
    for (const s of states) {
      const k = sig(s.id);
      blocks.set(k, [...(blocks.get(k) ?? []), s.id]);
    }
    return [...blocks.values()];
  };
  const rounds = [split((id) => combos.map((k) => outputOf(m, stateById(m, id)!, k)).join())];
  for (;;) {
    const now = rounds.at(-1)!;
    const block = (to: StateId | '-' | null) =>
      to === null || to === '-' ? String(to) : String(now.findIndex((b) => b.includes(to)));
    const next = split((id) =>
      [block(id), ...stateById(m, id)!.next.map((e) => block(e.to))].join(),
    );
    if (next.length === now.length) return rounds;
    rounds.push(next);
  }
}

/** Keeps the first state of each class and redirects every transition to it. */
export function reduceFsm(m: Fsm, classes: StateId[][]): Fsm {
  const rep = new Map(classes.flatMap((c) => c.map((id) => [id, c[0]] as const)));
  return {
    ...m,
    reset: rep.get(m.reset) ?? m.reset,
    states: classes.map(([id]) => {
      const s = stateById(m, id)!;
      const to = (x: StateId | '-' | null) => (x === null || x === '-' ? x : rep.get(x)!);
      return { ...s, next: s.next.map((e) => ({ ...e, to: to(e.to) })) };
    }),
  };
}

export const minimizeFsm = (m: Fsm) => reduceFsm(m, classesFromTable(implicationTable(m)));
