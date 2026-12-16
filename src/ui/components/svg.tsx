import type { KeyboardEvent, ReactNode, SVGProps } from 'react';

interface ActionProps extends Omit<SVGProps<SVGGElement>, 'onClick'> {
  label: string;
  onAction?: () => void;
  pressed?: boolean;
  children: ReactNode;
}

/** An SVG group that behaves like a button for both mouse and keyboard. */
export function ActionG({ label, onAction, pressed, children, ...rest }: ActionProps) {
  if (!onAction) return <g {...rest}>{children}</g>;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onAction();
  };
  return (
    <g
      {...rest}
      className={`action ${rest.className ?? ''}`}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onAction}
      onKeyDown={onKeyDown}
    >
      {children}
    </g>
  );
}
