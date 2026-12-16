import { topoGates } from '../../engine/netlist/analyze';
import type { FlipFlop, Gate, NetId, Netlist } from '../../engine/netlist/types';

/**
 * Left-to-right schematic layout.
 *
 * Columns hold the sources (inputs and flip-flop outputs), then gates by logic level, then the
 * output terminals and flip-flops. Between two columns is a channel where every net gets its own
 * vertical track. A net that skips a column gets its own row through that column. Two different
 * nets can therefore cross at right angles but can never share a line segment.
 *
 * Flip-flop feedback is shown by name: Q leaves the flip-flop on the right and appears again as
 * a source on the left, which keeps state machines readable.
 */

export interface Pin {
  net: NetId;
  x: number;
  y: number;
}

export interface LayoutNode {
  key: string;
  kind: 'input' | 'state' | 'const' | 'gate' | 'output' | 'ff';
  /** Center of the symbol. */
  x: number;
  y: number;
  w: number;
  h: number;
  pins: Pin[];
  out?: Pin;
  gate?: Gate;
  ff?: FlipFlop;
  label: string;
}

export interface LayoutWire {
  net: NetId;
  segments: [number, number, number, number][];
  dots: [number, number][];
}

export interface SchematicLayout {
  width: number;
  height: number;
  nodes: LayoutNode[];
  wires: LayoutWire[];
}

const PIN = 16;
const GRID = 8;
const TRACK = 11;
const GAP = 16;
const GATE_W = 54;
const FF_W = 64;
const TERMINAL_W = 46;

interface Item {
  net?: NetId;
  node?: Omit<LayoutNode, 'x' | 'y' | 'pins' | 'out'> & { inputs: NetId[]; out?: NetId };
  h: number;
  y: number;
}

/** Least-squares placement that keeps order and minimum spacing (pool adjacent violators). */
function place(items: Item[], desired: Map<Item, number>, shift: number) {
  items.sort((a, b) => desired.get(a)! - desired.get(b)!);
  const offset: number[] = [];
  items.forEach((it, i) => {
    const gap = i ? (items[i - 1].h + it.h) / 2 + 2 * GRID : 0;
    offset.push(i ? offset[i - 1] + Math.ceil(gap / GRID) * GRID : 0);
  });
  const blocks: { sum: number; n: number }[] = [];
  items.forEach((it, i) => {
    blocks.push({ sum: desired.get(it)! - offset[i], n: 1 });
    while (blocks.length > 1) {
      const [a, b] = blocks.slice(-2);
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  });
  let i = 0;
  for (const b of blocks) {
    const base = Math.round((b.sum / b.n - shift) / GRID) * GRID + shift;
    for (let k = 0; k < b.n; k++, i++) items[i].y = base + offset[i];
  }
}

export function layoutSchematic(n: Netlist): SchematicLayout {
  // First try rows that line up. If that forces two nets onto one line, stagger the columns so
  // that a wire leaving a column can never share a height with a pin of the next one.
  return tryLayout(n, 0) ?? tryLayout(n, GRID / 2)!;
}

function tryLayout(n: Netlist, stagger: number): SchematicLayout | null {
  const { order, loop } = topoGates(n);
  const gates = [...order, ...loop];
  const level = new Map<NetId, number>();
  const ffNets = new Set(n.ffs.flatMap((f) => [f.q, f.qn ?? f.q]));
  for (const g of gates)
    level.set(g.output, 1 + Math.max(0, ...g.inputs.map((i) => level.get(i) ?? 0)));
  const last = Math.max(0, ...level.values()) + 1;

  const used = new Set([...gates.flatMap((g) => g.inputs), ...n.ffs.flatMap((f) => f.inputs)]);
  n.outputs.forEach((o) => used.add(o));
  const clocks = new Set(n.ffs.flatMap((f) => [f.clk, f.presetN, f.clearN]));
  const sources = [
    ...n.inputs.filter((i) => used.has(i) || !clocks.has(i)),
    ...[...ffNets].filter((q) => used.has(q)),
    ...['0', '1'].filter((c) => used.has(c)),
  ];

  const cols: Item[][] = Array.from({ length: last + 1 }, () => []);
  for (const s of sources) {
    const kind = n.inputs.includes(s) ? 'input' : ffNets.has(s) ? 'state' : 'const';
    cols[0].push({
      node: { key: `src:${s}`, kind, w: TERMINAL_W, h: 24, inputs: [], out: s, label: s },
      h: 24,
      y: 0,
    });
  }
  for (const g of gates) {
    const h = Math.max(38, g.inputs.length * PIN + 6);
    const node = { kind: 'gate' as const, w: GATE_W, h, inputs: g.inputs, out: g.output, gate: g };
    cols[level.get(g.output)!].push({
      node: { ...node, key: g.id, label: g.type },
      h: h + 12,
      y: 0,
    });
  }
  for (const f of n.ffs) {
    const node = { key: f.id, kind: 'ff' as const, w: FF_W, h: 72, inputs: f.inputs, ff: f };
    cols[last].push({ node: { ...node, label: f.q }, h: 92, y: 0 });
  }
  for (const o of n.outputs) {
    const node = { key: `out:${o}`, kind: 'output' as const, w: TERMINAL_W, h: 24, inputs: [o] };
    cols[last].push({ node: { ...node, label: o }, h: 24, y: 0 });
  }

  // Give every net a row through each column it has to cross.
  const driverCol = (net: NetId) => level.get(net) ?? 0;
  const reach = new Map<NetId, number>();
  cols.forEach((items, c) =>
    items.forEach((it) =>
      it.node?.inputs.forEach((i) => reach.set(i, Math.max(reach.get(i) ?? 0, c))),
    ),
  );
  // Gates on a feedback loop may read a net from their own or a later column.
  if (
    loop.length &&
    cols.some((items, c) => items.some((it) => it.node?.inputs.some((i) => driverCol(i) >= c)))
  )
    return layoutWithoutLoops(n, stagger);
  for (const [net, to] of reach)
    for (let c = driverCol(net) + 1; c < to; c++) cols[c].push({ net, h: 4, y: 0 });

  // Place column by column, each item near the average height of what feeds it.
  const rowOf = (c: number, net: NetId) =>
    cols[c].find((it) => it.net === net || it.node?.out === net)?.y ?? 0;
  const shiftOf = (c: number) => (c % 2 ? stagger : 0);
  cols.forEach((items, c) => {
    const desired = new Map<Item, number>();
    items.forEach((it, i) => {
      if (c === 0) desired.set(it, i * 40);
      else {
        const from = it.net ? [it.net] : it.node!.inputs;
        const ys = from.map((net) => rowOf(c - 1, net));
        desired.set(it, ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length));
      }
    });
    place(items, desired, shiftOf(c));
  });

  const top = Math.min(...cols.flat().map((it) => it.y - it.h / 2));
  const dy = Math.ceil((14 - top) / GRID) * GRID;
  const nodes: LayoutNode[] = [];
  const wires = new Map<NetId, LayoutWire>();
  const wire = (net: NetId) => {
    if (!wires.has(net)) wires.set(net, { net, segments: [], dots: [] });
    return wires.get(net)!;
  };

  let x = 8;
  let prevRight = 0;
  for (let c = 0; c < cols.length; c++) {
    const items = cols[c];
    const width = Math.max(TERMINAL_W, ...items.map((it) => it.node?.w ?? 0));
    const sinks = new Map<NetId, number[]>();
    const addSink = (net: NetId, y: number) => sinks.set(net, [...(sinks.get(net) ?? []), y]);
    const pinsOf = new Map<Item, { net: NetId; y: number }[]>();
    for (const it of items) {
      if (it.net) {
        addSink(it.net, it.y);
        continue;
      }
      const nets = [...it.node!.inputs];
      // Gate inputs commute, so order them by height to avoid needless crossings.
      if (it.node!.kind === 'gate' && c > 0) nets.sort((a, b) => rowOf(c - 1, a) - rowOf(c - 1, b));
      const step = it.node!.kind === 'ff' ? 2 * PIN : PIN;
      const pins = nets.map((net, i) => ({ net, y: it.y + (i - (nets.length - 1) / 2) * step }));
      pinsOf.set(it, pins);
      pins.forEach((p) => addSink(p.net, p.y));
    }

    if (c > 0) {
      const channel = [...sinks].map(([net, ys]) => ({ net, from: rowOf(c - 1, net), ys }));
      const tracks = assignTracks(channel);
      if (!tracks) return null;
      const left = prevRight;
      x = left + 2 * GAP + Math.max(0, tracks.length - 1) * TRACK;
      tracks.forEach(({ net, from, ys }, i) => {
        const tx = left + GAP + i * TRACK;
        const w = wire(net);
        if (ys.length === 1 && ys[0] === from) {
          w.segments.push([left, from + dy, x, from + dy]);
          return;
        }
        w.segments.push([left, from + dy, tx, from + dy]);
        const all = [from, ...ys];
        const [lo, hi] = [Math.min(...all), Math.max(...all)];
        w.segments.push([tx, lo + dy, tx, hi + dy]);
        for (const y of ys) {
          w.segments.push([tx, y + dy, x, y + dy]);
          if (y > lo && y < hi) w.dots.push([tx, y + dy]);
        }
        if (from > lo && from < hi && !ys.includes(from)) w.dots.push([tx, from + dy]);
      });
    }

    for (const it of items) {
      if (it.net) {
        wire(it.net).segments.push([x, it.y + dy, x + width, it.y + dy]);
        continue;
      }
      const { inputs: _inputs, out, ...node } = it.node!;
      const right = c === 0 ? x + width : x + node.w;
      const cx = c === 0 ? x + width / 2 : x + node.w / 2;
      nodes.push({
        ...node,
        x: cx,
        y: it.y + dy,
        pins: (pinsOf.get(it) ?? []).map((p) => ({ net: p.net, x, y: p.y + dy })),
        out: out === undefined ? undefined : { net: out, x: right, y: it.y + dy },
      });
      // Carry narrow symbols out to the column edge so every channel starts at one x.
      if (out !== undefined && right < x + width)
        wire(out).segments.push([right, it.y + dy, x + width, it.y + dy]);
    }
    prevRight = x + width;
  }
  const bottom = Math.max(...cols.flat().map((it) => it.y + it.h / 2));
  return { width: prevRight + 10, height: bottom + dy + 14, nodes, wires: [...wires.values()] };
}

interface ChannelNet {
  net: NetId;
  from: number;
  ys: number[];
}

/**
 * Orders the vertical tracks of one channel, left to right. If net `a` enters at the same height
 * where net `b` leaves, `a` must turn first. Returns null when those rules form a cycle.
 */
function assignTracks(nets: ChannelNet[]): ChannelNet[] | null {
  const left = [...nets].sort((a, b) => {
    const down = (n: ChannelNet) => n.ys.reduce((s, y) => s + y, 0) / n.ys.length >= n.from;
    if (down(a) !== down(b)) return down(a) ? 1 : -1;
    return down(a) ? b.from - a.from : a.from - b.from;
  });
  const out: ChannelNet[] = [];
  while (left.length) {
    const i = left.findIndex((b) => !left.some((a) => a !== b && b.ys.includes(a.from)));
    if (i < 0) return null;
    out.push(...left.splice(i, 1));
  }
  return out;
}

/** Feedback loops are cut and shown by name, like flip-flop outputs. */
function layoutWithoutLoops(n: Netlist, stagger: number): SchematicLayout | null {
  const { loop } = topoGates(n);
  const cut = new Set(loop.map((g) => g.output));
  return tryLayout(
    {
      ...n,
      inputs: [...n.inputs, ...[...cut].map((c) => `${c} (feedback)`)],
      gates: n.gates.map((g) =>
        loop.includes(g)
          ? { ...g, inputs: g.inputs.map((i) => (cut.has(i) ? `${i} (feedback)` : i)) }
          : g,
      ),
    },
    stagger,
  );
}
