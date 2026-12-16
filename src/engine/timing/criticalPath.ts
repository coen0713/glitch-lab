import { topoGates } from '../netlist/analyze';
import { FF_PINS, type NetId, type Netlist } from '../netlist/types';

export interface RegisterPath {
  /** Launching flip-flop output and capturing flip-flop input, for example Q1 and D0. */
  from: NetId;
  to: string;
  nets: NetId[];
  gates: string[];
  /** Gate delay only, without clock-to-Q. */
  logic: number;
}

export interface CircuitTiming {
  /** Longest and shortest flip-flop to flip-flop paths, or null when there is none. */
  longest: RegisterPath | null;
  shortest: RegisterPath | null;
  /** Longest settling time from any source, including inputs and outputs. */
  worstLogic: number;
}

interface Arrival {
  delay: number;
  nets: NetId[];
  gates: string[];
}

/**
 * Static timing analysis: walks gates in dependency order and keeps the latest and earliest
 * arrival from any flip-flop output. Paths that start at primary inputs are not
 * register-to-register paths, so they only count toward `worstLogic`.
 */
export function circuitTiming(n: Netlist, wireDelay = 0): CircuitTiming {
  const late = new Map<NetId, Arrival>();
  const early = new Map<NetId, Arrival>();
  const any = new Map<NetId, number>();
  for (const q of n.ffs.flatMap((f) => (f.qn ? [f.q, f.qn] : [f.q]))) {
    late.set(q, { delay: 0, nets: [q], gates: [] });
    early.set(q, { delay: 0, nets: [q], gates: [] });
  }
  for (const g of topoGates(n).order) {
    const cost = g.delay + wireDelay;
    any.set(g.output, cost + Math.max(0, ...g.inputs.map((i) => any.get(i) ?? 0)));
    const extend = (map: Map<NetId, Arrival>, better: (a: number, b: number) => boolean) => {
      const from = g.inputs.flatMap((i) => map.get(i) ?? []);
      if (!from.length) return;
      const best = from.reduce((a, b) => (better(b.delay, a.delay) ? b : a));
      map.set(g.output, {
        delay: best.delay + cost,
        nets: [...best.nets, g.output],
        gates: [...best.gates, g.id],
      });
    };
    extend(late, (a, b) => a > b);
    extend(early, (a, b) => a < b);
  }
  const ends = n.ffs.flatMap((f) =>
    f.inputs.map((net, i) => ({ net, to: `${FF_PINS[f.type][i]} of ${f.q}` })),
  );
  const pick = (map: Map<NetId, Arrival>, better: (a: number, b: number) => boolean) =>
    ends
      .flatMap(({ net, to }): RegisterPath[] => {
        const a = map.get(net);
        return a ? [{ from: a.nets[0], to, nets: a.nets, gates: a.gates, logic: a.delay }] : [];
      })
      .reduce<RegisterPath | null>((a, b) => (!a || better(b.logic, a.logic) ? b : a), null);
  return {
    longest: pick(late, (a, b) => a > b),
    shortest: pick(early, (a, b) => a < b),
    worstLogic: Math.max(0, ...any.values()),
  };
}

/** A clock period long enough for everything to settle before inputs change and before edges. */
export function safePeriod(n: Netlist): number {
  const tcq = Math.max(0, ...n.ffs.map((f) => f.tcq));
  return 2 * (circuitTiming(n).worstLogic + tcq + 2);
}
