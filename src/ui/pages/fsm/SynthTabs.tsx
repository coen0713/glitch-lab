import { useMemo, useRef } from 'react';
import { formatCover } from '../../../engine/boolean/cube';
import { wavesToCsv } from '../../../engine/export/csv';
import { fsmTestbench, fsmToVerilog } from '../../../engine/export/verilogFsm';
import { encodingProblem, type EncodingKind } from '../../../engine/fsm/encode';
import { comboText, stateById, type Fsm } from '../../../engine/fsm/model';
import type { FsmSynthesis } from '../../../engine/fsm/synth';
import { describeMismatch, runAndVerify } from '../../../engine/fsm/verify';
import { withDelays } from '../../../engine/netlist/analyze';
import { FF_PINS, FF_TYPES } from '../../../engine/netlist/types';
import { valueAt } from '../../../engine/sim/simulate';
import { edgeTime } from '../../../engine/sim/stimulus';
import { circuitTiming } from '../../../engine/timing/criticalPath';
import { useLab, type Bits } from '../../../state/store';
import { clampDelay } from '../../components/CircuitEditor';
import { CycleGrid } from '../../components/CycleGrid';
import { Choice } from '../../components/Field';
import { KMap } from '../../components/KMap';
import { ExportMenu, Panel } from '../../components/Panel';
import { Schematic } from '../../components/Schematic';
import { StateDiagram } from '../../components/StateDiagram';
import { usePlayback } from '../../components/usePlayback';
import { Waveform, type BusRow, type WaveRow } from '../../components/Waveform';
import { verilogExports } from '../../exports';

export interface SynthProps {
  machine: Fsm;
  synth: FsmSynthesis;
}

const x = (text: string) => text.replace(/-/g, 'X');
const ENCODING_HELP: Record<EncodingKind, string> = {
  binary: 'States are numbered 0, 1, 2 and so on. This uses the fewest flip-flops.',
  gray: 'Codes next to each other in the list differ in one bit. This also uses the fewest flip-flops.',
  onehot: 'One flip-flop per state, and exactly one is 1. More flip-flops, but simpler logic.',
  custom: 'Type your own codes. They must be different and equally long, up to 4 bits.',
};

export function AssignTab({
  machine: m,
  encoding,
}: {
  machine: Fsm;
  encoding: Record<string, string>;
}) {
  const doc = useLab((s) => s.doc.fsm);
  const update = useLab((s) => s.update);
  const problem = encodingProblem(m, encoding);
  return (
    <Panel
      title="State assignment"
      actions={
        <Choice
          label="State assignment"
          value={doc.encoding}
          options={[
            ['binary', 'Binary'],
            ['gray', 'Gray'],
            ['onehot', 'One-hot'],
            ['custom', 'Custom'],
          ]}
          onChange={(kind) =>
            update('fsm', {
              encoding: kind,
              ...(kind === 'custom' && doc.encoding !== 'onehot' ? { custom: encoding } : {}),
            })
          }
        />
      }
    >
      <p>{ENCODING_HELP[doc.encoding]}</p>
      <table>
        <thead>
          <tr>
            <th>State</th>
            <th>Code</th>
          </tr>
        </thead>
        <tbody>
          {m.states.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td>
                {doc.encoding === 'custom' ? (
                  <input
                    className="num"
                    aria-label={`Code of ${s.name}`}
                    value={encoding[s.id]}
                    onChange={(e) =>
                      update('fsm', {
                        custom: {
                          ...encoding,
                          [s.id]: e.target.value.replace(/[^01]/g, '').slice(0, 4),
                        },
                      })
                    }
                  />
                ) : (
                  encoding[s.id]
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {doc.encoding === 'custom' && problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </Panel>
  );
}

export function ExcitationTab({ machine: m, synth: s }: SynthProps) {
  const update = useLab((st) => st.update);
  const pins = s.stateVars.flatMap((q) => FF_PINS[s.ff].map((p) => `${p}${q.slice(1)}`));
  return (
    <Panel
      title="Transition and excitation table"
      actions={
        <Choice
          label="Flip-flop type"
          value={s.ff}
          options={FF_TYPES.map((t) => [t, `${t} flip-flops`] as const)}
          onChange={(ff) => update('fsm', { ff })}
        />
      }
    >
      <p className="hint">
        Codes replace state names. The last columns say what each flip-flop input must be to reach
        the next state. X means either value works.
      </p>
      <div className="table-scroll tall" tabIndex={0} role="region" aria-label="Excitation table">
        <table>
          <thead>
            <tr>
              <th>State</th>
              <th>{s.stateVars.join(' ')}</th>
              {m.inputs.length > 0 && <th>{m.inputs.join(' ')}</th>}
              <th>Next ({s.stateVars.join(' ')})⁺</th>
              {pins.map((p) => (
                <th key={p}>{p}</th>
              ))}
              {m.outputs.length > 0 && <th>{m.outputs.join(' ')}</th>}
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={`${r.state.id}.${r.input}`} className={r.input === 0 ? 'block' : ''}>
                <td>{r.input === 0 ? r.state.name : ''}</td>
                <td>{r.code}</td>
                {m.inputs.length > 0 && <td>{comboText(r.input, m.inputs.length)}</td>}
                <td>{x(r.next)}</td>
                {r.pins.flat().map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
                {m.outputs.length > 0 && <td>{x(r.out)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function EquationsTab({ synth: s }: SynthProps) {
  return (
    <Panel title="Equations">
      {s.byInspection ? (
        <p className="note-box">
          A one-hot machine has one variable per state, too many for a K-map. Its equations come
          straight from the diagram: a state&apos;s flip-flop turns on for every arc that enters it.
        </p>
      ) : (
        <p className="hint">
          One K-map per flip-flop input and output. Codes that no state uses are don&apos;t-cares.
        </p>
      )}
      <div className={s.byInspection ? 'stack' : 'maps'}>
        {s.equations.map((e) => (
          <figure key={e.name}>
            <figcaption>
              <code>
                {e.name} = {formatCover(e.cover, e.vars)}
              </code>
            </figcaption>
            {e.func && (
              <KMap
                func={e.func}
                name={e.name}
                groups={e.cover.cubes.map((cube, i) => ({ cube, color: i }))}
              />
            )}
          </figure>
        ))}
      </div>
    </Panel>
  );
}

export function CircuitTab({ machine: m, synth: s }: SynthProps) {
  const delays = useLab((st) => st.doc.fsm.delays);
  const inputs = useLab((st) => st.doc.fsm.inputs);
  const update = useLab((st) => st.update);
  const setSeqTab = useLab((st) => st.setSeqTab);
  const svgRef = useRef<SVGSVGElement>(null);
  const netlist = useMemo(() => withDelays(s.netlist, delays), [s.netlist, delays]);
  const timing = circuitTiming(netlist);
  const { longest, shortest } = timing;
  const tcq = netlist.ffs[0].tcq;

  const analyze = () => {
    if (!longest || !shortest) return;
    const params = useLab.getState().doc.timing.params;
    const period = Math.ceil(tcq + longest.logic + params.setup) + 2;
    update('timing', {
      params: {
        ...params,
        tcqMin: tcq,
        tcqMax: tcq,
        logicMin: shortest.logic,
        logicMax: longest.logic,
        period,
        skew: 0,
      },
      loadedFrom: `${longest.nets.join(' → ')} → ${longest.to}`,
    });
    setSeqTab('timing');
  };

  return (
    <Panel
      title="Circuit"
      actions={
        <>
          <button onClick={analyze} disabled={!longest}>
            Analyze clock timing
          </button>
          <ExportMenu
            name="state-machine"
            svg={svgRef}
            extra={[
              ...verilogExports(netlist, 'fsm_gates').map((v) => ({
                ...v,
                label: 'Verilog (gates)',
              })),
              {
                label: 'Verilog (behavioral)',
                file: 'fsm.v',
                content: () => fsmToVerilog(m, s.encoding, 'fsm'),
              },
              {
                label: 'Verilog testbench',
                file: 'fsm_tb.v',
                content: () => fsmTestbench(m, 'fsm', inputs),
              },
            ]}
          />
        </>
      }
    >
      <Schematic
        svgRef={svgRef}
        netlist={netlist}
        showDelays
        label="Synthesized state machine circuit"
        maxScale={1.1}
        highlights={
          longest ? [{ nets: longest.nets, gates: longest.gates, className: 'path-a' }] : []
        }
      />
      <div className="row">
        <label>
          All gate delays{' '}
          <input
            className="num"
            type="number"
            min={0}
            max={50}
            defaultValue={netlist.gates[0]?.delay ?? 1}
            onChange={(e) =>
              update('fsm', {
                delays: Object.fromEntries(
                  s.netlist.gates.map((g) => [g.id, clampDelay(e.target.value)]),
                ),
              })
            }
          />
        </label>
        {longest ? (
          <span>
            Critical path (orange): <code>{longest.nets.join(' → ')}</code> → {longest.to},{' '}
            <b>{longest.logic} units</b> of logic.
          </span>
        ) : (
          <span className="muted">No path runs from one flip-flop to another.</span>
        )}
      </div>
      <p className="hint">
        Each flip-flop&apos;s Q on the right feeds back to the purple terminal of the same name on
        the left.
      </p>
    </Panel>
  );
}

export function SimulateTab({ machine: m, synth: s }: SynthProps) {
  const { inputs: stored, delays } = useLab((st) => st.doc.fsm);
  const update = useLab((st) => st.update);
  const waveRef = useRef<SVGSVGElement>(null);
  const netlist = useMemo(() => withDelays(s.netlist, delays), [s.netlist, delays]);
  const nIn = m.inputs.length;
  // A sequence saved for a machine with more inputs may hold values that no longer exist.
  const inputs = useMemo(() => stored.map((k) => k & ((1 << nIn) - 1)), [stored, nIn]);
  const run = useMemo(() => runAndVerify(m, s, inputs, netlist), [m, s, inputs, netlist]);
  const { plan, sim, rows } = run;
  const end = plan.cycles * plan.period;

  const codeName = new Map(m.states.map((st) => [s.encoding[st.id], st]));
  const codeAt = (t: number) => s.stateVars.map((q) => valueAt(sim.waves[q], t)).join('');
  const changes = [
    ...new Set([0, ...s.stateVars.flatMap((q) => sim.waves[q].map((c) => c.t))]),
  ].sort((a, b) => a - b);
  const bus: BusRow = {
    id: 'state',
    label: 'State',
    bus: changes.map((t) => {
      const st = codeName.get(codeAt(t));
      return { t, text: st?.name ?? codeAt(t), bad: !st };
    }),
  };
  const play = usePlayback(
    end,
    Array.from({ length: plan.cycles }, (_, k) => edgeTime(plan, k) + netlist.ffs[0].tcq),
  );
  const current = codeName.get(codeAt(play.time))?.id ?? null;
  const cycle = Math.min(plan.cycles - 1, Math.floor(play.time / plan.period));
  // The comparison reads values just before each edge, so its row moves on once the state does.
  const tcq = netlist.ffs[0].tcq;
  const row = rows.filter((r) => play.time >= edgeTime(plan, r.cycle) + tcq).length;
  const wave: (WaveRow | BusRow)[] = [
    { id: 'CLK', label: 'CLK', changes: sim.waves.CLK, kind: 'clock' },
    ...m.inputs.map((i): WaveRow => ({ id: i, label: i, changes: sim.waves[i], kind: 'input' })),
    ...(s.stateVars.length <= 4
      ? s.stateVars.map((q): WaveRow => ({ id: q, label: q, changes: sim.waves[q] }))
      : []),
    bus,
    ...m.outputs.map((o): WaveRow => ({ id: o, label: o, changes: sim.waves[o], kind: 'output' })),
  ];
  const mismatch = describeMismatch(m, run);

  return (
    <div className="stack">
      <div className="split">
        <Panel title="Diagram">
          <StateDiagram
            machine={m}
            current={current}
            label="State diagram, current state marked"
            maxWidth={560}
          />
        </Panel>
        <Panel title="Circuit against diagram">
          <p className={run.ok ? 'good' : 'bad'} role="status" data-testid="verify">
            {run.ok
              ? `✓ The circuit matches the diagram in all ${rows.length} cycles.`
              : `✗ ${mismatch}`}
          </p>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Cycle by cycle comparison"
          >
            <table>
              <thead>
                <tr>
                  <th>Cycle</th>
                  {nIn > 0 && <th>{m.inputs.join('')}</th>}
                  <th>Diagram</th>
                  <th>Circuit</th>
                  {m.outputs.length > 0 && <th>{m.outputs.join('')} (diagram / circuit)</th>}
                  <th>Match</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.cycle} className={r.cycle === row ? 'marked' : ''}>
                    <td>{r.cycle}</td>
                    {nIn > 0 && <td>{comboText(r.input, nIn)}</td>}
                    <td>{r.expected ? stateById(m, r.expected)!.name : 'any'}</td>
                    <td>{r.actual ? stateById(m, r.actual)!.name : r.actualCode}</td>
                    {m.outputs.length > 0 && (
                      <td>
                        {x(r.expectedOut)} / {r.actualOut}
                      </td>
                    )}
                    <td className={r.ok ? 'good' : 'bad'}>{r.ok ? '✓' : '✗'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Both are read just before each rising clock edge.</p>
        </Panel>
      </div>
      <Panel
        title="Timing diagram"
        actions={
          <ExportMenu
            name="fsm-waveform"
            svg={waveRef}
            extra={[
              {
                label: 'CSV data',
                file: 'fsm.csv',
                content: () =>
                  wavesToCsv(sim.waves, ['CLK', ...m.inputs, ...s.stateVars, ...m.outputs]),
              },
            ]}
          />
        }
      >
        {play.controls}
        <CycleGrid
          rows={m.inputs.map((name, i) => ({
            name,
            bits: inputs.map((k) => ((k >> (nIn - 1 - i)) & 1) as 0 | 1),
          }))}
          cycles={inputs.length}
          activeCycle={cycle}
          onCycles={(n) =>
            update('fsm', { inputs: Array.from({ length: n }, (_, i) => inputs[i] ?? 0) })
          }
          onChange={(name, bits: Bits) => {
            const bit = 1 << (nIn - 1 - m.inputs.indexOf(name));
            update('fsm', { inputs: inputs.map((k, i) => (bits[i] ? k | bit : k & ~bit)) });
          }}
        />
        <Waveform
          svgRef={waveRef}
          rows={wave}
          end={end}
          major={plan.period}
          cursor={play.time}
          onCursor={play.seek}
          label="State machine timing diagram"
        />
        {m.kind === 'mealy' && (
          <p className="hint">
            Mealy outputs can change as soon as an input does, not only at the clock edge. Read them
            just before the rising edge.
          </p>
        )}
      </Panel>
    </div>
  );
}
