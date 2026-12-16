import { useState, type ReactNode } from 'react';
import type { Verdict } from '../../../engine/problems/problems';
import { Panel } from '../../components/Panel';

interface WorkProps {
  title: string;
  task: ReactNode;
  /** The answer inputs. */
  children: ReactNode;
  check: () => Verdict;
  solution: ReactNode;
}

const MARK = { right: '✓ ', close: '◐ ', wrong: '✗ ' };
const TONE = { right: 'good', close: 'almost', wrong: 'bad' };

/** Common frame: the task, the answer, instant checking and a solution on request. */
export function Work(p: WorkProps) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [shown, setShown] = useState(false);
  return (
    <>
      <Panel title={p.title}>
        {p.task}
        <form
          className="answer"
          onChange={() => setVerdict(null)}
          onClick={(e) => {
            // Toggles are buttons, so they do not fire a change event.
            if ((e.target as Element).closest('.bit, .choice')) setVerdict(null);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            setVerdict(p.check());
          }}
        >
          {p.children}
          <div className="row">
            <button type="submit" className="primary">
              Check answer
            </button>
            <button type="button" onClick={() => setShown(!shown)}>
              {shown ? 'Hide solution' : 'Show solution'}
            </button>
          </div>
        </form>
        <p className={verdict ? TONE[verdict.result] : ''} role="status" data-testid="verdict">
          {verdict && MARK[verdict.result] + verdict.text}
        </p>
      </Panel>
      {shown && <Panel title="Solution">{p.solution}</Panel>}
    </>
  );
}

interface AnswerProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}

export function TextAnswer(p: AnswerProps) {
  return (
    <label className="text-answer">
      {p.label}{' '}
      <input
        value={p.value}
        spellCheck={false}
        autoComplete="off"
        placeholder={p.hint}
        onChange={(e) => p.onChange(e.target.value)}
      />
    </label>
  );
}
