import { settle } from '../netlist/analyze';
import {
  evalGate,
  nextQ,
  type FlipFlop,
  type Gate,
  type Logic,
  type NetId,
  type Netlist,
} from '../netlist/types';

export interface Change {
  t: number;
  v: Logic;
}
/** One entry per net. The first change is always the settled value at t = 0. */
export type Waves = Record<NetId, Change[]>;

export interface Stimulus {
  /** Input values before anything changes. The circuit is fully settled at t = 0. */
  initial: Record<NetId, 0 | 1>;
  changes: { t: number; net: NetId; v: 0 | 1 }[];
}

export interface SimOptions {
  model: 'transport' | 'inertial';
  /** Extra delay on every wire into a gate. It shifts signals but never filters pulses. */
  wireDelay: number;
  /** Stop here even if signals are still changing. */
  until?: number;
}

export interface SimResult {
  waves: Waves;
  /** Time of the last recorded change. */
  lastChange: number;
  /** Set when the circuit kept switching and the run was cut short. */
  oscillates: boolean;
}

export const DEFAULT_SIM: SimOptions = { model: 'transport', wireDelay: 0 };
const MAX_EVENTS = 100_000;

interface Event {
  t: number;
  seq: number;
  net: NetId;
  v: Logic;
  cancelled?: boolean;
}

/** Binary min-heap ordered by time, then by scheduling order, so runs are repeatable. */
class EventQueue {
  private heap: Event[] = [];
  get size() {
    return this.heap.length;
  }
  peek = () => this.heap[0];
  private before = (a: Event, b: Event) => a.t < b.t || (a.t === b.t && a.seq < b.seq);
  push(e: Event) {
    const h = this.heap;
    let i = h.push(e) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.before(h[i], h[p])) break;
      [h[i], h[p]] = [h[p], h[i]];
      i = p;
    }
  }
  pop(): Event {
    const h = this.heap;
    const top = h[0];
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        let m = i;
        if (l < h.length && this.before(h[l], h[m])) m = l;
        if (l + 1 < h.length && this.before(h[l + 1], h[m])) m = l + 1;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top;
  }
}

export const valueAt = (changes: Change[] | undefined, t: number): Logic => {
  let v: Logic = 'X';
  for (const c of changes ?? []) {
    if (c.t > t) break;
    v = c.v;
  }
  return v;
};

/**
 * Event-driven simulation.
 *
 * All events at one time are applied together, and only then are the affected gates evaluated,
 * each once. The result therefore never depends on the order of simultaneous events.
 *
 * Transport delay reproduces every input change `delay` units later. Inertial delay also drops
 * any output pulse shorter than the gate's own delay (a pulse of exactly that width survives).
 *
 * Flip-flops sample the values their inputs held just before the clock edge.
 */
export function simulate(n: Netlist, stim: Stimulus, opts: SimOptions = DEFAULT_SIM): SimResult {
  const until = opts.until ?? Infinity;

  // Settle at t = 0. Asynchronous controls can override a flip-flop's initial state.
  const known: Record<NetId, Logic> = {};
  for (const i of n.inputs) known[i] = stim.initial[i] ?? 0;
  const initialQ = (f: FlipFlop, v: Record<NetId, Logic>): Logic => asyncValue(f, v) ?? f.init;
  for (const f of n.ffs) setQ(known, f, f.init);
  let value = settle(n, known);
  for (let pass = 0; pass <= n.ffs.length; pass++) {
    for (const f of n.ffs) setQ(known, f, initialQ(f, value));
    value = settle(n, known);
  }

  const waves: Waves = {};
  for (const [net, v] of Object.entries(value)) waves[net] = [{ t: 0, v }];

  const gateLoads = new Map<NetId, Gate[]>();
  const ffLoads = new Map<NetId, FlipFlop[]>();
  const addLoad = <T>(m: Map<NetId, T[]>, net: NetId | undefined, x: T) => {
    if (net === undefined) return;
    const list = m.get(net);
    if (!list) m.set(net, [x]);
    else if (!list.includes(x)) list.push(x);
  };
  for (const g of n.gates) g.inputs.forEach((i) => addLoad(gateLoads, i, g));
  for (const f of n.ffs) [f.clk, f.presetN, f.clearN].forEach((i) => addLoad(ffLoads, i, f));

  const queue = new EventQueue();
  let seq = 0;
  /** What each driver will output once all its pending events have happened. */
  const planned: Record<NetId, Logic> = { ...value };
  const pending = new Map<NetId, Event>();
  const post = (t: number, net: NetId, v: Logic) => {
    const e: Event = { t, seq: seq++, net, v };
    queue.push(e);
    planned[net] = v;
    return e;
  };

  for (const c of [...stim.changes].sort((a, b) => a.t - b.t)) post(c.t, c.net, c.v);

  const driveGate = (g: Gate, t: number) => {
    const v = evalGate(
      g.type,
      g.inputs.map((i) => value[i] ?? 'X'),
    );
    const at = t + g.delay + opts.wireDelay;
    if (opts.model === 'transport') {
      if (v !== planned[g.output]) post(at, g.output, v);
      return;
    }
    const wait = pending.get(g.output);
    const active = wait && !wait.cancelled && wait.t >= t ? wait : undefined;
    if (active && v === active.v) return;
    // The pulse was shorter than the gate delay, so it never reaches the output.
    if (active && active.t > t) active.cancelled = true;
    planned[g.output] = value[g.output];
    if (v !== value[g.output]) pending.set(g.output, post(at, g.output, v));
  };

  let events = 0;
  let lastChange = 0;
  let oscillates = false;
  /** Values just before the current time, for flip-flop sampling. */
  let before: Record<NetId, Logic> = {};
  let now = -1;
  while (queue.size && !oscillates) {
    const t = queue.peek().t;
    if (t > until) break;
    if (t !== now) {
      now = t;
      before = {};
    }
    const changed = new Map<NetId, Logic>();
    while (queue.size && queue.peek().t === t) {
      const e = queue.pop();
      if (++events > MAX_EVENTS) oscillates = true;
      if (e.cancelled || value[e.net] === e.v) continue;
      if (!changed.has(e.net)) changed.set(e.net, value[e.net]);
      if (!(e.net in before)) before[e.net] = value[e.net];
      value[e.net] = e.v;
      const w = (waves[e.net] ??= []);
      // Zero-width changes inside one instant are not visible, so keep only the final value.
      if (w.at(-1)?.t === t) w.pop();
      if (w.at(-1)?.v !== e.v) w.push({ t, v: e.v });
      lastChange = t;
    }
    const gates = new Set<Gate>();
    const ffs = new Set<FlipFlop>();
    for (const net of changed.keys()) {
      gateLoads.get(net)?.forEach((g) => gates.add(g));
      ffLoads.get(net)?.forEach((f) => ffs.add(f));
    }
    gates.forEach((g) => driveGate(g, t));
    for (const f of ffs) {
      const forced = asyncValue(f, value);
      let q: Logic | undefined = forced;
      if (forced === undefined && changed.has(f.clk)) {
        const [from, to] = f.edge === 'pos' ? [0, 1] : [1, 0];
        const old = changed.get(f.clk);
        if (value[f.clk] === to && old === from) {
          const sample = (net: NetId) => (net in before ? before[net] : (value[net] ?? 'X'));
          q = nextQ(f.type, f.inputs.map(sample), planned[f.q]);
        } else if (value[f.clk] !== from && old !== to) q = 'X';
      }
      if (q === undefined || q === planned[f.q]) continue;
      post(t + f.tcq, f.q, q);
      if (f.qn) post(t + f.tcq, f.qn, q === 'X' ? 'X' : q ? 0 : 1);
    }
  }
  return { waves, lastChange, oscillates };
}

const bothForced = (f: FlipFlop, v: Record<NetId, Logic>) =>
  !!f.presetN && !!f.clearN && v[f.presetN] === 0 && v[f.clearN] === 0;

/** The value forced by preset or clear. Asserting both is forbidden and gives X. */
function asyncValue(f: FlipFlop, v: Record<NetId, Logic>): Logic | undefined {
  if (bothForced(f, v)) return 'X';
  if (f.presetN && v[f.presetN] === 0) return 1;
  if (f.clearN && v[f.clearN] === 0) return 0;
  return undefined;
}

function setQ(v: Record<NetId, Logic>, f: FlipFlop, q: Logic) {
  v[f.q] = q;
  if (f.qn) v[f.qn] = q === 'X' ? 'X' : q ? 0 : 1;
}
