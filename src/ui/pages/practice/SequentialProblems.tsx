import { useMemo, useState } from 'react';
import { formatCover } from '../../../engine/boolean/cube';
import { minimize } from '../../../engine/boolean/minimize';
import { partitionRefinement } from '../../../engine/fsm/minimizeStates';
import { nameOf, type Fsm } from '../../../engine/fsm/model';
import { FF_PINS } from '../../../engine/netlist/types';
import {
  checkExpression,
  checkStates,
  checkTiming,
  excitationProblem,
  STATE_LETTERS,
  statesProblem,
  timingProblem,
} from '../../../engine/problems/problems';
import { analyzeTiming } from '../../../engine/timing/setupHold';
import { KMap } from '../../components/KMap';
import { TextAnswer, Work } from './Work';

function MooreTable({ m, codes }: { m: Fsm; codes?: Record<string, string> }) {
  const name = (id: string) => (codes ? `${nameOf(m, id)} (${codes[id]})` : nameOf(m, id));
  return (
    <table className="plain">
      <thead>
        <tr>
          <th>{codes ? `State (${STATE_LETTERS.join('')})` : 'State'}</th>
          <th>Next, X=0</th>
          <th>Next, X=1</th>
          <th>Z</th>
        </tr>
      </thead>
      <tbody>
        {m.states.map((s) => (
          <tr key={s.id}>
            <th scope="row">{name(s.id)}</th>
            {s.next.map((e, k) => (
              <td key={k}>{name(e.to!)}</td>
            ))}
            <td>{s.out}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatesView({ seed }: { seed: number }) {
  const p = useMemo(() => statesProblem(seed), [seed]);
  const [text, setText] = useState('');
  const show = (r: string[][]) => r.map((c) => `{${c.join(' ')}}`).join(' ');
  return (
    <Work
      title="Which states are equivalent?"
      task={<MooreTable m={p.machine} />}
      check={() => checkStates(p, text)}
      solution={
        <>
          <ol className="walk">
            {partitionRefinement(p.machine).map((r, i) => (
              <li key={i}>
                {i === 0
                  ? 'Group the states by output: '
                  : 'Split every group whose next states fall in different groups: '}
                <code>{show(r)}</code>
              </li>
            ))}
            <li>Nothing splits any more, so states that share a group are equivalent.</li>
          </ol>
          <p>
            The machine reduces from {p.machine.states.length} states to {p.classes.length}.
          </p>
        </>
      }
    >
      <TextAnswer label="Equivalent groups:" value={text} onChange={setText} hint="A C, B E" />
      <p className="hint">Separate groups with commas. Leave out states that have no equivalent.</p>
    </Work>
  );
}

export function ExcitationView({ seed }: { seed: number }) {
  const p = useMemo(() => excitationProblem(seed), [seed]);
  const [text, setText] = useState('');
  const min = minimize(p.func, 'SOP');
  const pins = p.synth.stateVars.flatMap((_, i) => FF_PINS[p.ff].map((n) => n + STATE_LETTERS[i]));
  const column = pins.indexOf(p.pin);
  return (
    <Work
      title={`Derive the equation for ${p.pin}`}
      task={
        <>
          <p>
            Build this machine with {p.ff} flip-flops named A and B. Write {p.pin} as a minimal
            function of A, B and X.
          </p>
          <MooreTable m={p.machine} codes={p.synth.encoding} />
          {p.machine.states.length === 3 && (
            <p className="hint">Code 11 is never used, so it is a don&apos;t-care.</p>
          )}
        </>
      }
      check={() => checkExpression(text, p.func, 'either')}
      solution={
        <div className="split">
          <div className="stack tight">
            <p>
              1. For each row, compare the present and next value of {p.pin.at(-1)} and look up{' '}
              {p.pin} in the {p.ff} excitation table.
            </p>
            <table className="plain">
              <thead>
                <tr>
                  <th>A B X</th>
                  <th>Next A B</th>
                  <th>{p.pin}</th>
                </tr>
              </thead>
              <tbody>
                {p.synth.rows.map((r) => (
                  <tr key={`${r.code}${r.input}`}>
                    <td>{[...r.code, r.input].join(' ')}</td>
                    <td>{[...r.next].join(' ')}</td>
                    <td>{r.pins.flat()[column]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <p>
              2. Group the K-map:{' '}
              <b>
                {p.pin} = {formatCover(min.cover, p.func.vars)}
              </b>
            </p>
            <KMap
              func={p.func}
              name={p.pin}
              groups={min.cover.cubes.map((cube, color) => ({ cube, color }))}
            />
          </div>
        </div>
      }
    >
      <TextAnswer label={`${p.pin} =`} value={text} onChange={setText} hint="AX + B'" />
    </Work>
  );
}

export function TimingView({ seed }: { seed: number }) {
  const p = useMemo(() => timingProblem(seed), [seed]);
  const r = analyzeTiming(p);
  const [fMax, setFMax] = useState('');
  const [slack, setSlack] = useState('');
  const neg = (v: number) => (v < 0 ? `(${v})` : v);
  const given: [string, number][] = [
    ['t_cq,max', p.tcqMax],
    ['t_cq,min', p.tcqMin],
    ['t_logic,max', p.logicMax],
    ['t_logic,min', p.logicMin],
    ['t_setup', p.setup],
    ['t_hold', p.hold],
    ['t_skew', p.skew],
  ];
  return (
    <Work
      title="Find the fastest clock and the hold slack"
      task={
        <>
          <table className="plain">
            <tbody>
              {given.map(([name, v]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{v} ns</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Positive skew means the capture clock arrives late.</p>
        </>
      }
      check={() => checkTiming(p, fMax, slack)}
      solution={
        <ol className="walk">
          <li>
            Shortest period = t_cq,max + t_logic,max + t_setup − t_skew = {p.tcqMax} + {p.logicMax}{' '}
            + {p.setup} − {neg(p.skew)} = <b>{r.minPeriod} ns</b>
          </li>
          <li>
            f_max = 1000 / {r.minPeriod} = <b>{r.fMax.toFixed(1)} MHz</b>
          </li>
          <li>
            Hold slack = t_cq,min + t_logic,min − t_hold − t_skew = {p.tcqMin} + {p.logicMin} −{' '}
            {p.hold} − {neg(p.skew)} = <b>{r.holdSlack} ns</b>
          </li>
          <li>
            {r.holdOk
              ? 'The slack is not negative, so hold is met.'
              : 'The slack is negative, so hold is violated at any clock speed.'}
          </li>
        </ol>
      }
    >
      <TextAnswer label="f_max in MHz:" value={fMax} onChange={setFMax} />
      <TextAnswer label="Hold slack in ns:" value={slack} onChange={setSlack} />
    </Work>
  );
}
