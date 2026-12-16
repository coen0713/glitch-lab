import { useId, type Ref } from 'react';
import { groupPieces, kmapLayout } from '../../engine/boolean/kmap';
import type { BoolFunc, Cube } from '../../engine/boolean/types';
import { groupColor, groupDash } from '../palette';
import { ActionG } from './svg';

export interface KMapGroup {
  cube: Cube;
  /** Index into the group palette. */
  color: number;
  faded?: boolean;
  strong?: boolean;
}

interface Props {
  func: BoolFunc;
  groups?: KMapGroup[];
  marked?: number[];
  swapAxes?: boolean;
  onCell?: (m: number) => void;
  name?: string;
  svgRef?: Ref<SVGSVGElement>;
}

const CELL = 46;
const LEFT = 46;
const TOP = 46;
const bin = (code: number, bits: number) => code.toString(2).padStart(bits, '0');

export function KMap({
  func,
  groups = [],
  marked = [],
  swapAxes,
  onCell,
  name = 'F',
  svgRef,
}: Props) {
  const clip = useId();
  const k = kmapLayout(func.vars, swapAxes);
  const rows = k.rowCodes.length;
  const cols = k.colCodes.length;
  const mapW = LEFT + cols * CELL + 16;
  const mapH = TOP + rows * CELL + (k.mapVars.length ? 34 : 10);
  const across = k.mapCodes.length > 1 ? 2 : 1;
  const down = Math.ceil(k.mapCodes.length / across);
  const width = across * mapW;
  const height = down * mapH;

  return (
    <svg
      ref={svgRef}
      className="kmap"
      viewBox={`0 0 ${width} ${height}`}
      style={{ maxWidth: width * (across > 1 ? 1.1 : 1.5) }}
      role="group"
      aria-label={`Karnaugh map of ${name}`}
    >
      {k.mapCodes.map((code, map) => (
        <g
          key={map}
          transform={`translate(${(map % across) * mapW},${Math.floor(map / across) * mapH})`}
        >
          <clipPath id={`${clip}${map}`}>
            <rect x={LEFT - 7} y={TOP - 7} width={cols * CELL + 14} height={rows * CELL + 14} />
          </clipPath>
          <path className="axis" d={`M${LEFT},${TOP} l-30,-30`} />
          <text className="axis-name" x={LEFT - 4} y={TOP - 24}>
            {k.colVars.join('')}
          </text>
          <text className="axis-name end" x={LEFT - 22} y={TOP - 5}>
            {k.rowVars.join('')}
          </text>
          {k.colCodes.map((c, i) => (
            <text key={i} className="code" x={LEFT + (i + 0.5) * CELL} y={TOP - 8}>
              {bin(c, k.colVars.length)}
            </text>
          ))}
          {k.rowVars.length > 0 &&
            k.rowCodes.map((r, i) => (
              <text key={i} className="code end" x={LEFT - 8} y={TOP + (i + 0.5) * CELL + 5}>
                {bin(r, k.rowVars.length)}
              </text>
            ))}
          {k.rowCodes.map((_, r) =>
            k.colCodes.map((_, c) => {
              const m = k.cell(map, r, c);
              const v = func.cells[m];
              return (
                <ActionG
                  key={m}
                  className={`cell c${v} ${marked.includes(m) ? 'marked' : ''}`}
                  transform={`translate(${LEFT + c * CELL},${TOP + r * CELL})`}
                  label={`Cell ${m}, value ${v === 'X' ? "don't-care" : v}`}
                  onAction={onCell && (() => onCell(m))}
                >
                  <rect width={CELL} height={CELL} />
                  <text className="value" x={CELL / 2} y={CELL / 2 + 7}>
                    {v}
                  </text>
                  <text className="index" x={CELL - 8} y={CELL - 7}>
                    {m}
                  </text>
                </ActionG>
              );
            }),
          )}
          <g clipPath={`url(#${clip}${map})`} pointerEvents="none">
            {groups.flatMap((g, gi) => {
              const inset = 3 + (g.color % 4) * 3;
              return groupPieces(g.cube, k, map).map((p, i) => {
                // A wrapped group runs off the edge of the map, where the clip cuts it open.
                const x1 = LEFT + p.col * CELL + (p.open.left ? -CELL : inset);
                const y1 = TOP + p.row * CELL + (p.open.top ? -CELL : inset);
                const x2 = LEFT + (p.col + p.cols) * CELL - (p.open.right ? -CELL : inset);
                const y2 = TOP + (p.row + p.rows) * CELL - (p.open.bottom ? -CELL : inset);
                return (
                  <rect
                    key={`${gi}.${i}`}
                    className={`group ${g.faded ? 'faded' : ''} ${g.strong ? 'strong' : ''}`}
                    x={x1}
                    y={y1}
                    width={x2 - x1}
                    height={y2 - y1}
                    rx={13}
                    stroke={groupColor(g.color)}
                    fill={groupColor(g.color)}
                    strokeDasharray={groupDash(g.color)}
                  />
                );
              });
            })}
          </g>
          {k.mapVars.length > 0 && (
            <text className="map-name" x={LEFT + (cols * CELL) / 2} y={TOP + rows * CELL + 22}>
              {k.mapVars.join('')} = {bin(code, k.mapVars.length)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
