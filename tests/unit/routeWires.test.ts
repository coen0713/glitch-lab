import { describe, expect, it } from 'vitest';
import { hits, overlaps, routeWires, type Segment } from '../../src/ui/layout/routeWires';

const box = { x: 200, y: 100, w: 60, h: 60 };
const segs = (net: string, pts: { x: number; y: number }[]): Segment[] =>
  pts.slice(1).map((b, i) => ({ net, a: pts[i], b }));

describe('editor wire routing', () => {
  it('goes around a part that is in the way', () => {
    const [p] = routeWires([{ net: 'a', from: { x: 20, y: 100 }, to: { x: 400, y: 100 } }], [box]);
    expect(segs('a', p).some((s) => hits(s, box))).toBe(false);
  });

  it('routes feedback without crossing the part it leaves', () => {
    const [p] = routeWires([{ net: 'a', from: { x: 241, y: 84 }, to: { x: 159, y: 84 } }], [box]);
    expect(segs('a', p).some((s) => hits(s, box))).toBe(false);
  });

  it('keeps different nets off each other even when their pins line up', () => {
    const wires = [
      { net: 'a', from: { x: 20, y: 100 }, to: { x: 300, y: 200 } },
      { net: 'b', from: { x: 20, y: 200 }, to: { x: 300, y: 100 } },
      { net: 'c', from: { x: 20, y: 150 }, to: { x: 300, y: 150 } },
    ];
    const all = routeWires(wires, []).flatMap((p, i) => segs(wires[i].net, p));
    for (const s of all)
      for (const t of all) if (s.net !== t.net) expect(overlaps(s, t)).toBe(false);
  });
});
