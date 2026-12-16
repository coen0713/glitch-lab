import type { Bits } from '../../state/store';

interface Props {
  /** Row name and one bit per clock cycle. */
  rows: { name: string; bits: Bits }[];
  cycles: number;
  onChange: (name: string, bits: Bits) => void;
  onCycles?: (n: number) => void;
  activeCycle?: number;
}

export const MAX_CYCLES = 32;

/** Grid of toggles: one row per input and one column per clock cycle. */
export function CycleGrid({ rows, cycles, onChange, onCycles, activeCycle }: Props) {
  const all = Array.from({ length: cycles }, (_, i) => i);
  return (
    <div className="cycle-grid">
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Input values per cycle">
        <table>
          <thead>
            <tr>
              <th scope="col">Cycle</th>
              {all.map((i) => (
                <th scope="col" key={i} className={i === activeCycle ? 'now' : ''}>
                  {i}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                {all.map((i) => {
                  const v = r.bits[i] ?? 0;
                  return (
                    <td key={i}>
                      <button
                        className={`bit c${v}`}
                        aria-label={`${r.name} in cycle ${i}: ${v}`}
                        onClick={() =>
                          onChange(
                            r.name,
                            all.map((k) => (k === i ? (v ? 0 : 1) : (r.bits[k] ?? 0))),
                          )
                        }
                      >
                        {v}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {onCycles && (
        <div className="row">
          <button disabled={cycles <= 2} onClick={() => onCycles(cycles - 1)}>
            Remove cycle
          </button>
          <button disabled={cycles >= MAX_CYCLES} onClick={() => onCycles(cycles + 1)}>
            Add cycle
          </button>
        </div>
      )}
    </div>
  );
}
