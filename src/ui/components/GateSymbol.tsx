import type { GateType } from '../../engine/netlist/types';

const W = 27;

/** Standard distinctive-shape gate symbol, centered on the origin and 54 units wide. */
export function GateSymbol({ type, h, pins }: { type: GateType; h: number; pins: number[] }) {
  const H = h / 2;
  const bubble = type === 'NOT' || type === 'NAND' || type === 'NOR' || type === 'XNOR';
  const R = bubble ? W - 8 : W;
  const base = type.replace('NAND', 'AND').replace('XNOR', 'XOR').replace(/^NOR/, 'OR');
  const isXor = base === 'XOR';
  const L = isXor ? -W + 6 : -W;
  let body: string;
  let inset: (y: number) => number = () => 0;
  if (type === 'NOT' || type === 'BUF') {
    body = `M${-W + 8},-15 L${R},0 L${-W + 8},15 Z`;
    inset = () => 8;
  } else if (base === 'AND') {
    body = `M${-W},${-H} H0 C${R * 1.33},${-H} ${R * 1.33},${H} 0,${H} H${-W} Z`;
  } else {
    body = `M${L},${-H} Q${R * 0.45},${-H} ${R},0 Q${R * 0.45},${H} ${L},${H} Q${L + 13},0 ${L},${-H} Z`;
    inset = (y) => (isXor ? 0 : 6.5 * (1 - (y / H) ** 2));
  }
  return (
    <>
      {pins.map((y, i) => (
        <path key={i} className="stub" d={`M${-W},${y} H${-W + inset(y)}`} />
      ))}
      <path className="gate-body" d={body} />
      {isXor && <path className="gate-arc" d={`M${-W},${-H} Q${-W + 13},0 ${-W},${H}`} />}
      {bubble && <circle className="gate-body" cx={W - 4} cy={0} r={4} />}
    </>
  );
}
