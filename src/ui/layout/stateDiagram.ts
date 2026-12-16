import { comboText, type Fsm, type State, type StateId } from '../../engine/fsm/model';

export const RADIUS = 27;
const CHAR = 7.8;
const LINE = 15;
const RESET_ANGLE = Math.atan2(-RADIUS - 4, -RADIUS - 24);

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
export interface PlacedArc {
  from: StateId;
  to: StateId;
  /** One line per distinct output. */
  text: string[];
  path: string;
  label: Point;
  /** Points along the line, used to keep labels clear of it. */
  samples: Point[];
}

interface Arc {
  from: State;
  to: State;
  text: string[];
}

/** Arcs with the same ends are drawn once, with one label line per distinct output. */
function arcsOf(m: Fsm): Arc[] {
  const n = m.inputs.length;
  return m.states.flatMap((s) => {
    const byTarget = new Map<StateId, number[]>();
    s.next.forEach((e, k) => {
      if (e.to && e.to !== '-') byTarget.set(e.to, [...(byTarget.get(e.to) ?? []), k]);
    });
    return [...byTarget].flatMap(([id, ks]) => {
      const to = m.states.find((x) => x.id === id);
      if (!to) return [];
      if (m.kind === 'moore')
        return [{ from: s, to, text: n ? [ks.map((k) => comboText(k, n)).join(', ')] : [] }];
      const byOut = new Map<string, number[]>();
      ks.forEach((k) => byOut.set(s.next[k].out, [...(byOut.get(s.next[k].out) ?? []), k]));
      const text = [...byOut].map(
        ([out, kk]) => `${kk.map((k) => comboText(k, n)).join(', ')}/${out.replace(/-/g, 'X')}`,
      );
      return [{ from: s, to, text }];
    });
  });
}

export function labelBox(p: Point, text: string[]): Rect {
  const w = (Math.max(0, ...text.map((t) => t.length)) * CHAR) / 2 + 2;
  const h = (text.length * LINE) / 2;
  return { x0: p.x - w, x1: p.x + w, y0: p.y - h, y1: p.y + h };
}
export const boxesTouch = (a: Rect, b: Rect) =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inBox = (p: Point, r: Rect) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;

function sample(points: Point[]): Point[] {
  // De Casteljau works for both the quadratic arcs and the cubic loops.
  const at = (t: number) => {
    let p = points;
    while (p.length > 1)
      p = p
        .slice(1)
        .map((b, i) => ({ x: p[i].x + (b.x - p[i].x) * t, y: p[i].y + (b.y - p[i].y) * t }));
    return p[0];
  };
  return Array.from({ length: 33 }, (_, i) => at(i / 32));
}

/** Positions every transition line and label so that they stay clear of states and each other. */
export function layoutArcs(m: Fsm): PlacedArc[] {
  const arcs = arcsOf(m);
  const lines = new Map<Arc, { path: string; samples: Point[] }>();

  for (const arc of arcs) {
    const { from: a, to: b } = arc;
    if (a === b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
    const draw = (bow: number) => {
      const c = { x: (a.x + b.x) / 2 + nx * bow * 2, y: (a.y + b.y) / 2 + ny * bow * 2 };
      const edge = (s: State, gap: number) => {
        const d = Math.hypot(c.x - s.x, c.y - s.y) || 1;
        return { x: s.x + ((c.x - s.x) / d) * gap, y: s.y + ((c.y - s.y) / d) * gap };
      };
      const [p, q] = [edge(a, RADIUS), edge(b, RADIUS + 3)];
      return { path: `M${p.x},${p.y} Q${c.x},${c.y} ${q.x},${q.y}`, samples: sample([p, c, q]) };
    };
    const paired = arcs.some((o) => o.from === b && o.to === a);
    // Opposite arcs bow apart. Any arc that would run behind another state goes around it.
    const bows = paired ? [26, 55, 85, 115] : [0, 30, -30, 55, -55, 85, -85, 115, -115];
    const options = bows.map(draw);
    const others = m.states.filter((s) => s !== a && s !== b);
    const room = (o: { samples: Point[] }) =>
      Math.min(
        ...others.flatMap((s) => o.samples.map((p) => Math.hypot(p.x - s.x, p.y - s.y))),
        // Curves that leave the top or left of the drawing area count as blocked.
        ...o.samples.map((p) => (p.x < 6 || p.y < 6 ? 0 : Infinity)),
      );
    // In a crowded diagram nothing may be fully clear, so take the roomiest curve.
    const clear = options.find((o) => room(o) > RADIUS + 8);
    lines.set(arc, clear ?? options.reduce((best, o) => (room(o) > room(best) ? o : best)));
  }

  const labels = new Map<Arc, Point>();
  const boxes: Rect[] = m.states.map((s) => ({
    x0: s.x - RADIUS,
    x1: s.x + RADIUS,
    y0: s.y - RADIUS,
    y1: s.y + RADIUS,
  }));
  const reset = m.states.find((s) => s.id === m.reset);
  if (reset) {
    const [x, y] = [reset.x - RADIUS - 24, reset.y - RADIUS - 4];
    boxes.push({ x0: x, x1: reset.x - RADIUS * 0.7, y0: y, y1: reset.y - RADIUS * 0.6 });
  }
  const labelCost = (box: Rect, own: Arc) => {
    let cost = box.y0 < 2 || box.x0 < 2 ? 80 : 0;
    for (const b of boxes) if (boxesTouch(box, b)) cost += 100;
    for (const [arc, l] of lines)
      if (l.samples.some((p) => inBox(p, box))) cost += arc === own ? 60 : 40;
    return cost;
  };

  for (const arc of arcs) {
    const { from: a, to: b, text } = arc;
    if (a !== b) continue;
    const half = labelBox(a, text).x1 - a.x;
    let best = { cost: Infinity, path: '', samples: [] as Point[], label: { x: a.x, y: a.y } };
    for (let k = 0; k < 16; k++) {
      const ang = -Math.PI / 2 + ((k % 2 ? -1 : 1) * Math.ceil(k / 2) * Math.PI) / 8;
      const p = (t: number, d: number) => ({ x: a.x + d * Math.cos(t), y: a.y + d * Math.sin(t) });
      const pts = [
        p(ang - 0.42, RADIUS),
        p(ang - 0.62, RADIUS + 48),
        p(ang + 0.62, RADIUS + 48),
        p(ang + 0.42, RADIUS + 3),
      ];
      const [s, c1, c2, e] = pts.map((q) => `${q.x},${q.y}`);
      const reach = RADIUS + 40;
      const label = {
        x: a.x + (reach + half) * Math.cos(ang),
        y: a.y + (reach + (text.length * LINE) / 2) * Math.sin(ang),
      };
      const samples = sample(pts);
      // The loop and its label count as one shape, so no other arc may pass between them.
      const lb = labelBox(label, text);
      const xs = [...samples.map((q) => q.x), lb.x0, lb.x1];
      const ys = [...samples.map((q) => q.y), lb.y0, lb.y1];
      const body = {
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        y0: Math.min(...ys),
        y1: Math.max(...ys),
      };
      let cost = labelCost(labelBox(label, text), arc) + Math.ceil(k / 2);
      for (const l of lines.values()) if (l.samples.some((q) => inBox(q, body))) cost += 45;
      for (const [i, r] of boxes.entries())
        if (m.states[i] !== a && boxesTouch(body, r)) cost += 60;
      // Stay on the visible side of the canvas.
      if (label.x - half < 4 || label.y < 12) cost += 80;
      if (
        reset === a &&
        Math.abs(Math.atan2(Math.sin(ang - RESET_ANGLE), Math.cos(ang - RESET_ANGLE))) < 0.9
      )
        cost += 60;
      if (cost < best.cost) best = { cost, path: `M${s} C${c1} ${c2} ${e}`, samples, label };
    }
    lines.set(arc, best);
    labels.set(arc, best.label);
    boxes.push(labelBox(best.label, text));
  }

  for (const arc of arcs) {
    if (arc.from === arc.to) continue;
    const { samples } = lines.get(arc)!;
    const own = labelBox({ x: 0, y: 0 }, arc.text);
    let best = { cost: Infinity, label: samples[16] };
    for (const i of [16, 13, 19, 10, 22, 7, 25]) {
      const [p, q, r] = [samples[i - 1], samples[i], samples[i + 1]];
      const len = Math.hypot(r.x - p.x, r.y - p.y) || 1;
      const [nx, ny] = [-(r.y - p.y) / len, (r.x - p.x) / len];
      const off = 5 + Math.abs(nx) * own.x1 + Math.abs(ny) * own.y1;
      for (const side of [1, -1]) {
        const label = { x: q.x + nx * off * side, y: q.y + ny * off * side };
        const cost = labelCost(labelBox(label, arc.text), arc) + Math.abs(i - 16) / 3;
        if (cost < best.cost) best = { cost, label };
      }
    }
    labels.set(arc, best.label);
    if (arc.text.length) boxes.push(labelBox(best.label, arc.text));
  }

  return arcs.map((arc) => ({
    from: arc.from.id,
    to: arc.to.id,
    text: arc.text,
    ...lines.get(arc)!,
    label: labels.get(arc)!,
  }));
}
