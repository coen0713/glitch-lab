import { useId, useMemo, useRef, type PointerEvent, type Ref } from 'react';
import type { Fsm, StateId } from '../../engine/fsm/model';
import { labelBox, layoutArcs, RADIUS } from '../layout/stateDiagram';
import { ActionG } from './svg';

export interface ArcKey {
  from: StateId;
  to: StateId;
}

interface Props {
  machine: Fsm;
  current?: StateId | null;
  selected?: StateId | null;
  selectedArc?: ArcKey | null;
  onState?: (id: StateId) => void;
  onArc?: (arc: ArcKey) => void;
  onMove?: (id: StateId, x: number, y: number) => void;
  svgRef?: Ref<SVGSVGElement>;
  label: string;
  maxWidth?: number;
}

const R = RADIUS;

export function StateDiagram(p: Props) {
  const { machine: m } = p;
  const id = useId();
  const drag = useRef<{ id: StateId; dx: number; dy: number } | null>(null);
  const arcs = useMemo(() => layoutArcs(m), [m]);
  const boxes = [
    ...m.states.map((s) => ({ x0: s.x - 58, x1: s.x + 40, y0: s.y - 40, y1: s.y + 40 })),
    ...arcs.map((a) => labelBox(a.label, a.text)),
    ...arcs.flatMap((a) => a.samples.map((q) => ({ x0: q.x, x1: q.x, y0: q.y, y1: q.y }))),
  ];
  const right = Math.max(...boxes.map((b) => b.x1)) + 12;
  const bottom = Math.max(...boxes.map((b) => b.y1)) + 12;
  const editable = !!p.onMove;
  // The editor keeps its origin fixed so the drawing does not shift under the pointer.
  const x0 = editable ? 0 : Math.min(...boxes.map((b) => b.x0)) - 12;
  const y0 = editable ? 0 : Math.min(...boxes.map((b) => b.y0)) - 12;
  const w = editable ? Math.max(700, right) : right - x0;
  const h = editable ? Math.max(410, bottom) : bottom - y0;
  const local = (e: PointerEvent) => {
    const svg = (e.target as Element).closest('svg')!;
    const r = svg.getBoundingClientRect();
    return {
      x: x0 + ((e.clientX - r.left) / r.width) * w,
      y: y0 + ((e.clientY - r.top) / r.height) * h,
    };
  };

  return (
    <svg
      ref={p.svgRef}
      className={`fsm ${editable ? 'canvas' : ''}`}
      viewBox={`${x0} ${y0} ${w} ${h}`}
      style={{ maxWidth: p.maxWidth ?? w * 1.4 }}
      role="group"
      aria-label={p.label}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const q = local(e);
        const clamp = (v: number) => Math.round(Math.max(40, v));
        p.onMove?.(d.id, clamp(q.x - d.dx), clamp(q.y - d.dy));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => (drag.current = null)}
    >
      <defs>
        {['', 'on'].map((k) => (
          <marker
            key={k}
            id={`${id}${k}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path className={`head ${k}`} d="M0,0 L10,5 L0,10 Z" />
          </marker>
        ))}
      </defs>
      {arcs.map((arc) => {
        const on = p.selectedArc?.from === arc.from && p.selectedArc.to === arc.to;
        const name = (id: StateId) => m.states.find((s) => s.id === id)!.name;
        return (
          <ActionG
            key={`${arc.from}>${arc.to}`}
            className={`arc ${on ? 'on' : ''}`}
            label={`Transition ${name(arc.from)} to ${name(arc.to)}: ${arc.text.join('; ') || 'always'}`}
            onAction={p.onArc && (() => p.onArc!({ from: arc.from, to: arc.to }))}
          >
            <path className="hit" d={arc.path} />
            <path className="line" d={arc.path} markerEnd={`url(#${id}${on ? 'on' : ''})`} />
            {arc.text.map((t, i) => (
              <text
                key={i}
                x={arc.label.x}
                y={arc.label.y + 4.5 + (i - (arc.text.length - 1) / 2) * 15}
              >
                {t}
              </text>
            ))}
          </ActionG>
        );
      })}
      {m.states.map((s) => (
        <ActionG
          key={s.id}
          className={`state ${p.current === s.id ? 'current' : ''} ${p.selected === s.id ? 'selected' : ''}`}
          transform={`translate(${s.x},${s.y})`}
          label={`State ${s.name}${s.id === m.reset ? ', reset state' : ''}${p.current === s.id ? ', current' : ''}`}
          onAction={p.onState && (() => p.onState!(s.id))}
          onPointerDown={(e: PointerEvent) => {
            if (!editable) return;
            const q = local(e);
            drag.current = { id: s.id, dx: q.x - s.x, dy: q.y - s.y };
          }}
        >
          {s.id === m.reset && (
            <path
              className="line"
              d={`M${-R - 24},${-R - 4} L${-R * 0.78 - 3},${-R * 0.62 - 2}`}
              markerEnd={`url(#${id})`}
            />
          )}
          <circle r={R} />
          {p.current === s.id && <circle className="ring" r={R + 5} />}
          <text y={5}>
            {m.kind === 'moore' && m.outputs.length ? `${s.name}/${s.out}` : s.name}
          </text>
        </ActionG>
      ))}
    </svg>
  );
}
