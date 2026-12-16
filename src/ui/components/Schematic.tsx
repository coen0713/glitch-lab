import { useMemo, type Ref } from 'react';
import {
  FF_PINS,
  type Gate,
  type Logic,
  type NetId,
  type Netlist,
} from '../../engine/netlist/types';
import { layoutSchematic, type LayoutNode, type LayoutWire } from '../layout/schematic';
import { GateSymbol } from './GateSymbol';
import { ActionG } from './svg';

export interface PathHighlight {
  nets: NetId[];
  gates: string[];
  className: string;
}

interface Props {
  netlist: Netlist;
  values?: Record<NetId, Logic>;
  onToggle?: (net: NetId) => void;
  onGate?: (g: Gate) => void;
  selectedGate?: string;
  highlights?: PathHighlight[];
  showDelays?: boolean;
  label: string;
  svgRef?: Ref<SVGSVGElement>;
  maxScale?: number;
}

/** One path per net, so that overlapping ends do not show through translucent strokes. */
const wirePath = (w: LayoutWire) =>
  w.segments.map((s) => `M${s[0]},${s[1]} L${s[2]},${s[3]}`).join(' ');

const valueClass = (v: Logic | undefined) =>
  v === undefined ? '' : v === 'X' ? 'vx' : v ? 'v1' : 'v0';

export function Schematic(p: Props) {
  const layout = useMemo(() => layoutSchematic(p.netlist), [p.netlist]);
  const { width, height } = layout;
  const val = (net: NetId): Logic | undefined =>
    net === '0' ? 0 : net === '1' ? 1 : p.values?.[net.replace(' (feedback)', '')];
  const marks = (test: (h: PathHighlight) => boolean) =>
    (p.highlights ?? [])
      .filter(test)
      .map((h) => h.className)
      .join(' ');

  return (
    <svg
      ref={p.svgRef}
      className="schematic"
      viewBox={`0 0 ${width} ${height}`}
      style={{ maxWidth: width * (p.maxScale ?? 1.5) }}
      role="group"
      aria-label={p.label}
    >
      {p.highlights?.map((h, i) => (
        <g key={i} className={`halo ${h.className}`}>
          {layout.wires
            .filter((w) => h.nets.includes(w.net))
            .map((w) => (
              <path key={w.net} d={wirePath(w)} />
            ))}
        </g>
      ))}
      {layout.wires.map((w) => (
        <g key={w.net} className={`wire ${valueClass(val(w.net))}`}>
          <path d={wirePath(w)} />
          {w.dots.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={3.4} />
          ))}
        </g>
      ))}
      {layout.nodes.map((n) => (
        <Node
          key={n.key}
          node={n}
          p={p}
          value={val(n.out?.net ?? n.pins[0]?.net ?? '')}
          mark={marks((h) => !!n.gate && h.gates.includes(n.gate.id))}
        />
      ))}
    </svg>
  );
}

interface NodeProps {
  node: LayoutNode;
  p: Props;
  value?: Logic;
  mark: string;
}

function Node({ node: n, p, value, mark }: NodeProps) {
  const at = `translate(${n.x},${n.y})`;
  const digit = value === undefined ? '' : String(value);
  if (n.kind === 'gate') {
    const g = n.gate!;
    // Clear lines are connected by name, like clocks, so the driving gate shows the name.
    const named = p.netlist.ffs.some((f) => f.clearN === g.output);
    return (
      <ActionG
        transform={at}
        className={`gate ${mark} ${p.selectedGate === g.id ? 'selected' : ''}`}
        label={`${g.type} gate, output ${g.output}, delay ${g.delay}`}
        onAction={p.onGate && (() => p.onGate!(g))}
      >
        <title>{`${g.output} (${g.type}, delay ${g.delay})`}</title>
        <GateSymbol type={g.type} h={n.h} pins={n.pins.map((q) => q.y - n.y)} />
        {p.showDelays && (
          <text className="delay" y={n.h / 2 + 11}>
            {g.delay}
          </text>
        )}
        {(digit || named) && (
          <text className="digit" x={n.w / 2 + 7} y={-5}>
            {named && g.output}
            {named && digit && '='}
            {digit}
          </text>
        )}
      </ActionG>
    );
  }
  if (n.kind === 'ff') {
    const f = n.ff!;
    return (
      <g transform={at} className="ff">
        <rect className="gate-body" x={-n.w / 2} y={-n.h / 2} width={n.w} height={n.h} rx={2} />
        {n.pins.map((q, i) => (
          <text key={i} x={-n.w / 2 + 6} y={q.y - n.y + 4}>
            {FF_PINS[f.type][i]}
          </text>
        ))}
        <path
          className="gate-arc"
          d={`M${-n.w / 2},${n.h / 2 - 12} l8,5 l-8,5`}
          transform="translate(0,-3)"
        />
        {f.edge === 'neg' && (
          <circle className="gate-body" cx={-n.w / 2 - 4} cy={n.h / 2 - 10} r={4} />
        )}
        <text className="ff-name" x={n.w / 2 - 6} y={4}>
          {f.q}
        </text>
        <text className="note" x={0} y={n.h / 2 + 10}>
          clk: {f.clk}
          {f.clearN && `, clear: ${f.clearN}`}
        </text>
      </g>
    );
  }
  const source = n.kind !== 'output';
  const v = p.values?.[n.label];
  const toggle = n.kind === 'input' && p.onToggle && v !== undefined;
  return (
    <ActionG
      transform={at}
      className={`terminal ${n.kind} ${valueClass(source ? value : v)}`}
      label={`Input ${n.label}, now ${v}`}
      pressed={v === 1}
      onAction={toggle ? () => p.onToggle!(n.label) : undefined}
    >
      <rect x={-n.w / 2} y={-12} width={n.w} height={24} rx={source ? 12 : 3} />
      <text y={4.5}>{v === undefined || /^[01]$/.test(n.label) ? n.label : `${n.label}=${v}`}</text>
    </ActionG>
  );
}
