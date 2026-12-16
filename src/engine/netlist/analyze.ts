import { evalGate, isConst, type Gate, type Logic, type NetId, type Netlist } from './types';

export const driverMap = (n: Netlist) => new Map(n.gates.map((g) => [g.output, g]));

/**
 * Gates in dependency order, inputs first. Flip-flop outputs count as sources.
 * Gates on a combinational loop are returned separately in `loop`.
 */
export function topoGates(n: Netlist): { order: Gate[]; loop: Gate[] } {
  const drivers = driverMap(n);
  const state = new Map<Gate, 'open' | 'done' | 'loop'>();
  const order: Gate[] = [];
  const visit = (g: Gate): boolean => {
    const s = state.get(g);
    if (s) return s === 'done';
    state.set(g, 'open');
    const ok = g.inputs.map((i) => drivers.get(i)).every((d) => !d || visit(d));
    state.set(g, ok ? 'done' : 'loop');
    if (ok) order.push(g);
    return ok;
  };
  n.gates.forEach(visit);
  return { order, loop: n.gates.filter((g) => state.get(g) !== 'done') };
}

/** Zero-delay evaluation. Nets on a feedback loop settle by iteration or stay 'X'. */
export function settle(n: Netlist, known: Record<NetId, Logic>): Record<NetId, Logic> {
  const v: Record<NetId, Logic> = { ...known, '0': 0, '1': 1 };
  const read = (net: NetId) => v[net] ?? 'X';
  const { order, loop } = topoGates(n);
  for (const g of order) v[g.output] = evalGate(g.type, g.inputs.map(read));
  // Three-valued logic only ever moves from X to a known value, so this terminates.
  for (let changed = loop.length > 0; changed;) {
    changed = false;
    for (const g of loop) {
      const next = evalGate(g.type, g.inputs.map(read));
      if (next !== read(g.output)) {
        v[g.output] = next;
        changed = true;
      }
    }
  }
  return v;
}

export interface Path {
  nets: NetId[];
  gates: string[];
  delay: number;
  /** True when the path inverts an odd number of times. XOR gates count as non-inverting. */
  inverting: boolean;
}

const INVERTING = new Set(['NOT', 'NAND', 'NOR', 'XNOR']);

/** Every gate path between two nets, slowest first. Stops after `limit` paths. */
export function pathsBetween(n: Netlist, from: NetId, to: NetId, limit = 64): Path[] {
  const loads = new Map<NetId, Gate[]>();
  for (const g of n.gates)
    for (const i of new Set(g.inputs)) loads.set(i, [...(loads.get(i) ?? []), g]);
  const out: Path[] = [];
  const walk = (p: Path) => {
    if (out.length >= limit) return;
    const at = p.nets.at(-1)!;
    if (at === to && p.gates.length) {
      out.push(p);
      return;
    }
    for (const g of loads.get(at) ?? []) {
      if (p.nets.includes(g.output)) continue;
      walk({
        nets: [...p.nets, g.output],
        gates: [...p.gates, g.id],
        delay: p.delay + g.delay,
        inverting: p.inverting !== INVERTING.has(g.type),
      });
    }
  };
  walk({ nets: [from], gates: [], delay: 0, inverting: false });
  return out.sort((a, b) => b.delay - a.delay);
}

/** Problems that would make a circuit impossible to simulate meaningfully. */
export function checkNetlist(n: Netlist): string[] {
  const out: string[] = [];
  const driven = new Set<NetId>(n.inputs);
  const drive = (net: NetId | undefined, what: string) => {
    if (!net) return;
    if (driven.has(net)) out.push(`Net ${net} has two drivers (second: ${what}).`);
    driven.add(net);
  };
  n.gates.forEach((g) => drive(g.output, `${g.type} gate`));
  n.ffs.forEach((f) => {
    drive(f.q, `flip-flop ${f.id}`);
    drive(f.qn, `flip-flop ${f.id}`);
  });
  const need = (net: NetId | undefined, what: string) => {
    if (net !== undefined && !isConst(net) && !driven.has(net))
      out.push(`${what} is not connected.`);
  };
  n.gates.forEach((g) =>
    g.inputs.forEach((i, k) => need(i, `Input ${k + 1} of ${g.type} ${g.id}`)),
  );
  n.ffs.forEach((f) => f.inputs.forEach((i, k) => need(i, `Input ${k + 1} of flip-flop ${f.id}`)));
  n.outputs.forEach((o) => need(o, `Output ${o}`));
  return out;
}

export const withDelays = (n: Netlist, delays: Record<string, number>): Netlist => ({
  ...n,
  gates: n.gates.map((g) => (g.id in delays ? { ...g, delay: delays[g.id] } : g)),
  ffs: n.ffs.map((f) => (f.id in delays ? { ...f, tcq: delays[f.id] } : f)),
});
