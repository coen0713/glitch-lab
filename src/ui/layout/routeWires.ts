export interface Point {
  x: number;
  y: number;
}
export interface WireEnds {
  /** Wires with the same net may share a line. Others must not. */
  net: string;
  from: Point;
  to: Point;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Segment {
  net: string;
  a: Point;
  b: Point;
}

const GAP = 5;
/** Shortest straight piece next to a pin. */
const PIN = 9;

const segmentsOf = (net: string, pts: Point[]): Segment[] =>
  pts.slice(1).map((b, i) => ({ net, a: pts[i], b }));

const span = (s: Segment) => ({
  x0: Math.min(s.a.x, s.b.x),
  x1: Math.max(s.a.x, s.b.x),
  y0: Math.min(s.a.y, s.b.y),
  y1: Math.max(s.a.y, s.b.y),
});

/** True when two parallel segments lie on top of each other and would look connected. */
export function overlaps(s: Segment, t: Segment): boolean {
  const [p, q] = [span(s), span(t)];
  const flat = (r: typeof p) => r.y0 === r.y1;
  if (flat(p) !== flat(q)) return false;
  const [near, shared] = flat(p)
    ? [Math.abs(p.y0 - q.y0), Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)]
    : [Math.abs(p.x0 - q.x0), Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)];
  return near < GAP && shared > 0;
}

/** True when a segment runs through the body of a part. */
export function hits(s: Segment, b: Box): boolean {
  const p = span(s);
  return (
    p.x1 > b.x - b.w / 2 && p.x0 < b.x + b.w / 2 && p.y1 > b.y - b.h / 2 && p.y0 < b.y + b.h / 2
  );
}

function crosses(s: Segment, t: Segment): boolean {
  const [p, q] = [span(s), span(t)];
  return p.x0 < q.x1 && p.x1 > q.x0 && p.y0 < q.y1 && p.y1 > q.y0;
}

/** Possible routes from simplest to longest: one bend pair first, then a detour channel. */
function candidates({ from: a, to: b }: WireEnds, detour: boolean): Point[][] {
  if (!detour) {
    if (b.x < a.x + 16) return [];
    const n = Math.min(24, Math.floor((b.x - a.x) / 8) - 1);
    return Array.from({ length: n }, (_, i) => {
      const x = Math.round(a.x + ((b.x - a.x) * (i + 1)) / (n + 1));
      return [a, { x, y: a.y }, { x, y: b.y }, b];
    });
  }
  const [top, bottom] = [Math.min(a.y, b.y) - 160, Math.max(a.y, b.y) + 160];
  const out: Point[][] = [];
  for (let y = Math.max(8, Math.round(top / 8) * 8 + 4); y <= bottom; y += 8)
    for (const i of [0, 1, 2])
      for (const j of [0, 1, 2]) {
        const [x1, x2] = [a.x + PIN + i * 8, b.x - PIN - j * 8];
        out.push([a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]);
      }
  return out;
}

/**
 * Routes editor wires one at a time. Each takes the cheapest route that avoids parts and never
 * runs along a wire of another net when some route allows it.
 */
export function routeWires(wires: WireEnds[], boxes: Box[]): Point[][] {
  // Reserve the line right next to every pin first, since nothing can route around a pin.
  const placed: Segment[] = wires.flatMap((w) => [
    { net: w.net, a: w.from, b: { x: w.from.x + PIN, y: w.from.y } },
    { net: w.net, a: { x: w.to.x - PIN, y: w.to.y }, b: w.to },
  ]);
  return wires.map((w) => {
    let best: Point[] = [w.from, { x: w.from.x, y: w.to.y }, w.to];
    let bestCost = Infinity;
    for (const detour of [false, true]) {
      if (bestCost < 1000) break;
      for (const pts of candidates(w, detour)) {
        let cost = pts.length * 2;
        for (const s of segmentsOf(w.net, pts)) {
          cost += (Math.abs(s.a.x - s.b.x) + Math.abs(s.a.y - s.b.y)) / 100;
          for (const b of boxes) if (hits(s, b)) cost += 1000;
          for (const t of placed) {
            if (t.net === w.net) continue;
            if (overlaps(s, t)) cost += 1000;
            else if (crosses(s, t)) cost += 1;
          }
        }
        if (cost < bestCost) [best, bestCost] = [pts, cost];
      }
    }
    placed.push(...segmentsOf(w.net, best));
    return best;
  });
}

export const pathOf = (pts: Point[]) => `M${pts.map((p) => `${p.x},${p.y}`).join(' L')}`;
