import { useRef, type ReactNode, type RefObject } from 'react';
import { download, downloadPng, standaloneSvg } from '../../utils/exportImage';

interface PanelProps {
  title: string;
  /** Controls shown on the right of the title. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, actions, children, className = '' }: PanelProps) {
  return (
    <section className={`panel ${className}`} aria-label={title}>
      <header>
        <h2>{title}</h2>
        <div className="actions">{actions}</div>
      </header>
      {children}
    </section>
  );
}

export interface ExtraExport {
  label: string;
  file: string;
  content: () => string;
}

/** Download menu for one diagram. */
export function ExportMenu(p: {
  name: string;
  svg?: RefObject<SVGSVGElement | null>;
  extra?: ExtraExport[];
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const run = (f: () => unknown) => () => {
    void f();
    if (ref.current) ref.current.open = false;
  };
  const svg = p.svg;
  return (
    <details className="menu" ref={ref}>
      <summary>Export</summary>
      <div>
        {svg && (
          <>
            <button onClick={run(() => svg.current && downloadPng(`${p.name}.png`, svg.current))}>
              PNG image
            </button>
            <button
              onClick={run(
                () =>
                  svg.current &&
                  download(`${p.name}.svg`, standaloneSvg(svg.current), 'image/svg+xml'),
              )}
            >
              SVG image
            </button>
          </>
        )}
        {p.extra?.map((x) => (
          <button key={x.label} onClick={run(() => download(x.file, x.content()))}>
            {x.label}
          </button>
        ))}
      </div>
    </details>
  );
}
