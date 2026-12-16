import type { NetId } from '../netlist/types';
import { valueAt, type Waves } from '../sim/simulate';

const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** One row per time at which any listed signal changes. */
export function wavesToCsv(waves: Waves, nets: NetId[]): string {
  const times = new Set<number>([0]);
  nets.forEach((n) => waves[n]?.forEach((c) => times.add(c.t)));
  const rows = [...times]
    .sort((a, b) => a - b)
    .map((t) => [t, ...nets.map((n) => valueAt(waves[n], t))].join(','));
  return [['time', ...nets].map(cell).join(','), ...rows].join('\n') + '\n';
}
