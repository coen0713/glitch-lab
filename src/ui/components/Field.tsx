import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ParseError } from '../../engine/boolean/parser';

interface Props {
  label: string;
  /** The value to show whenever the user is not typing. */
  value: string;
  /** Applies the text. Throw to reject it: the message is shown under the field. */
  onCommit: (text: string) => void;
  hint?: ReactNode;
}

/** A text field that applies valid input at once and explains invalid input in place. */
export function Field({ label, value, onCommit, hint }: Props) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<Error | null>(null);
  const typing = useRef(false);

  useEffect(() => {
    if (typing.current) return;
    setDraft(value);
    setError(null);
  }, [value]);

  const change = (text: string) => {
    setDraft(text);
    try {
      onCommit(text);
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  };
  const pos = error instanceof ParseError ? error.pos : null;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={draft}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={!!error}
        aria-describedby={`${id}-note`}
        onFocus={() => (typing.current = true)}
        onBlur={() => {
          typing.current = false;
          if (!error) setDraft(value);
        }}
        onChange={(e) => change(e.target.value)}
      />
      <div
        id={`${id}-note`}
        className={error ? 'error' : 'hint'}
        role={error ? 'alert' : undefined}
      >
        {error ? (
          <>
            {pos !== null && (
              <code className="caret" aria-hidden="true">
                {draft.slice(0, pos)}
                <mark>{draft[pos] ?? '▲'}</mark>
                {draft.slice(pos + 1)}
              </code>
            )}
            {pos !== null && `Position ${pos + 1}: `}
            {error.message}
          </>
        ) : (
          hint
        )}
      </div>
    </div>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  title?: string;
}

/** A compact row of mutually exclusive options. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  title,
}: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label} title={title}>
      {options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}
