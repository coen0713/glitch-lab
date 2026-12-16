import { useState, type ReactNode } from 'react';
import type { ProblemKind } from '../../engine/problems/problems';
import { practiceLink } from '../../state/share';
import { useLab } from '../../state/store';
import { copyLink } from '../copyLink';
import { HazardView, MinimizeView, WaveformView } from './practice/LogicProblems';
import { ExcitationView, StatesView, TimingView } from './practice/SequentialProblems';

const KINDS: Record<ProblemKind, { name: string; View: (p: { seed: number }) => ReactNode }> = {
  minimize: { name: 'Minimize a function', View: MinimizeView },
  hazard: { name: 'Find the hazard', View: HazardView },
  waveform: { name: 'Timing diagram', View: WaveformView },
  states: { name: 'Minimize states', View: StatesView },
  excitation: { name: 'Excitation equation', View: ExcitationView },
  timing: { name: 'Clock timing', View: TimingView },
};

export function PracticePage() {
  const { kind, seed } = useLab((s) => s.doc.practice);
  const update = useLab((s) => s.update);
  const [note, setNote] = useState('');
  const go = (patch: { kind?: ProblemKind; seed?: number }) => {
    setNote('');
    update('practice', patch);
  };
  const share = async () => {
    const ok = await copyLink(practiceLink(kind, seed));
    setNote(ok ? 'Link copied.' : 'Copying was blocked. The link is now in the address bar.');
  };
  const { View } = KINDS[kind];
  return (
    <div className="stack">
      <nav className="subnav" aria-label="Problem type">
        {(Object.keys(KINDS) as ProblemKind[]).map((id) => (
          <button
            key={id}
            aria-current={id === kind ? 'page' : undefined}
            onClick={() => go({ kind: id })}
          >
            {KINDS[id].name}
          </button>
        ))}
      </nav>
      <div className="row">
        <button onClick={() => go({ seed: Math.floor(Math.random() * 1e6) })}>New problem</button>
        <button onClick={() => void share()}>Copy link to this problem</button>
        <span className="muted" role="status">
          {note || `Problem ${seed}`}
        </span>
      </div>
      <View key={`${kind}.${seed}`} seed={seed} />
    </div>
  );
}
