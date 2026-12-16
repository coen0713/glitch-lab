import { useMemo, useRef } from 'react';
import { wavesToCsv } from '../../engine/export/csv';
import { excitation } from '../../engine/fsm/encode';
import {
  FF_PINS,
  FF_TYPES,
  nextQ,
  type FFType,
  type Logic,
  type Netlist,
} from '../../engine/netlist/types';
import { simulate, valueAt } from '../../engine/sim/simulate';
import { clockedStimulus, type ClockPlan } from '../../engine/sim/stimulus';
import { useLab } from '../../state/store';
import { CycleGrid } from '../components/CycleGrid';
import { Choice } from '../components/Field';
import { ExportMenu, Panel } from '../components/Panel';
import { Schematic } from '../components/Schematic';
import { usePlayback } from '../components/usePlayback';
import { Waveform, type WaveRow } from '../components/Waveform';
import { verilogExports } from '../exports';

const PERIOD = 6;
const SUMMARY: Record<FFType, string> = {
  D: 'Q takes the value of D at each active edge.',
  T: 'T = 1 toggles Q at the active edge. T = 0 holds it.',
  JK: 'J sets, K resets, and both together toggle.',
  SR: 'S sets and R resets. S = R = 1 is forbidden, so Q becomes unknown (X).',
};
const EQUATION: Record<FFType, string> = {
  D: 'Q⁺ = D',
  T: 'Q⁺ = T ⊕ Q',
  JK: "Q⁺ = JQ' + K'Q",
  SR: "Q⁺ = S + R'Q  (with SR = 0)",
};

export function FlipFlopPage() {
  const doc = useLab((s) => s.doc.flipflop);
  const update = useLab((s) => s.update);
  const waveRef = useRef<SVGSVGElement>(null);
  const pins = FF_PINS[doc.type];
  const controls = doc.asyncControls ? ["PRE'", "CLR'"] : [];
  const inputs = [...pins, ...controls];
  const cycles = doc.sequences[pins[0]].length;

  const { netlist, plan, res } = useMemo(() => {
    const names = [...FF_PINS[doc.type], ...(doc.asyncControls ? ["PRE'", "CLR'"] : [])];
    const netlist: Netlist = {
      inputs: ['CLK', ...names],
      outputs: ['Q'],
      gates: [],
      ffs: [
        {
          id: 'ff',
          type: doc.type,
          edge: doc.edge,
          clk: 'CLK',
          inputs: FF_PINS[doc.type],
          q: 'Q',
          qn: "Q'",
          presetN: doc.asyncControls ? "PRE'" : undefined,
          clearN: doc.asyncControls ? "CLR'" : undefined,
          tcq: 1,
          init: 0,
        },
      ],
    };
    const n = doc.sequences[names[0]].length;
    const plan: ClockPlan = { clock: 'CLK', edge: doc.edge, period: PERIOD, cycles: n };
    const seq = Object.fromEntries(names.map((i) => [i, doc.sequences[i]]));
    return { netlist, plan, res: simulate(netlist, clockedStimulus(plan, seq)) };
  }, [doc]);

  const end = cycles * plan.period;
  const events = [...new Set(Object.values(res.waves).flatMap((w) => w.map((c) => c.t)))].sort(
    (a, b) => a - b,
  );
  const play = usePlayback(end, events);
  const values = Object.fromEntries(
    Object.entries(res.waves).map(([n, w]) => [n, valueAt(w, play.time)]),
  );
  const rows: WaveRow[] = [
    {
      id: 'CLK',
      label: doc.edge === 'pos' ? 'CLK ↑' : 'CLK ↓',
      changes: res.waves.CLK,
      kind: 'clock',
    },
    ...inputs.map((i): WaveRow => ({ id: i, label: i, changes: res.waves[i], kind: 'input' })),
    { id: 'Q', label: 'Q', changes: res.waves.Q, kind: 'output' },
    { id: "Q'", label: "Q'", changes: res.waves["Q'"], kind: 'output' },
  ];
  const now = pins.map((p) => values[p]);

  const setCycles = (n: number) =>
    update('flipflop', {
      sequences: Object.fromEntries(
        Object.entries(doc.sequences).map(([k, v]) => [
          k,
          Array.from({ length: n }, (_, i) => v[i] ?? (k.endsWith("'") ? 1 : 0)),
        ]),
      ),
    });

  return (
    <div className="with-side right">
      <div className="stack">
        <Panel
          title={`${doc.type} flip-flop`}
          actions={
            <>
              <Choice
                label="Flip-flop type"
                value={doc.type}
                options={FF_TYPES.map((t) => [t, t] as const)}
                onChange={(type) => update('flipflop', { type })}
              />
              <Choice
                label="Active edge"
                value={doc.edge}
                options={[
                  ['pos', 'Rising edge'],
                  ['neg', 'Falling edge'],
                ]}
                onChange={(edge) => update('flipflop', { edge })}
              />
              <label>
                <input
                  type="checkbox"
                  checked={doc.asyncControls}
                  onChange={(e) => update('flipflop', { asyncControls: e.target.checked })}
                />{' '}
                Preset and clear
              </label>
            </>
          }
        >
          <p>{SUMMARY[doc.type]}</p>
          <CycleGrid
            rows={inputs.map((name) => ({ name, bits: doc.sequences[name] }))}
            cycles={cycles}
            activeCycle={Math.min(cycles - 1, Math.floor(play.time / plan.period))}
            onCycles={setCycles}
            onChange={(name, bits) =>
              update('flipflop', { sequences: { ...doc.sequences, [name]: bits } })
            }
          />
          {doc.asyncControls && (
            <p className="hint">
              PRE&apos; and CLR&apos; are active low and ignore the clock: 0 acts at once. Both at 0
              is forbidden.
            </p>
          )}
        </Panel>
        <Panel
          title="Timing diagram"
          actions={
            <ExportMenu
              name="flipflop"
              svg={waveRef}
              extra={[
                {
                  label: 'CSV data',
                  file: 'flipflop.csv',
                  content: () =>
                    wavesToCsv(
                      res.waves,
                      rows.map((r) => r.id),
                    ),
                },
                ...verilogExports(netlist, 'flipflop'),
              ]}
            />
          }
        >
          {play.controls}
          <Waveform
            svgRef={waveRef}
            rows={rows}
            end={end}
            major={plan.period}
            cursor={play.time}
            onCursor={play.seek}
            label="Flip-flop timing diagram"
          />
          <p className="hint">
            Inputs change half a cycle before the active edge. Q changes 1 unit after it
            (clock-to-Q).
          </p>
        </Panel>
      </div>
      <aside className="side">
        <Panel title="Symbol">
          <Schematic netlist={netlist} values={values} label="Flip-flop symbol" maxScale={1.2} />
        </Panel>
        <Panel title="Characteristic table">
          <p className="formula">{EQUATION[doc.type]}</p>
          <table>
            <thead>
              <tr>
                {pins.map((p) => (
                  <th key={p}>{p}</th>
                ))}
                <th>Q⁺</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 1 << pins.length }, (_, m) => {
                const v = pins.map((_, i) => ((m >> (pins.length - 1 - i)) & 1) as Logic);
                const [a, b] = [nextQ(doc.type, v, 0), nextQ(doc.type, v, 1)];
                const text = a === b ? String(a) : a === 0 ? 'Q' : "Q'";
                return (
                  <tr key={m} className={v.every((x, i) => x === now[i]) ? 'marked' : ''}>
                    {v.map((x, i) => (
                      <td key={i}>{x}</td>
                    ))}
                    <td>{text === 'X' ? 'X (forbidden)' : text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <Panel title="Excitation table">
          <p className="hint">
            What the inputs must be to move Q to Q⁺. X means either value works.
          </p>
          <table>
            <thead>
              <tr>
                <th>Q</th>
                <th>Q⁺</th>
                {pins.map((p) => (
                  <th key={p}>{p}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {([0, 1, 2, 3] as const).map((m) => {
                const [q, n] = [(m >> 1) as 0 | 1, (m & 1) as 0 | 1];
                return (
                  <tr key={m}>
                    <td>{q}</td>
                    <td>{n}</td>
                    {excitation(doc.type, q, n).map((c, i) => (
                      <td key={i}>{c}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      </aside>
    </div>
  );
}
