import { useLab, type SeqTab } from '../../state/store';
import { AnalysisPage } from './AnalysisPage';
import { CounterPage } from './CounterPage';
import { FlipFlopPage } from './FlipFlopPage';
import { FsmPage } from './fsm/FsmPage';
import { TimingPage } from './TimingPage';

const TABS: [SeqTab, string][] = [
  ['flipflops', 'Flip-flops'],
  ['counters', 'Counters'],
  ['machines', 'State machines'],
  ['analysis', 'Circuit to diagram'],
  ['timing', 'Clock timing'],
];

export function SequentialPage() {
  const tab = useLab((s) => s.doc.seqTab);
  const setSeqTab = useLab((s) => s.setSeqTab);
  return (
    <div className="stack">
      <nav className="subnav" aria-label="Sequential topics">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            aria-current={id === tab ? 'page' : undefined}
            onClick={() => setSeqTab(id)}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === 'flipflops' && <FlipFlopPage />}
      {tab === 'counters' && <CounterPage />}
      {tab === 'machines' && <FsmPage />}
      {tab === 'analysis' && <AnalysisPage />}
      {tab === 'timing' && <TimingPage />}
    </div>
  );
}
