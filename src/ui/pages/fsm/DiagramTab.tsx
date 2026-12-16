import { useRef, useState } from 'react';
import {
  comboCount,
  comboText,
  MAX_STATES,
  stateById,
  validate,
  type Entry,
  type Fsm,
  type State,
  type StateId,
} from '../../../engine/fsm/model';
import { useLab } from '../../../state/store';
import { Choice } from '../../components/Field';
import { ExportMenu, Panel } from '../../components/Panel';
import { StateDiagram, type ArcKey } from '../../components/StateDiagram';

const INPUT_NAMES = [[], ['X'], ['X1', 'X0']];
const OUTPUT_NAMES = [[], ['Z'], ['Z1', 'Z0']];
const pad = (text: string, n: number) => text.slice(0, n).padEnd(n, '0');

/** Changes the number of inputs or outputs and keeps as much of the machine as possible. */
function resizeSignals(m: Fsm, nIn: number, nOut: number): Fsm {
  const inputs = INPUT_NAMES[nIn];
  const outputs = OUTPUT_NAMES[nOut];
  const states = m.states.map((s) => ({
    ...s,
    out: pad(s.out, nOut),
    next: Array.from({ length: 1 << nIn }, (_, k) => {
      const e = s.next[k % s.next.length];
      return { ...e, out: pad(e.out, nOut) };
    }),
  }));
  return { ...m, inputs, outputs, states };
}

/** Switches between Moore and Mealy, carrying outputs over where that makes sense. */
function convertKind(m: Fsm, kind: Fsm['kind']): Fsm {
  if (kind === m.kind) return m;
  return {
    ...m,
    kind,
    states: m.states.map((s) =>
      kind === 'mealy'
        ? { ...s, next: s.next.map((e) => ({ ...e, out: s.out })) }
        : { ...s, out: s.next[0].out },
    ),
  };
}

export function DiagramTab({ machine: m }: { machine: Fsm }) {
  const update = useLab((s) => s.update);
  const svgRef = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<StateId | null>(null);
  const [arc, setArc] = useState<ArcKey | null>(null);
  const [connecting, setConnecting] = useState<StateId | true | null>(null);

  const set = (machine: Fsm) => update('fsm', { machine });
  const setStates = (states: State[]) => set({ ...m, states });
  const patch = (id: StateId, p: Partial<State>) =>
    setStates(m.states.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const setEntry = (id: StateId, k: number, p: Partial<Entry>) =>
    setStates(
      m.states.map((s) =>
        s.id === id ? { ...s, next: s.next.map((e, i) => (i === k ? { ...e, ...p } : e)) } : s,
      ),
    );

  const addState = () => {
    let n = m.states.length;
    while (m.states.some((s) => s.id === `S${n}` || s.name === `S${n}`)) n++;
    const spot = Array.from({ length: 24 }, (_, i) => ({
      x: 100 + (i % 6) * 110,
      y: 90 + Math.floor(i / 6) * 100,
    })).find((p) => !m.states.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 80)) ?? {
      x: 350,
      y: 200,
    };
    const blank = '0'.repeat(m.outputs.length);
    const next = Array.from({ length: comboCount(m) }, (): Entry => ({ to: null, out: blank }));
    setStates([...m.states, { id: `S${n}`, name: `S${n}`, ...spot, out: blank, next }]);
    setSelected(`S${n}`);
    setArc(null);
  };
  const removeState = (id: StateId) => {
    const states = m.states
      .filter((s) => s.id !== id)
      .map((s) => ({ ...s, next: s.next.map((e) => (e.to === id ? { ...e, to: null } : e)) }));
    set({ ...m, states, reset: m.reset === id ? states[0].id : m.reset });
    setSelected(null);
    setArc(null);
  };
  const clickState = (id: StateId) => {
    if (!connecting) {
      setSelected(id);
      setArc(null);
    } else if (connecting === true) setConnecting(id);
    else {
      // A new arc takes every input combination that has no transition yet.
      const from = stateById(m, connecting)!;
      patch(from.id, { next: from.next.map((e) => (e.to === null ? { ...e, to: id } : e)) });
      setArc({ from: from.id, to: id });
      setSelected(null);
      setConnecting(null);
    }
  };

  const issues = validate(m);
  const state = selected ? stateById(m, selected) : undefined;
  const arcFrom = arc ? stateById(m, arc.from) : undefined;
  const arcTo = arc ? stateById(m, arc.to) : undefined;
  const n = m.inputs.length;

  return (
    <div className="with-side right">
      <Panel
        title="State diagram"
        actions={
          <>
            <button onClick={addState} disabled={m.states.length >= MAX_STATES}>
              Add state
            </button>
            <button
              className={connecting ? 'on' : ''}
              aria-pressed={!!connecting}
              onClick={() => setConnecting(connecting ? null : true)}
            >
              Draw transition
            </button>
            <ExportMenu name="state-diagram" svg={svgRef} />
          </>
        }
      >
        <StateDiagram
          svgRef={svgRef}
          machine={m}
          selected={typeof connecting === 'string' ? connecting : selected}
          selectedArc={arc}
          onState={clickState}
          onArc={(a) => {
            setArc(a);
            setSelected(null);
          }}
          onMove={(id, x, y) => patch(id, { x, y })}
          label="State diagram editor"
          maxWidth={860}
        />
        <p className="hint" role="status">
          {connecting === true
            ? 'Click the state where the transition starts.'
            : connecting
              ? `Now click the state that ${stateById(m, connecting)?.name} goes to. Click it again for a loop.`
              : 'Drag states to arrange them. Click a state or a transition to edit it.'}
        </p>
      </Panel>
      <aside className="side">
        <Panel title="Machine">
          <div className="stack tight">
            <Choice
              label="Machine type"
              value={m.kind}
              options={[
                ['moore', 'Moore'],
                ['mealy', 'Mealy'],
              ]}
              onChange={(k) => set(convertKind(m, k))}
            />
            <p className="hint">
              {m.kind === 'moore'
                ? 'Outputs depend only on the state, so they are written in the circle: state/output.'
                : 'Outputs depend on the state and the input, so they are written on the arc: input/output.'}
            </p>
            <div className="row">
              <label>
                Inputs{' '}
                <select
                  value={n}
                  onChange={(e) => set(resizeSignals(m, Number(e.target.value), m.outputs.length))}
                >
                  {[0, 1, 2].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Outputs{' '}
                <select
                  value={m.outputs.length}
                  onChange={(e) => set(resizeSignals(m, n, Number(e.target.value)))}
                >
                  {[0, 1, 2].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Reset{' '}
                <select value={m.reset} onChange={(e) => set({ ...m, reset: e.target.value })}>
                  {m.states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </Panel>
        {state && (
          <Panel title={`State ${state.name}`}>
            <div className="row">
              <label>
                Name{' '}
                <input
                  className="num"
                  key={state.id}
                  defaultValue={state.name}
                  onChange={(e) => {
                    const name = e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 5);
                    if (name) patch(state.id, { name });
                  }}
                />
              </label>
              {m.kind === 'moore' && m.outputs.length > 0 && (
                <OutputBits
                  names={m.outputs}
                  value={state.out}
                  onChange={(out) => patch(state.id, { out })}
                />
              )}
              <button
                className="danger"
                disabled={m.states.length < 2}
                onClick={() => removeState(state.id)}
              >
                Delete state
              </button>
            </div>
          </Panel>
        )}
        {arc && arcFrom && arcTo && (
          <Panel title={`${arcFrom.name} → ${arcTo.name}`}>
            <p className="hint">
              {n
                ? `Take this transition when ${m.inputs.join('')} is:`
                : 'Always taken at the clock edge.'}
            </p>
            {arcFrom.next.map((e, k) => (
              <div className="row" key={k}>
                {n > 0 && (
                  <label>
                    <input
                      type="checkbox"
                      checked={e.to === arc.to}
                      onChange={() =>
                        setEntry(arc.from, k, { to: e.to === arc.to ? null : arc.to })
                      }
                    />{' '}
                    <code>{comboText(k, n)}</code>
                  </label>
                )}
                {m.kind === 'mealy' && e.to === arc.to && m.outputs.length > 0 && (
                  <OutputBits
                    names={m.outputs}
                    value={e.out}
                    onChange={(out) => setEntry(arc.from, k, { out })}
                  />
                )}
              </div>
            ))}
          </Panel>
        )}
        <Panel title="Check">
          {issues.length ? (
            <ul className="issues">
              {issues.slice(0, 8).map((i) => (
                <li key={i.text} className={i.level}>
                  {i.level === 'error' ? '✗ ' : '⚠ '}
                  {i.text}
                </li>
              ))}
              {issues.length > 8 && <li className="warning">…and {issues.length - 8} more.</li>}
            </ul>
          ) : (
            <p className="good">✓ Every state has a transition for every input.</p>
          )}
        </Panel>
      </aside>
    </div>
  );
}

const CYCLE: Record<string, string> = { '0': '1', '1': '-', '-': '0' };

/** One button per output bit that cycles 0, 1 and don't-care. */
export function OutputBits(p: { names: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <span className="row bits">
      {p.names.map((name, i) => (
        <span key={name}>
          {name}=
          <button
            className={`bit c${p.value[i] === '-' ? 'X' : p.value[i]}`}
            aria-label={`${name} is ${p.value[i] === '-' ? "don't-care" : p.value[i]}. Change`}
            onClick={() =>
              p.onChange(p.value.slice(0, i) + CYCLE[p.value[i]] + p.value.slice(i + 1))
            }
          >
            {p.value[i] === '-' ? 'X' : p.value[i]}
          </button>
        </span>
      ))}
    </span>
  );
}
