import type { BoolFunc } from '../../engine/boolean/types';

interface Props {
  func: BoolFunc;
  out?: string;
  onCell?: (m: number) => void;
  marked?: number[];
}

export function TruthTable({ func, out = 'F', onCell, marked = [] }: Props) {
  const n = func.vars.length;
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Truth table">
      <table className="truth">
        <thead>
          <tr>
            <th scope="col">#</th>
            {func.vars.map((v) => (
              <th scope="col" key={v}>
                {v}
              </th>
            ))}
            <th scope="col">{out}</th>
          </tr>
        </thead>
        <tbody>
          {func.cells.map((v, m) => (
            <tr key={m} className={marked.includes(m) ? 'marked' : ''}>
              <td className="muted">{m}</td>
              {func.vars.map((name, i) => (
                <td key={name}>{(m >> (n - 1 - i)) & 1}</td>
              ))}
              <td>
                <button
                  className={`bit c${v}`}
                  onClick={() => onCell?.(m)}
                  aria-label={`Row ${m}: ${v === 'X' ? "don't-care" : v}. Change value`}
                >
                  {v}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
