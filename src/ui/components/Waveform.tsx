import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { useLab } from '../../state/store';
import { valueAt, type Change } from '../../engine/sim/simulate';

export interface WaveRow {
  id: string;
  label: string;
  changes: Change[];
  kind?: 'input' | 'node' | 'output' | 'clock';
}
export interface BusRow {
  id: string;
  label: string;
  bus: { t: number; text: string; bad?: boolean }[];
}
export interface WaveMark {
  row: string;
  start: number;
  end: number;
  label: string;
}

interface Props {
  rows: (WaveRow | BusRow)[];
  end: number;
  cursor?: number;
  onCursor?: (t: number) => void;
  marks?: WaveMark[];
  /** Time units per labelled gridline. */
  major?: number;
  label: string;
  svgRef?: Ref<SVGSVGElement>;
}

const ROW = 34;
const HIGH = 6;
const LOW = 26;
const TOP = 24;
const GUTTER = 92;

/** Stacked digital waveforms on one time axis, with a cursor that mouse or arrow keys can move. */
export function Waveform({ rows, end, cursor, onCursor, marks = [], major, label, svgRef }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(700);
  // Text inside an SVG ignores the page's font size, so projector mode scales the whole drawing.
  const scale = useLab((s) => s.projector) ? 1.4 : 1;
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setRoom(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const unit = Math.max(8, Math.min(44, (room / scale - GUTTER - 16) / end));
  const x = (t: number) => GUTTER + t * unit;
  const width = x(end) + 14;
  const height = TOP + rows.length * ROW + 6;
  const step = major ?? (unit >= 22 ? 1 : 5);

  const seek = (e: PointerEvent<SVGSVGElement>) => {
    if (!onCursor || (e.type === 'pointermove' && !(e.buttons & 1))) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.round((((e.clientX - r.left) / r.width) * width - GUTTER) / unit);
    onCursor(Math.max(0, Math.min(end, t)));
  };
  const onKey = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -5, PageDown: 5 }[e.key];
    if (d === undefined || cursor === undefined || !onCursor) return;
    e.preventDefault();
    onCursor(Math.max(0, Math.min(end, cursor + d)));
  };

  return (
    <div className="wave-scroll" ref={box}>
      <svg
        ref={svgRef}
        className="waveform"
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: width * scale, maxWidth: 'none' }}
        role={onCursor ? 'slider' : 'img'}
        aria-label={onCursor ? `${label}, time cursor` : label}
        aria-valuemin={onCursor && 0}
        aria-valuemax={onCursor && end}
        aria-valuenow={onCursor && cursor}
        tabIndex={onCursor ? 0 : undefined}
        onPointerDown={seek}
        onPointerMove={seek}
        onKeyDown={onKey}
      >
        {Array.from({ length: end + 1 }, (_, t) => (
          <g key={t}>
            <path
              className={`tick ${t % step ? '' : 'major'}`}
              d={`M${x(t)},${TOP - 4} V${height}`}
            />
            {t % step === 0 && (
              <text className="time" x={x(t)} y={13}>
                {t}
              </text>
            )}
          </g>
        ))}
        {rows.map((r, i) => (
          <g key={r.id} transform={`translate(0,${TOP + i * ROW})`} data-row={r.id}>
            <text className="name" x={GUTTER - 10} y={21}>
              {r.label}
              {cursor !== undefined && 'changes' in r && (
                <tspan className="now"> {valueAt(r.changes, cursor)}</tspan>
              )}
            </text>
            {'bus' in r ? (
              <Bus row={r} end={end} x={x} />
            ) : (
              <Trace changes={r.changes} kind={r.kind ?? 'node'} end={end} x={x} />
            )}
            {marks
              .filter((m) => m.row === r.id)
              .map((m, k) => (
                <g key={k} className="glitch" data-testid="glitch-mark">
                  <rect
                    x={x(m.start) - 3}
                    y={1}
                    width={(m.end - m.start) * unit + 6}
                    height={ROW - 4}
                    rx={4}
                  />
                  <text x={x(m.end) + 6} y={20}>
                    {m.label}
                  </text>
                </g>
              ))}
          </g>
        ))}
        {cursor !== undefined && (
          <g className="cursor">
            <path d={`M${x(cursor)},${TOP - 8} V${height}`} />
            <path className="handle" d={`M${x(cursor) - 6},${TOP - 10} h12 l-6,8 Z`} />
          </g>
        )}
      </svg>
    </div>
  );
}

interface TraceProps {
  end: number;
  x: (t: number) => number;
}

function Trace({ changes, kind, end, x }: TraceProps & { changes: Change[]; kind: string }) {
  const seen = changes.filter((c) => c.t <= end);
  let d = '';
  const unknown: [number, number][] = [];
  seen.forEach((c, i) => {
    const to = seen[i + 1]?.t ?? end;
    if (c.v === 'X') {
      unknown.push([c.t, to]);
      return;
    }
    const y = c.v ? HIGH : LOW;
    const joined = i > 0 && seen[i - 1].v !== 'X';
    d += `${joined ? 'L' : 'M'}${x(c.t)},${y} L${x(to)},${y} `;
  });
  return (
    <>
      <path className={`trace ${kind}`} d={d} />
      {unknown.map(([a, b]) => (
        <g key={a} className="unknown">
          <rect x={x(a)} y={HIGH} width={x(b) - x(a)} height={LOW - HIGH} />
          <path d={`M${x(a)},${HIGH} L${x(b)},${LOW} M${x(a)},${LOW} L${x(b)},${HIGH}`} />
          <text x={(x(a) + x(b)) / 2} y={21}>
            X
          </text>
        </g>
      ))}
    </>
  );
}

function Bus({ row, end, x }: TraceProps & { row: BusRow }) {
  return row.bus
    .filter((b) => b.t < end)
    .map((b, i, all) => {
      const [a, z] = [x(b.t), x(all[i + 1]?.t ?? end)];
      const k = Math.min(4, (z - a) / 2);
      return (
        <g key={b.t} className={`bus ${b.bad ? 'bad' : ''}`}>
          <path
            d={`M${a},16 l${k},-10 H${z - k} l${k},10 l${-k},10 H${a + k} Z`}
            strokeDasharray={b.bad ? '4 2' : undefined}
          />
          {z - a > 7 * b.text.length + 4 && (
            <text x={(a + z) / 2} y={20.5}>
              {b.text}
            </text>
          )}
          <title>{b.text}</title>
        </g>
      );
    });
}
