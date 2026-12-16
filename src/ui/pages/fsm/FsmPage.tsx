import { useMemo, useState } from 'react';
import { encodeStates, encodingProblem } from '../../../engine/fsm/encode';
import { minimizeFsm } from '../../../engine/fsm/minimizeStates';
import { validate } from '../../../engine/fsm/model';
import { synthesizeFsm } from '../../../engine/fsm/synth';
import { useLab } from '../../../state/store';
import { DiagramTab } from './DiagramTab';
import { AssignTab, CircuitTab, EquationsTab, ExcitationTab, SimulateTab } from './SynthTabs';
import { MinimizeTab, StateTableTab } from './TableTabs';

const STEPS = [
  'Diagram',
  'State table',
  'Minimize states',
  'Assign codes',
  'Excitation',
  'K-maps',
  'Circuit',
  'Simulate',
] as const;

export function FsmPage() {
  const doc = useLab((s) => s.doc.fsm);
  const [step, setStep] = useState<(typeof STEPS)[number]>('Diagram');
  const drawn = doc.machine;
  const errors = useMemo(() => validate(drawn).filter((i) => i.level === 'error'), [drawn]);
  const machine = useMemo(
    () => (doc.useReduced && !errors.length ? minimizeFsm(drawn) : drawn),
    [doc.useReduced, errors, drawn],
  );
  const encoding = useMemo(
    () => encodeStates(machine, doc.encoding, doc.custom),
    [machine, doc.encoding, doc.custom],
  );
  const codeProblem = encodingProblem(machine, encoding);
  // Generated codes are always valid. One-hot codes may be longer than a custom code can be.
  const usable = !errors.length && (doc.encoding !== 'custom' || !codeProblem);
  const synth = useMemo(
    () => (usable ? synthesizeFsm(machine, doc.ff, doc.encoding, doc.custom) : null),
    [usable, machine, doc.ff, doc.encoding, doc.custom],
  );

  const needsMachine = STEPS.indexOf(step) >= 2;
  const needsCodes = STEPS.indexOf(step) >= 4;
  return (
    <div className="stack">
      <nav className="subnav steps-nav" aria-label="Design steps">
        {STEPS.map((s, i) => (
          <button key={s} aria-current={s === step ? 'step' : undefined} onClick={() => setStep(s)}>
            {i + 1}. {s}
          </button>
        ))}
      </nav>
      {needsMachine && errors.length ? (
        <p className="note-box">
          Finish the diagram first: {errors[0].text}
          {errors.length > 1 && ` (and ${errors.length - 1} more)`}
        </p>
      ) : needsCodes && !synth ? (
        <p className="note-box">Fix the state codes first: {codeProblem}</p>
      ) : (
        <>
          {step === 'Diagram' && <DiagramTab machine={drawn} />}
          {step === 'State table' && <StateTableTab machine={drawn} />}
          {step === 'Minimize states' && <MinimizeTab machine={drawn} />}
          {step === 'Assign codes' && <AssignTab machine={machine} encoding={encoding} />}
          {synth && step === 'Excitation' && <ExcitationTab machine={machine} synth={synth} />}
          {synth && step === 'K-maps' && <EquationsTab machine={machine} synth={synth} />}
          {synth && step === 'Circuit' && <CircuitTab machine={machine} synth={synth} />}
          {synth && step === 'Simulate' && <SimulateTab machine={machine} synth={synth} />}
        </>
      )}
    </div>
  );
}
