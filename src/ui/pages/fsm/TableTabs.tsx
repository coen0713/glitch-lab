import { useState } from 'react';
import {
  classesFromTable,
  implicationTable,
  partitionRefinement,
  reduceFsm,
} from '../../../engine/fsm/minimizeStates';
import {
  comboCount,
  comboText,
  nameOf,
  stateById,
  type Entry,
  type Fsm,
  type StateId,
} from '../../../engine/fsm/model';
import { useLab } from '../../../state/store';
import { Panel } from '../../components/Panel';
import { StateDiagram } from '../../components/StateDiagram';
import { OutputBits } from './DiagramTab';

export function StateTableTab({ machine: m }: { machine: Fsm }) {
  const update = useLab((s) => s.update);
  const n = m.inputs.length;
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);
  const head = (k: number) => (n ? `${m.inputs.join('')}=${comboText(k, n)}` : 'Next state');
  const setEntry = (id: StateId, k: number, p: Partial<Entry>) =>
    update('fsm', {
      machine: {
        ...m,
        states: m.states.map((s) =>
          s.id === id ? { ...s, next: s.next.map((e, i) => (i === k ? { ...e, ...p } : e)) } : s,
        ),
      },
    });
  return (
    <Panel title="State table">
      <p className="hint">
        One row per state: where it goes for each input{' '}
        {m.kind === 'moore' ? 'and the output it shows.' : 'and the output on that transition.'} You
        can edit the table, and the diagram follows.
      </p>
      <div className="table-scroll tall" tabIndex={0} role="region" aria-label="State table">
        <table>
          <thead>
            <tr>
              <th scope="col">Present state</th>
              {combos.map((k) => (
                <th scope="col" key={k}>
                  {head(k)}
                </th>
              ))}
              {m.kind === 'moore' && m.outputs.length > 0 && <th scope="col">Output</th>}
            </tr>
          </thead>
          <tbody>
            {m.states.map((s) => (
              <tr key={s.id}>
                <th scope="row">
                  {s.name}
                  {s.id === m.reset && <span className="tag"> reset</span>}
                </th>
                {combos.map((k) => (
                  <td key={k}>
                    <div className="row center">
                      <select
                        aria-label={`Next state of ${s.name} for ${head(k)}`}
                        value={s.next[k].to ?? ''}
                        onChange={(e) =>
                          setEntry(s.id, k, { to: e.target.value === '' ? null : e.target.value })
                        }
                      >
                        <option value="">undefined</option>
                        <option value="-">X (don&apos;t care)</option>
                        {m.states.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      {m.kind === 'mealy' && m.outputs.length > 0 && (
                        <OutputBits
                          names={m.outputs}
                          value={s.next[k].out}
                          onChange={(out) => setEntry(s.id, k, { out })}
                        />
                      )}
                    </div>
                  </td>
                ))}
                {m.kind === 'moore' && m.outputs.length > 0 && <td>{s.out.replace(/-/g, 'X')}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function MinimizeTab({ machine: m }: { machine: Fsm }) {
  const useReduced = useLab((s) => s.doc.fsm.useReduced);
  const update = useLab((s) => s.update);
  const table = implicationTable(m);
  const classes = classesFromTable(table);
  const rounds = partitionRefinement(m);
  const reduced = reduceFsm(m, classes);
  const last = table.passes + 1;
  const [step, setStep] = useState(0);
  const at = Math.min(step, last);
  const name = (id: StateId) => stateById(m, id)!.name;
  const pair = ([a, b]: [StateId, StateId]) => `${name(a)}-${name(b)}`;
  const dropped = m.states.filter((s) => !table.states.includes(s.id));
  const agree =
    JSON.stringify(classes.map((c) => [...c].sort()).sort()) ===
    JSON.stringify(
      rounds
        .at(-1)!
        .map((c) => [...c].sort())
        .sort(),
    );
  const explain =
    at === 0
      ? 'Cross out every pair whose outputs differ. Fill each other cell with the next-state pairs that would also have to match.'
      : at <= table.passes
        ? `Pass ${at}: cross out pairs that depend on a pair crossed out earlier.`
        : 'No pass crosses out anything new, so every open cell is an equivalent pair.';

  return (
    <div className="split">
      <Panel title="Implication table">
        <div className="steps" aria-live="polite">
          <p>
            <b>
              Step {at + 1} of {last + 1}.
            </b>{' '}
            {explain}
          </p>
          <div className="row">
            <button disabled={!at} onClick={() => setStep(at - 1)}>
              Back
            </button>
            <button className="primary" disabled={at >= last} onClick={() => setStep(at + 1)}>
              Next step
            </button>
            <button onClick={() => setStep(last)}>Show result</button>
          </div>
        </div>
        {dropped.length > 0 && (
          <p className="hint">
            Left out because the reset state never reaches them:{' '}
            {dropped.map((s) => s.name).join(', ')}.
          </p>
        )}
        {table.states.length > 1 ? (
          <div
            className="table-scroll tall"
            tabIndex={0}
            role="region"
            aria-label="Implication table"
          >
            <table className="implication">
              <tbody>
                {table.states.slice(1).map((b, r) => (
                  <tr key={b}>
                    <th scope="row">{name(b)}</th>
                    {table.states.slice(0, r + 1).map((a) => {
                      const c = table.cells.find((x) => x.a === a && x.b === b)!;
                      const crossed = c.crossed !== null && c.crossed <= at;
                      const fresh = c.crossed === at;
                      const equal = c.crossed === null && at >= last;
                      const why =
                        c.crossed === 0
                          ? 'outputs differ'
                          : c.because && `${pair(c.because)} is crossed out`;
                      return (
                        <td
                          key={a}
                          className={`${crossed ? 'crossed' : ''} ${fresh ? 'fresh' : ''} ${equal ? 'equal' : ''}`}
                          title={crossed ? `${pair([a, b])}: ${why}` : undefined}
                        >
                          {crossed && <b className="cross">✗</b>}
                          {c.crossed !== 0 &&
                            (c.implied.length
                              ? c.implied.map((p) => <div key={pair(p)}>{pair(p)}</div>)
                              : !crossed && '✓')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <td />
                  {table.states.slice(0, -1).map((a) => (
                    <th scope="col" key={a}>
                      {name(a)}
                    </th>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p>There is only one state, so there is nothing to compare.</p>
        )}
      </Panel>
      <Panel
        title="Result"
        actions={
          <label>
            <input
              type="checkbox"
              checked={useReduced}
              onChange={(e) => update('fsm', { useReduced: e.target.checked })}
            />{' '}
            Use the reduced machine in the next tabs
          </label>
        }
      >
        {at < last ? (
          <p className="hint">Finish the implication table to see the result.</p>
        ) : (
          <>
            <p>
              <b>
                {m.states.length} {m.states.length === 1 ? 'state' : 'states'} →{' '}
                {reduced.states.length}.
              </b>{' '}
              {reduced.states.length === m.states.length
                ? 'This machine was already minimal.'
                : `Equivalent: ${
                    classes
                      .filter((c) => c.length > 1)
                      .map((c) => `(${c.map(name).join(', ')})`)
                      .join(' ') || 'none'
                  }.`}
            </p>
            <h3>Cross-check by partition refinement</h3>
            <ol className="rounds">
              {rounds.map((r, i) => (
                <li key={i}>
                  <code>{r.map((b) => `{${b.map(name).join(' ')}}`).join(' ')}</code>
                </li>
              ))}
            </ol>
            <p className={agree ? 'good' : 'bad'}>
              {agree
                ? '✓ Both methods agree.'
                : '✗ The methods disagree. Please report this machine.'}
            </p>
            <h3>Reduced diagram</h3>
            <StateDiagram machine={reduced} label="Reduced state diagram" maxWidth={520} />
            <p className="hint">
              Each group keeps the name of its first state ({nameOf(m, m.reset)} is reset).
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}
