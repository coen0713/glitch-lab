import { FF_PINS, type FFType, type GateType, type NetId, type Netlist } from './types';

/** A hand-drawn circuit: what the editor stores, including positions. */
export type NodeType = 'IN' | 'OUT' | 'CONST0' | 'CONST1' | GateType | `FF_${FFType}`;

export interface CircuitNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  /** Net name for IN and OUT, and state name for flip-flops. */
  label: string;
  /** Number of input pins, for gates. */
  pins: number;
  delay: number;
}

export interface CircuitWire {
  from: string;
  /** Flip-flops have two outputs: 0 is Q and 1 is Q'. Everything else only has 0. */
  fromPin: number;
  to: string;
  toPin: number;
}

export interface Circuit {
  nodes: CircuitNode[];
  wires: CircuitWire[];
}

export const CLOCK = 'CLK';

export const ffTypeOf = (t: NodeType): FFType | null =>
  t.startsWith('FF_') ? (t.slice(3) as FFType) : null;

export function inputPins(n: CircuitNode): number {
  const ff = ffTypeOf(n.type);
  if (ff) return FF_PINS[ff].length;
  if (n.type === 'IN' || n.type === 'CONST0' || n.type === 'CONST1') return 0;
  return n.type === 'OUT' || n.type === 'NOT' || n.type === 'BUF' ? 1 : n.pins;
}

const netName = (n: CircuitNode, pin: number): NetId => {
  if (n.type === 'CONST0') return '0';
  if (n.type === 'CONST1') return '1';
  if (n.type === 'IN') return n.label;
  if (ffTypeOf(n.type)) return pin ? `${n.label}'` : n.label;
  return n.id;
};

/** All flip-flops share one implicit clock net, CLK, as in lecture diagrams. */
export function circuitToNetlist(c: Circuit): Netlist {
  const byId = new Map(c.nodes.map((n) => [n.id, n]));
  const source = (id: string, pin: number): NetId => {
    const w = c.wires.find((x) => x.to === id && x.toPin === pin);
    const from = w && byId.get(w.from);
    return from ? netName(from, w.fromPin) : `open:${id}.${pin}`;
  };
  const pinsOf = (n: CircuitNode) =>
    Array.from({ length: inputPins(n) }, (_, i) => source(n.id, i));
  const net: Netlist = { inputs: [], outputs: [], gates: [], ffs: [] };
  for (const n of c.nodes) {
    const ff = ffTypeOf(n.type);
    if (n.type === 'IN') net.inputs.push(n.label);
    else if (n.type === 'OUT') {
      // A zero-delay buffer gives the output its own name without adding time.
      net.outputs.push(n.label);
      net.gates.push({
        id: n.id,
        type: 'BUF',
        inputs: pinsOf(n),
        output: n.label,
        delay: 0,
      });
    } else if (ff)
      net.ffs.push({
        id: n.id,
        type: ff,
        edge: 'pos',
        clk: CLOCK,
        inputs: pinsOf(n),
        q: n.label,
        qn: `${n.label}'`,
        tcq: n.delay,
        init: 0,
      });
    else if (n.type !== 'CONST0' && n.type !== 'CONST1')
      net.gates.push({
        id: n.id,
        type: n.type as GateType,
        inputs: pinsOf(n),
        output: n.id,
        delay: n.delay,
      });
  }
  if (net.ffs.length) net.inputs.push(CLOCK);
  return net;
}
