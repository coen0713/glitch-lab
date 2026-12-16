/** A truth-table entry. 'X' is a don't-care. */
export type Cell = 0 | 1 | 'X';

/**
 * A single-output Boolean function and the single source of truth for Part 1.
 * `cells[m]` is the value for minterm `m`; `vars[0]` is the most significant bit of `m`.
 */
export interface BoolFunc {
  vars: string[];
  cells: Cell[];
}

export type Form = 'SOP' | 'POS';

/** Bit `i` of `mask` is set when the variable on that bit appears; `value` holds its polarity. */
export interface Cube {
  mask: number;
  value: number;
}

/**
 * For SOP, cubes cover the 1s and each prints as a product term.
 * For POS, cubes cover the 0s and each prints as a sum term.
 */
export interface Cover {
  form: Form;
  cubes: Cube[];
}

export const MAX_VARS = 6;
