import {
  ffTypeOf,
  type Circuit,
  type CircuitNode,
  type NodeType,
} from '../../engine/netlist/circuit';
import type { NetId, Netlist } from '../../engine/netlist/types';
import { layoutSchematic } from './schematic';

const snap = (v: number) => Math.round(v / 8) * 8;

/** Turns a generated netlist into an editable drawing that keeps the automatic layout. */
export function netlistToCircuit(n: Netlist): Circuit {
  const layout = layoutSchematic(n);
  const nodes: CircuitNode[] = [];
  const source = new Map<NetId, { from: string; fromPin: number }>();
  const id = new Map<string, string>();
  layout.nodes.forEach((node, i) => {
    if (node.kind === 'state') return;
    const type: NodeType =
      node.kind === 'gate'
        ? node.gate!.type
        : node.kind === 'ff'
          ? `FF_${node.ff!.type}`
          : node.kind === 'output'
            ? 'OUT'
            : node.kind === 'input'
              ? 'IN'
              : node.label === '1'
                ? 'CONST1'
                : 'CONST0';
    const key = `n${i}`;
    id.set(node.key, key);
    nodes.push({
      id: key,
      type,
      x: snap(node.x * 1.15),
      y: snap(node.y * 1.15) + 8,
      label: node.label,
      pins: node.pins.length,
      delay: node.gate?.delay ?? node.ff?.tcq ?? 1,
    });
    if (node.ff) {
      source.set(node.ff.q, { from: key, fromPin: 0 });
      if (node.ff.qn) source.set(node.ff.qn, { from: key, fromPin: 1 });
    } else if (node.out) source.set(node.out.net, { from: key, fromPin: 0 });
  });
  const wires = layout.nodes.flatMap((node) =>
    node.pins.flatMap((p, toPin) => {
      const from = source.get(p.net.replace(' (feedback)', ''));
      return from ? [{ ...from, to: id.get(node.key)!, toPin }] : [];
    }),
  );
  return { nodes: nodes.filter((x) => !x.label.endsWith('(feedback)')), wires };
}

export const nodeSize = (n: CircuitNode) => {
  if (ffTypeOf(n.type)) return { w: 64, h: 72 };
  if (n.type === 'IN' || n.type === 'OUT' || n.type.startsWith('CONST')) return { w: 50, h: 26 };
  return { w: 54, h: Math.max(38, n.pins * 16 + 6) };
};
