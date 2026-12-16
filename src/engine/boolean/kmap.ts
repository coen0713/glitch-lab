import { covers } from './cube';
import type { Cube } from './types';

export interface KMapLayout {
  /** Variables that choose between stacked maps (5 and 6 variable functions only). */
  mapVars: string[];
  colVars: string[];
  rowVars: string[];
  /** Codes in display order. */
  mapCodes: number[];
  colCodes: number[];
  rowCodes: number[];
  cell(map: number, row: number, col: number): number;
}

const gray = (bits: number) => (bits === 2 ? [0, 1, 3, 2] : bits === 1 ? [0, 1] : [0]);

/** `swap` puts the leading variables down the side instead of across the top. */
export function kmapLayout(vars: string[], swap = false): KMapLayout {
  const nMap = Math.max(0, vars.length - 4);
  const rest = vars.slice(nMap);
  const lead = Math.ceil(rest.length / 2);
  const first = rest.slice(0, lead);
  const second = rest.slice(lead);
  const mapCodes = gray(nMap);
  const firstCodes = gray(first.length);
  const secondCodes = gray(second.length);
  const index = (map: number, a: number, b: number) =>
    (((mapCodes[map] << first.length) | firstCodes[a]) << second.length) | secondCodes[b];
  return {
    mapVars: vars.slice(0, nMap),
    colVars: swap ? second : first,
    rowVars: swap ? first : second,
    mapCodes,
    colCodes: swap ? secondCodes : firstCodes,
    rowCodes: swap ? firstCodes : secondCodes,
    cell: (map, row, col) => (swap ? index(map, row, col) : index(map, col, row)),
  };
}

export interface GroupPiece {
  row: number;
  col: number;
  rows: number;
  cols: number;
  /** Edges where the group continues on the other side of the map. */
  open: { top: boolean; right: boolean; bottom: boolean; left: boolean };
}

function runs(hit: boolean[]) {
  const out: { start: number; len: number; openStart: boolean; openEnd: boolean }[] = [];
  hit.forEach((h, i) => {
    if (!h) return;
    const last = out.at(-1);
    if (last && last.start + last.len === i) last.len++;
    else out.push({ start: i, len: 1, openStart: false, openEnd: false });
  });
  // Two separate runs on a Gray-coded axis always join around the edge.
  if (out.length === 2) {
    out[0].openStart = true;
    out[1].openEnd = true;
  }
  return out;
}

/** Splits a cube into the rectangles to draw on one map, including wrap-around halves. */
export function groupPieces(c: Cube, layout: KMapLayout, map: number): GroupPiece[] {
  const hit = (r: number, k: number) => covers(c, layout.cell(map, r, k));
  const rowHit = layout.rowCodes.map((_, r) => layout.colCodes.some((_, k) => hit(r, k)));
  const colHit = layout.colCodes.map((_, k) => layout.rowCodes.some((_, r) => hit(r, k)));
  return runs(rowHit).flatMap((r) =>
    runs(colHit).map((k) => ({
      row: r.start,
      col: k.start,
      rows: r.len,
      cols: k.len,
      open: { top: r.openStart, bottom: r.openEnd, left: k.openStart, right: k.openEnd },
    })),
  );
}
