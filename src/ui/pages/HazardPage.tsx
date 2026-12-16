import { useMemo, useRef, useState } from 'react';
import { formatCover, formatCube, popcount } from '../../engine/boolean/cube';
import { assignment, funcFromCover, outputName } from '../../engine/boolean/func';
import { fixHazards, staticHazards, type Hazard } from '../../engine/boolean/hazards';
import { minimize } from '../../engine/boolean/minimize';
import { parseExpr } from '../../engine/boolean/parser';
import type { Cell, Cover, Cube } from '../../engine/boolean/types';
import { wavesToCsv } from '../../engine/export/csv';
import { checkNetlist, pathsBetween, settle, withDelays } from '../../engine/netlist/analyze';
import { circuitToNetlist } from '../../engine/netlist/circuit';
import { netlistFromExpr, synthesize } from '../../engine/netlist/synth';
import type { Logic, NetId, Netlist } from '../../engine/netlist/types';
import {
  detectGlitches,
  hazardStimulus,
  searchHazards,
  type FoundHazard,
  type Glitch,
} from '../../engine/sim/glitches';
import { simulate, valueAt, type SimOptions, type Stimulus } from '../../engine/sim/simulate';
import { formatStimulus, parseStimulus, toggleInputAt } from '../../engine/sim/stimulus';
import { chosenCover, setFunction, useLab } from '../../state/store';
import { CircuitEditor, clampDelay } from '../components/CircuitEditor';
import { Choice, Field } from '../components/Field';
import { KMap } from '../components/KMap';
import { ExportMenu, Panel } from '../components/Panel';
import { Schematic, type PathHighlight } from '../components/Schematic';
import { usePlayback } from '../components/usePlayback';
import { Waveform, type WaveMark, type WaveRow } from '../components/Waveform';
import { verilogExports } from '../exports';
import { netlistToCircuit } from '../layout/toCircuit';

type Selected = { rule: Hazard } | { found: FoundHazard };

const PARTS = ['IN', 'OUT', 'NOT', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUF'] as const;
const unitText = (n: number) => `${n} ${n === 1 ? 'unit' : 'units'}`;

/** Drops inputs the circuit does not have and gives new ones a starting value. */
function fitStimulus(s: Stimulus, inputs: NetId[]): Stimulus {
  return {
    initial: Object.fromEntries(inputs.map((i) => [i, s.initial[i] ?? 0])),
    changes: s.changes.filter((c) => inputs.includes(c.net)),
  };
}

function glitchMarks(glitches: Glitch[]): WaveMark[] {
  return glitches.map((g) => ({
    row: g.net,
    start: g.start,
    end: g.end,
    label: `⚡ glitch, ${unitText(g.width)} wide`,
  }));
}

export function HazardPage() {
  const logic = useLab((s) => s.doc.logic);
  const doc = useLab((s) => s.doc.hazards);
  const update = useLab((s) => s.update);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [gateId, setGateId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<NetId>>(new Set());
  const [editing, setEditing] = useState(true);
  const schematicRef = useRef<SVGSVGElement>(null);
  const waveRef = useRef<SVGSVGElement>(null);

  const { func } = logic;
  const { vars } = func;
  const out = outputName(vars);
  const cover = useMemo(
    () => chosenCover(minimize(func, logic.form), logic.choice),
    [func, logic.form, logic.choice],
  );
  const fix = useMemo(() => fixHazards(cover, vars), [cover, vars]);
  const custom = doc.source === 'custom';
  const minimal = doc.source === 'minimal';
  const fixed = doc.fixed && minimal;

  const build = useMemo(() => {
    const two = (c: Cover) => synthesize([{ name: out, vars, cover: c }], logic.style);
    const base = custom
      ? circuitToNetlist(doc.circuit)
      : minimal
        ? two(cover)
        : netlistFromExpr(parseExpr(logic.exprText), vars, out);
    const apply = (n: Netlist) => (custom ? n : withDelays(n, doc.delays));
    return { before: apply(base), after: fixed ? apply(two(fix.cover)) : null };
  }, [
    custom,
    minimal,
    fixed,
    cover,
    fix,
    doc.circuit,
    doc.delays,
    logic.exprText,
    logic.style,
    vars,
    out,
  ]);
  const netlist = build.after ?? build.before;
  const issues = custom ? checkNetlist(netlist) : [];

  const opts: SimOptions = useMemo(
    () => ({ model: doc.model, wireDelay: doc.wireDelay }),
    [doc.model, doc.wireDelay],
  );
  const stimulus = useMemo(
    () => fitStimulus(doc.stimulus, netlist.inputs),
    [doc.stimulus, netlist.inputs],
  );
  const runs = useMemo(() => {
    const lastInput = Math.max(0, ...stimulus.changes.map((c) => c.t));
    const run = (n: Netlist) => {
      const free = simulate(n, stimulus, opts);
      const res = free.oscillates
        ? simulate(n, stimulus, { ...opts, until: lastInput + 40 })
        : free;
      return {
        n,
        res,
        oscillates: free.oscillates,
        glitches: detectGlitches(res, stimulus, n.outputs),
      };
    };
    const before = run(build.before);
    const after = build.after ? run(build.after) : null;
    const end = Math.max(
      14,
      3 + Math.max(lastInput, before.res.lastChange, after?.res.lastChange ?? 0),
    );
    return { before, after, end };
  }, [build, stimulus, opts]);
  const active = runs.after ?? runs.before;

  const events = useMemo(
    () =>
      [...new Set(Object.values(active.res.waves).flatMap((w) => w.map((c) => c.t)))].sort(
        (a, b) => a - b,
      ),
    [active],
  );
  const play = usePlayback(runs.end, events);
  const values = Object.fromEntries(
    Object.entries(active.res.waves).map(([net, w]) => [net, valueAt(w, play.time)]),
  );

  const ruleHazards = useMemo(
    () => (minimal ? staticHazards(cover, vars) : []),
    [minimal, cover, vars],
  );
  const found = useMemo(
    () => (minimal || checkNetlist(build.before).length ? [] : searchHazards(build.before, opts)),
    [minimal, build.before, opts],
  );
  const list: { key: string; text: string; item: Selected }[] = minimal
    ? ruleHazards.map((h) => ({ key: h.text, text: h.text, item: { rule: h } }))
    : found.map((h) => ({ key: h.text, text: h.text, item: { found: h } }));
  const selectedText = selected && ('rule' in selected ? selected.rule.text : selected.found.text);
  const current = list.find((l) => l.text === selectedText)?.item ?? null;
  const rule = current && 'rule' in current ? current.rule : null;
  const variable = current && ('rule' in current ? current.rule.variable : current.found.variable);
  const target = current && 'found' in current ? current.found.output : out;

  const select = (item: Selected) => {
    setSelected(item);
    const initial = 'rule' in item ? assignment(vars, item.rule.low) : item.found.initial;
    const v = 'rule' in item ? item.rule.variable : item.found.variable;
    update('hazards', { stimulus: hazardStimulus(build.before, initial, v, opts).stimulus });
    play.seek(0);
  };

  // For a two-level circuit only the two responsible groups matter, not every path.
  const paths = useMemo(() => {
    if (!variable) return [];
    const all = pathsBetween(netlist, variable, target);
    if (!rule) return all.slice(0, 6);
    const through = (c: Cube) => {
      const term = popcount(c.mask) > 1 ? `t:${formatCube(c, vars, cover.form)}` : null;
      return all.find((p) =>
        term ? p.gates.includes(term) : !p.gates.some((g) => g.startsWith('t:')),
      );
    };
    return [through(rule.lowCube), through(rule.highCube)].filter((p) => !!p);
  }, [netlist, variable, target, rule, cover.form, vars]);
  const highlights: PathHighlight[] = paths
    .slice(0, 2)
    .map((p, i) => ({ nets: p.nets, gates: p.gates, className: i ? 'path-b' : 'path-a' }));

  const setDelay = (id: string, text: string) =>
    update('hazards', { delays: { ...doc.delays, [id]: clampDelay(text) } });
  const gate = netlist.gates.find((g) => g.id === gateId);

  const inner = netlist.gates.filter((g) => !netlist.outputs.includes(g.output));
  const rowsFor = (n: Netlist, res: typeof active.res): WaveRow[] => [
    ...n.inputs.map((i) => ({ id: i, label: i, changes: res.waves[i], kind: 'input' as const })),
    ...n.gates
      .filter((g) => !n.outputs.includes(g.output) && !hidden.has(g.output))
      .map((g) => ({
        id: g.output,
        label: netLabel(g.output, g.type),
        changes: res.waves[g.output],
      })),
    ...n.outputs.map((o) => ({ id: o, label: o, changes: res.waves[o], kind: 'output' as const })),
  ];
  const netLabel = (net: NetId, type: string) => (custom ? `${type} ${net}` : net);

  /** Reads the truth table of a drawn circuit so it can be rebuilt as a hazard-free cover. */
  const rebuild = () => {
    const names = netlist.inputs;
    const [o] = netlist.outputs;
    const cells = Array.from({ length: 1 << names.length }, (_, m) => {
      return settle(netlist, assignment(names, m))[o] as Cell;
    });
    const order = [...names].sort();
    const sorted = order.length && order.join() !== names.join();
    const f = { vars: names, cells };
    update('hazards', { source: 'minimal' });
    setFunction(sorted ? reorder(f, order) : f);
    update('hazards', { fixed: true });
    setSelected(null);
  };
  const canRebuild =
    custom &&
    !issues.length &&
    netlist.outputs.length === 1 &&
    netlist.inputs.length >= 1 &&
    netlist.inputs.length <= 6 &&
    netlist.inputs.every((i) => /^[A-Z]$/.test(i)) &&
    !active.oscillates;

  const count = active.glitches.length;
  const stable = issues.length === 0;

  return (
    <div className="hazard-page">
      <Panel title="Setup" className="setup">
        <div className="setup-grid">
          <div className="stack tight">
            <div className="row">
              <span className="label">Circuit</span>
              <Choice
                label="Circuit source"
                value={doc.source}
                options={[
                  ['minimal', 'Minimal two-level'],
                  ['typed', 'As typed'],
                  ['custom', 'Drawn'],
                ]}
                onChange={(source) => {
                  setSelected(null);
                  update('hazards', {
                    source,
                    fixed: false,
                    ...(source === 'custom' && !doc.circuit.nodes.length
                      ? { circuit: netlistToCircuit(build.before) }
                      : {}),
                  });
                }}
              />
            </div>
            <div className="row">
              <span className="label">Delay model</span>
              <Choice
                label="Delay model"
                value={doc.model}
                options={[
                  ['transport', 'Transport'],
                  ['inertial', 'Inertial'],
                ]}
                onChange={(model) => update('hazards', { model })}
              />
              <label>
                Wire delay{' '}
                <input
                  className="num"
                  type="number"
                  min={0}
                  max={20}
                  value={doc.wireDelay}
                  onChange={(e) => update('hazards', { wireDelay: clampDelay(e.target.value) })}
                />
              </label>
              <details className="menu">
                <summary>What is the difference?</summary>
                <div className="explain">
                  <p>
                    <b>Transport</b> passes every pulse, however short, like an ideal delay line.
                    Every glitch shows.
                  </p>
                  <p>
                    <b>Inertial</b> acts like a real gate: a pulse shorter than the gate&apos;s own
                    delay never reaches its output.
                  </p>
                  <p>
                    A pulse exactly as wide as the delay still passes. With every delay at 1, both
                    models look the same. Set the output gate&apos;s delay to 2 to see a difference.
                  </p>
                </div>
              </details>
            </div>
          </div>
          <Field
            label="Input sequence"
            value={formatStimulus(stimulus, netlist.inputs)}
            onCommit={(t) => update('hazards', { stimulus: parseStimulus(t, netlist.inputs) })}
            hint={`Values @ time. Or click an input on the schematic to flip it at t = ${play.time}.`}
          />
        </div>
      </Panel>

      <div className="with-side right">
        <div className="stack">
          <Panel
            title={custom ? 'Drawn circuit' : fixed ? 'Hazard-free circuit' : 'Circuit'}
            actions={
              <>
                {gate && !custom && (
                  <label>
                    Delay of {gate.type} ({gate.output}){' '}
                    <input
                      className="num"
                      type="number"
                      min={0}
                      max={50}
                      value={gate.delay}
                      onChange={(e) => setDelay(gate.id, e.target.value)}
                    />
                  </label>
                )}
                {custom && (
                  <Choice
                    label="Editor mode"
                    value={editing ? 'edit' : 'view'}
                    options={[
                      ['edit', 'Edit'],
                      ['view', 'Tidy view'],
                    ]}
                    onChange={(v) => setEditing(v === 'edit')}
                  />
                )}
                <ExportMenu
                  name="circuit"
                  svg={schematicRef}
                  extra={verilogExports(netlist, 'circuit')}
                />
              </>
            }
          >
            {custom && editing ? (
              <CircuitEditor
                circuit={doc.circuit}
                onChange={(circuit) => update('hazards', { circuit })}
                palette={[...PARTS]}
                pinValue={(n): Logic | undefined =>
                  values[n.type === 'IN' ? n.label : n.id] ?? (n.type === 'CONST1' ? 1 : undefined)
                }
              />
            ) : stable ? (
              <Schematic
                svgRef={schematicRef}
                netlist={netlist}
                values={values}
                showDelays
                highlights={highlights}
                selectedGate={gateId ?? undefined}
                onGate={custom ? undefined : (g) => setGateId(g.id)}
                onToggle={(net) =>
                  update('hazards', { stimulus: toggleInputAt(stimulus, net, play.time) })
                }
                label="Circuit at the cursor time"
                maxScale={1.25}
              />
            ) : null}
            {issues.length > 0 && (
              <ul className="issues">
                {issues.slice(0, 4).map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            )}
            {!custom && (
              <p className="hint">
                Values are shown at the cursor time. Blue numbers are gate delays: click a gate to
                change one.
              </p>
            )}
          </Panel>

          <Panel
            title="Timing diagram"
            actions={
              <>
                <span className={count ? 'bad' : 'good'} data-testid="glitch-count" role="status">
                  {count ? `⚡ ${count} ${count === 1 ? 'glitch' : 'glitches'}` : '✓ No glitch'}
                </span>
                <ExportMenu
                  name="waveform"
                  svg={waveRef}
                  extra={[
                    {
                      label: 'CSV data',
                      file: 'waveform.csv',
                      content: () =>
                        wavesToCsv(
                          active.res.waves,
                          rowsFor(active.n, active.res).map((r) => r.id),
                        ),
                    },
                  ]}
                />
              </>
            }
          >
            {play.controls}
            {runs.before.oscillates && (
              <p className="note-box">This circuit oscillates: its feedback never settles.</p>
            )}
            <div className={runs.after ? 'split' : ''}>
              <div>
                {runs.after && <h3>Before: {formatCover(cover, vars)}</h3>}
                <Waveform
                  svgRef={runs.after ? undefined : waveRef}
                  label={runs.after ? 'Timing diagram before the fix' : 'Timing diagram'}
                  rows={rowsFor(runs.before.n, runs.before.res)}
                  end={runs.end}
                  cursor={play.time}
                  onCursor={play.seek}
                  marks={glitchMarks(runs.before.glitches)}
                />
              </div>
              {runs.after && (
                <div data-testid="after-fix">
                  <h3>After: {formatCover(fix.cover, vars)}</h3>
                  <Waveform
                    svgRef={waveRef}
                    label="Timing diagram after the fix"
                    rows={rowsFor(runs.after.n, runs.after.res)}
                    end={runs.end}
                    cursor={play.time}
                    onCursor={play.seek}
                    marks={glitchMarks(runs.after.glitches)}
                  />
                </div>
              )}
            </div>
          </Panel>
        </div>

        <aside className="side">
          <Panel title="Hazards" className="keep">
            {list.length ? (
              <ul className="hazards">
                {list.map((l) => (
                  <li key={l.key}>
                    <button
                      aria-pressed={l.item === current || l.text === selectedText}
                      onClick={() => select(l.item)}
                    >
                      {l.text}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={stable ? 'good' : 'hint'}>
                {stable
                  ? '✓ No single-input hazards in this circuit.'
                  : 'Connect every pin to check for hazards.'}
              </p>
            )}
            {current && paths.length > 0 && (
              <div className="paths">
                <p>
                  <b>{variable}</b> reaches {target} along paths of different length:
                </p>
                <ul>
                  {paths.map((p, i) => (
                    <li key={i} className={i ? 'path-b' : 'path-a'}>
                      <b>{p.inverting ? 'Inverted' : 'Direct'}</b>: {p.nets.join(' → ')} ={' '}
                      {unitText(p.delay)}
                    </li>
                  ))}
                </ul>
                {!runs.before.glitches.length && (
                  <p className="note-box">
                    No glitch appears with these delays, but the hazard is still there. Make one
                    path slower to expose it.
                  </p>
                )}
              </div>
            )}
            {minimal && ruleHazards.length > 0 && (
              <div className="fix">
                <button
                  className="primary"
                  onClick={() => {
                    update('hazards', { fixed: !doc.fixed });
                    if (!doc.fixed && !current) select({ rule: ruleHazards[0] });
                  }}
                >
                  {fixed ? 'Undo the fix' : 'Fix it'}
                </button>
                {fixed && (
                  <p className="note-box">
                    Added the consensus term{fix.added.length > 1 ? 's' : ''}{' '}
                    <code>{fix.added.map((c) => formatCube(c, vars, cover.form)).join(', ')}</code>.
                    The expression is no longer minimal, and that is intentional: the extra gate
                    holds the output steady while the other two hand over.
                  </p>
                )}
              </div>
            )}
            {doc.source === 'typed' && found.length > 0 && (
              <p className="hint">
                To add the missing consensus terms automatically, switch to the minimal two-level
                circuit.
              </p>
            )}
            {canRebuild && found.length > 0 && (
              <button className="primary" onClick={rebuild}>
                Rebuild hazard-free
              </button>
            )}
          </Panel>

          {!custom && (
            <Panel title="K-map">
              <KMap
                func={fixed ? { ...func, cells: funcFromCover(fix.cover, vars).cells } : func}
                name={out}
                swapAxes={logic.swapAxes}
                marked={rule ? [rule.low, rule.high] : []}
                groups={(fixed ? fix.cover : cover).cubes.map((cube, i) => ({
                  cube,
                  color: i,
                  strong:
                    cube === rule?.lowCube || cube === rule?.highCube || i >= cover.cubes.length,
                  faded:
                    !!rule &&
                    cube !== rule.lowCube &&
                    cube !== rule.highCube &&
                    i < cover.cubes.length,
                }))}
              />
              <p className="hint">
                {rule
                  ? `Cells ${rule.low} and ${rule.high} are neighbors, but no single group holds both${fixed ? ' until the consensus group bridges them' : ''}.`
                  : 'Select a hazard to see the two cells that cause it.'}
              </p>
            </Panel>
          )}

          <Panel title="Signals and delays">
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Signals and delays"
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Show</th>
                    <th scope="col">Signal</th>
                    <th scope="col">Gate</th>
                    <th scope="col">Delay</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...inner,
                    ...netlist.gates.filter((g) => netlist.outputs.includes(g.output)),
                  ].map((g) => (
                    <tr key={g.id}>
                      <td>
                        {inner.includes(g) && (
                          <input
                            type="checkbox"
                            aria-label={`Show ${g.output}`}
                            checked={!hidden.has(g.output)}
                            onChange={() => {
                              const next = new Set(hidden);
                              if (!next.delete(g.output)) next.add(g.output);
                              setHidden(next);
                            }}
                          />
                        )}
                      </td>
                      <td>{g.output}</td>
                      <td>{g.type}</td>
                      <td>
                        {custom ? (
                          g.delay
                        ) : (
                          <input
                            className="num"
                            type="number"
                            min={0}
                            max={50}
                            aria-label={`Delay of ${g.output}`}
                            value={g.delay}
                            onChange={(e) => setDelay(g.id, e.target.value)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!custom && Object.keys(doc.delays).length > 0 && (
              <button onClick={() => update('hazards', { delays: {} })}>
                Reset all delays to 1
              </button>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}

/** Permutes a truth table so its variables appear in `order`. */
function reorder(f: { vars: string[]; cells: Cell[] }, order: string[]) {
  const cells = f.cells.map((_, m) => {
    const env = assignment(order, m);
    return f.cells[f.vars.reduce((acc, v) => acc * 2 + env[v], 0)];
  });
  return { vars: order, cells };
}
