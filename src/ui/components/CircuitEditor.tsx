import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  ffTypeOf,
  inputPins,
  type Circuit,
  type CircuitNode,
  type NodeType,
} from '../../engine/netlist/circuit';
import { FF_PINS, type GateType, type Logic } from '../../engine/netlist/types';
import { nodeSize } from '../layout/toCircuit';
import { pathOf, routeWires } from '../layout/routeWires';
import { GateSymbol } from './GateSymbol';
import { ActionG } from './svg';

interface Props {
  circuit: Circuit;
  onChange: (c: Circuit) => void;
  palette: NodeType[];
  /** Value on each output pin, keyed `nodeId.pin`. */
  pinValue?: (n: CircuitNode, pin: number) => Logic | undefined;
}

const NAMES: Partial<Record<NodeType, string>> = {
  IN: 'Input',
  OUT: 'Output',
  CONST0: '0',
  CONST1: '1',
  FF_D: 'D FF',
  FF_T: 'T FF',
  FF_JK: 'JK FF',
  FF_SR: 'SR FF',
};
const LETTERS = {
  IN: [...'ABCDEGHXYW'],
  OUT: ['F', 'Z', 'Z1', 'Z2', 'Z3'],
  FF: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
};
const snap = (v: number) => Math.round(v / 8) * 8;

const inPin = (n: CircuitNode, i: number) => {
  const count = inputPins(n);
  const step = ffTypeOf(n.type) ? 32 : 16;
  return { x: n.x - nodeSize(n).w / 2 - 11, y: n.y + (i - (count - 1) / 2) * step };
};
const outPin = (n: CircuitNode, pin: number) => ({
  x: n.x + nodeSize(n).w / 2 + 11,
  y: ffTypeOf(n.type) ? n.y + (pin ? 16 : -16) : n.y,
});

/** Drag gates from the palette, then connect an output pin to an input pin. */
export function CircuitEditor({ circuit, onChange, palette, pinValue }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<{ node?: string; wire?: number }>({});
  const [from, setFrom] = useState<{ id: string; pin: number } | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const { nodes, wires } = circuit;
  const node = nodes.find((n) => n.id === selected.node);

  const paths = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const known = wires.filter((w) => byId.has(w.from) && byId.has(w.to));
    const routed = routeWires(
      known.map((w) => ({
        net: `${w.from}.${w.fromPin}`,
        from: outPin(byId.get(w.from)!, w.fromPin),
        to: inPin(byId.get(w.to)!, w.toPin),
      })),
      // Some room above and below each part keeps its label readable.
      nodes.map((n) => ({ x: n.x, y: n.y, w: nodeSize(n).w, h: nodeSize(n).h + 26 })),
    );
    return new Map(known.map((w, i) => [w, pathOf(routed[i])]));
  }, [nodes, wires]);

  const width = Math.max(860, ...nodes.map((n) => n.x + 70));
  const height = Math.max(380, ...nodes.map((n) => n.y + 60));

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * width,
      y: ((e.clientY - r.top) / r.height) * height,
    };
  };

  const add = (type: NodeType, at?: { x: number; y: number }) => {
    const kind = type === 'IN' || type === 'OUT' ? type : ffTypeOf(type) ? 'FF' : null;
    const taken = new Set(nodes.map((n) => n.label));
    const label = kind ? (LETTERS[kind].find((l) => !taken.has(l)) ?? `N${nodes.length}`) : '';
    let n = nodes.length;
    while (nodes.some((x) => x.id === `n${n}`)) n++;
    let pos = at ?? { x: type === 'IN' ? 50 : type === 'OUT' ? width - 60 : width / 2, y: 40 };
    while (!at && nodes.some((x) => Math.abs(x.x - pos.x) < 60 && Math.abs(x.y - pos.y) < 48))
      pos = { x: pos.x, y: pos.y + 56 };
    const created: CircuitNode = {
      id: `n${n}`,
      type,
      x: snap(pos.x),
      y: snap(pos.y),
      label,
      pins: 2,
      delay: 1,
    };
    onChange({ nodes: [...nodes, created], wires });
    setSelected({ node: created.id });
  };
  const addRef = useRef(add);
  useEffect(() => {
    addRef.current = add;
  });

  /** Dropping a palette button on the canvas adds the part there. A plain click also works. */
  const startPalette = (type: NodeType) => {
    const drop = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointerup', drop);
      const r = svg.current?.getBoundingClientRect();
      if (
        r &&
        e.clientX > r.left &&
        e.clientX < r.right &&
        e.clientY > r.top &&
        e.clientY < r.bottom
      )
        addRef.current(type, toLocal(e));
    };
    window.addEventListener('pointerup', drop);
  };

  const patch = (p: Partial<CircuitNode>) =>
    node &&
    onChange({
      nodes: nodes.map((n) => (n.id === node.id ? { ...n, ...p } : n)),
      wires: p.pins ? wires.filter((w) => w.to !== node.id || w.toPin < p.pins!) : wires,
    });
  const rename = (text: string) => {
    const label = text.replace(/[^A-Za-z0-9_]/g, '').slice(0, 6);
    if (label && !nodes.some((n) => n !== node && n.label === label)) patch({ label });
  };
  const remove = () => {
    if (selected.wire !== undefined)
      onChange({ nodes, wires: wires.filter((_, i) => i !== selected.wire) });
    else if (node)
      onChange({
        nodes: nodes.filter((n) => n !== node),
        wires: wires.filter((w) => w.from !== node.id && w.to !== node.id),
      });
    setSelected({});
  };
  const connect = (to: string, toPin: number) => {
    if (!from) return;
    const others = wires.filter((w) => w.to !== to || w.toPin !== toPin);
    onChange({ nodes, wires: [...others, { from: from.id, fromPin: from.pin, to, toPin }] });
    setFrom(null);
  };

  const onMove = (e: PointerEvent) => {
    const p = toLocal(e);
    if (from) setMouse(p);
    const d = drag.current;
    if (!d) return;
    const x = snap(Math.max(40, p.x - d.dx));
    const y = snap(Math.max(24, p.y - d.dy));
    if (nodes.some((n) => n.id === d.id && (n.x !== x || n.y !== y)))
      onChange({ nodes: nodes.map((n) => (n.id === d.id ? { ...n, x, y } : n)), wires });
  };
  const onUp = (e: PointerEvent) => {
    drag.current = null;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-in]');
    if (from && target) {
      const [id, pin] = target.getAttribute('data-in')!.split('.');
      connect(id, Number(pin));
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setFrom(null);
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove();
    }
    const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[
      e.key
    ];
    if (step && node) {
      e.preventDefault();
      patch({ x: Math.max(40, node.x + step[0]), y: Math.max(24, node.y + step[1]) });
    }
  };
  const valueClass = (v?: Logic) => (v === undefined ? '' : v === 'X' ? 'vx' : `v${v}`);

  return (
    <div className="editor">
      <div className="row palette" role="group" aria-label="Parts">
        {palette.map((t) => (
          <button key={t} onPointerDown={() => startPalette(t)} onClick={() => add(t)}>
            {NAMES[t] ?? t}
          </button>
        ))}
      </div>
      <svg
        ref={svg}
        className="schematic canvas"
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label="Circuit editor canvas"
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          setSelected({});
          setFrom(null);
        }}
        onKeyDown={onKey}
      >
        {wires.map((w, i) => {
          const a = nodes.find((n) => n.id === w.from);
          const b = nodes.find((n) => n.id === w.to);
          if (!a || !b) return null;
          const d = paths.get(w);
          const on = selected.wire === i;
          return (
            <ActionG
              key={i}
              className={`wire ${valueClass(pinValue?.(a, w.fromPin))} ${on ? 'selected' : ''}`}
              label={`Wire from ${a.label || a.type} to ${b.label || b.type}. Select`}
              onAction={() => setSelected({ wire: i })}
            >
              <path className="hit" d={d} />
              <path d={d} />
            </ActionG>
          );
        })}
        {from &&
          mouse &&
          nodes
            .filter((n) => n.id === from.id)
            .map((n) => (
              <path key="p" className="pending" d={pathOf([outPin(n, from.pin), mouse])} />
            ))}
        {nodes.map((n) => {
          const ff = ffTypeOf(n.type);
          const { w, h } = nodeSize(n);
          const ins = Array.from({ length: inputPins(n) }, (_, i) => i);
          const outs = n.type === 'OUT' ? [] : ff ? [0, 1] : [0];
          const named = NAMES[n.type] && !n.type.startsWith('CONST');
          const title = `${NAMES[n.type] ?? n.type} ${n.label}`.trim();
          return (
            <g key={n.id} className={`part ${selected.node === n.id ? 'selected' : ''}`}>
              <ActionG
                label={`${title}. Select`}
                transform={`translate(${n.x},${n.y})`}
                onAction={() => setSelected({ node: n.id })}
                onPointerDown={(e: PointerEvent) => {
                  const p = toLocal(e);
                  drag.current = { id: n.id, dx: p.x - n.x, dy: p.y - n.y };
                  setSelected({ node: n.id });
                }}
              >
                {named || n.type.startsWith('CONST') ? (
                  <rect
                    className="gate-body"
                    x={-w / 2}
                    y={-h / 2}
                    width={w}
                    height={h}
                    rx={n.type === 'IN' ? 13 : 3}
                  />
                ) : (
                  <GateSymbol
                    type={n.type as GateType}
                    h={h}
                    pins={ins.map((i) => inPin(n, i).y - n.y)}
                  />
                )}
                {ff ? (
                  <>
                    {FF_PINS[ff].map((name, i) => (
                      <text key={name} x={-w / 2 + 9} y={inPin(n, i).y - n.y + 4}>
                        {name}
                      </text>
                    ))}
                    <text x={w / 2 - 10} y={-12}>
                      Q
                    </text>
                    <text x={w / 2 - 11} y={20}>
                      Q&apos;
                    </text>
                    <text className="ff-label" y={-h / 2 - 5}>
                      {n.label}
                    </text>
                  </>
                ) : (
                  n.type !== 'NOT' &&
                  n.type !== 'BUF' && (
                    <text y={4.5}>{n.type.startsWith('CONST') ? NAMES[n.type] : n.label}</text>
                  )
                )}
                {!named && !n.type.startsWith('CONST') && (
                  <text className="delay" y={h / 2 + 11}>
                    {n.delay}
                  </text>
                )}
              </ActionG>
              {ins.map((i) => {
                const p = inPin(n, i);
                return (
                  <ActionG
                    key={`i${i}`}
                    className={`pin in ${from ? 'ready' : ''}`}
                    label={`${title}, input pin ${i + 1}`}
                    data-in={`${n.id}.${i}`}
                    onAction={() => connect(n.id, i)}
                  >
                    <path className="stub" d={`M${p.x},${p.y} h11`} />
                    <circle cx={p.x} cy={p.y} r={5} />
                    <circle className="hit" cx={p.x} cy={p.y} r={10} />
                  </ActionG>
                );
              })}
              {outs.map((i) => {
                const p = outPin(n, i);
                const start = () => {
                  setFrom({ id: n.id, pin: i });
                  setMouse(p);
                };
                return (
                  <ActionG
                    key={`o${i}`}
                    className={`pin out ${from?.id === n.id && from.pin === i ? 'ready' : ''}`}
                    label={`${title}, output pin${ff ? (i ? " Q'" : ' Q') : ''}`}
                    onPointerDown={start}
                    onAction={start}
                  >
                    <path className="stub" d={`M${p.x},${p.y} h-11`} />
                    <circle cx={p.x} cy={p.y} r={5} />
                    <circle className="hit" cx={p.x} cy={p.y} r={10} />
                  </ActionG>
                );
              })}
            </g>
          );
        })}
        {!nodes.length && (
          <text x={width / 2} y={height / 2}>
            Drag a part here, or click one above to add it.
          </text>
        )}
      </svg>
      <div className="row inspector">
        {node ? (
          <>
            <b>{NAMES[node.type] ?? node.type}</b>
            {(node.type === 'IN' || node.type === 'OUT' || ffTypeOf(node.type)) && (
              <label>
                Name{' '}
                <input
                  className="num"
                  key={node.id}
                  defaultValue={node.label}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
            )}
            {!NAMES[node.type] && node.type !== 'NOT' && node.type !== 'BUF' && (
              <label>
                Inputs{' '}
                <input
                  className="num"
                  type="number"
                  min={2}
                  max={8}
                  value={node.pins}
                  onChange={(e) =>
                    patch({ pins: Math.max(2, Math.min(8, Number(e.target.value))) })
                  }
                />
              </label>
            )}
            {(!NAMES[node.type] || ffTypeOf(node.type)) && (
              <label>
                {ffTypeOf(node.type) ? 'Clock-to-Q' : 'Delay'}{' '}
                <input
                  className="num"
                  type="number"
                  min={0}
                  max={50}
                  value={node.delay}
                  onChange={(e) => patch({ delay: clampDelay(e.target.value) })}
                />
              </label>
            )}
            <button className="danger" onClick={remove}>
              Delete part
            </button>
          </>
        ) : selected.wire !== undefined ? (
          <button className="danger" onClick={remove}>
            Delete wire
          </button>
        ) : (
          <span className="hint">
            To wire: drag from an output pin to an input pin, or click one and then the other.
            Select a part to rename, resize or delete it. Arrow keys move it.
          </span>
        )}
      </div>
    </div>
  );
}

export const clampDelay = (text: string) =>
  Math.max(0, Math.min(50, Math.round(Number(text)) || 0));
