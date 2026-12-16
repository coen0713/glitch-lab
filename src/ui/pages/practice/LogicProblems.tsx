import { useMemo, useState } from 'react';
import { formatCover } from '../../../engine/boolean/cube';
import { funcFromCover, termListText } from '../../../engine/boolean/func';
import { minimize } from '../../../engine/boolean/minimize';
import { minimizationSteps } from '../../../engine/boolean/steps';
import {
  checkExpression,
  checkHazard,
  checkWaveform,
  hazardProblem,
  hazardTerms,
  minimizeProblem,
  waveformAnswer,
  waveformProblem,
} from '../../../engine/problems/problems';
import { valueAt } from '../../../engine/sim/simulate';
import type { Bits } from '../../../state/store';
import { CycleGrid } from '../../components/CycleGrid';
import { Choice } from '../../components/Field';
import { KMap } from '../../components/KMap';
import { Schematic } from '../../components/Schematic';
import { Waveform, type WaveRow } from '../../components/Waveform';
import { TextAnswer, Work } from './Work';

export function MinimizeView({ seed }: { seed: number }) {
  const p = useMemo(() => minimizeProblem(seed), [seed]);
  const [text, setText] = useState('');
  const min = useMemo(() => minimize(p.func, p.form), [p]);
  const sop = p.form === 'SOP';
  return (
    <Work
      title={`Find a minimal ${sop ? 'sum of products' : 'product of sums'}`}
      task={
        <div className="split">
          <div className="stack tight">
            <p className="big-formula">
              F({p.func.vars.join(',')}) = {termListText(p.func, sop ? 'minterm' : 'maxterm')}
            </p>
            <p className="hint">
              Any equivalent answer counts. Fewest terms first, then fewest literals.
            </p>
          </div>
          <KMap func={p.func} />
        </div>
      }
      check={() => checkExpression(text, p.func, p.form)}
      solution={
        <div className="split">
          <ol className="walk">
            {minimizationSteps(min).map((s, i) => (
              <li key={i}>
                <b>{s.title}.</b> {s.text}
              </li>
            ))}
          </ol>
          <KMap func={p.func} groups={min.cover.cubes.map((cube, color) => ({ cube, color }))} />
        </div>
      }
    >
      <TextAnswer
        label="F ="
        value={text}
        onChange={setText}
        hint={sop ? "AB' + C" : "(A + B')C"}
      />
    </Work>
  );
}

export function HazardView({ seed }: { seed: number }) {
  const p = useMemo(() => hazardProblem(seed), [seed]);
  const [variable, setVariable] = useState('');
  const [text, setText] = useState('');
  const func = useMemo(() => funcFromCover(p.cover, p.vars), [p]);
  const h = p.hazards[0];
  return (
    <Work
      title="Find the static-1 hazard and fix it"
      task={
        <>
          <p className="big-formula">F = {formatCover(p.cover, p.vars)}</p>
          <p className="hint">
            Each product term is one AND gate, and every gate has the same delay.
          </p>
        </>
      }
      check={() => checkHazard(p, variable, text)}
      solution={
        <div className="split">
          <div className="stack tight">
            {p.hazards.map((x) => (
              <p key={x.text}>{x.text}</p>
            ))}
            <p>
              Cells {h.low} and {h.high} are neighbors that both hold 1, but no single group
              contains both. When {h.variable} changes, one AND gate turns off before the other
              turns on.
            </p>
            <p>
              Add the consensus term <code>{hazardTerms(p).join(' + ')}</code>. It covers both cells
              and does not depend on {h.variable}.
            </p>
          </div>
          <KMap
            func={func}
            marked={[h.low, h.high]}
            groups={[...p.cover.cubes, ...p.fix].map((cube, color) => ({
              cube,
              color,
              strong: color >= p.cover.cubes.length,
            }))}
          />
        </div>
      }
    >
      <div className="row">
        <span>The output can glitch when this input changes:</span>
        <Choice
          label="Changing input"
          value={variable}
          options={p.vars.map((v) => [v, v] as const)}
          onChange={setVariable}
        />
      </div>
      <TextAnswer label="Extra term that fixes it:" value={text} onChange={setText} hint="AB" />
    </Work>
  );
}

/** Turns one value per time unit into the list of changes a waveform draws. */
const toChanges = (bits: Bits) =>
  bits.flatMap((v, t) => (t === 0 || v !== bits[t - 1] ? [{ t, v }] : []));

export function WaveformView({ seed }: { seed: number }) {
  const p = useMemo(() => waveformProblem(seed), [seed]);
  const [answer, setAnswer] = useState<Record<string, Bits>>(() =>
    Object.fromEntries(p.unknown.map((n) => [n, Array<0>(p.end).fill(0)])),
  );
  const given = p.netlist.inputs.map((name) => ({
    name,
    bits: Array.from({ length: p.end }, (_, t) => valueAt(p.result.waves[name], t) as 0 | 1),
  }));
  const rows = (values: (n: string) => Bits): WaveRow[] => [
    ...p.netlist.inputs.map((i) => ({
      id: i,
      label: i,
      changes: p.result.waves[i],
      kind: 'input' as const,
    })),
    ...p.unknown.map((n) => ({
      id: n,
      label: n,
      changes: toChanges(values(n)),
      kind: n === 'F' ? ('output' as const) : undefined,
    })),
  ];
  return (
    <Work
      title="Complete the timing diagram"
      task={
        <>
          <p className="big-formula">F = {p.text}</p>
          <Schematic netlist={p.netlist} label="Circuit to analyze" showDelays maxScale={1} />
          <p className="hint">
            Every gate has a delay of 1 unit, and the circuit is settled at t = 0. Each column is
            one time unit, starting at the number shown.
          </p>
        </>
      }
      check={() => checkWaveform(p, answer)}
      solution={
        <>
          <p>
            Work from left to right. Apply each gate&apos;s logic function to its inputs, then shift
            the result 1 unit later.
          </p>
          <Waveform
            label="Correct timing diagram"
            end={p.end}
            rows={rows((n) => waveformAnswer(p, n))}
          />
        </>
      }
    >
      <CycleGrid
        unit="Time"
        cycles={p.end}
        given={given}
        rows={p.unknown.map((name) => ({ name, bits: answer[name] }))}
        onChange={(name, bits) => setAnswer({ ...answer, [name]: bits })}
      />
      <Waveform label="Your timing diagram" end={p.end} rows={rows((n) => answer[n])} />
    </Work>
  );
}
