import { useMemo, useRef } from 'react';
import { wavesToCsv } from '../../engine/export/csv';
import {
  buildCounter,
  counterProblem,
  countWave,
  type CounterSpec,
} from '../../engine/fsm/counter';
import { simulate, valueAt } from '../../engine/sim/simulate';
import { clockedStimulus, edgeTime, type ClockPlan } from '../../engine/sim/stimulus';
import { safePeriod } from '../../engine/timing/criticalPath';
import { useLab } from '../../state/store';
import { CycleGrid } from '../components/CycleGrid';
import { Choice } from '../components/Field';
import { ExportMenu, Panel } from '../components/Panel';
import { Schematic } from '../components/Schematic';
import { usePlayback } from '../components/usePlayback';
import { Waveform, type BusRow, type WaveRow } from '../components/Waveform';
import { verilogExports } from '../exports';

export function CounterPage() {
  const { spec, up } = useLab((s) => s.doc.counter);
  const update = useLab((s) => s.update);
  const set = (patch: Partial<CounterSpec>) => update('counter', { spec: { ...spec, ...patch } });
  const problem = counterProblem(spec);
  return (
    <div className="stack">
      <Panel title="Counter">
        <div className="row wide">
          <label>
            Bits{' '}
            <select
              value={spec.bits}
              onChange={(e) => {
                const bits = Number(e.target.value);
                set({ bits, modulus: 1 << bits });
              }}
            >
              {[1, 2, 3, 4].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            Modulus{' '}
            <input
              className="num"
              type="number"
              min={2}
              max={1 << spec.bits}
              value={spec.modulus}
              onChange={(e) => set({ modulus: Math.round(Number(e.target.value)) })}
            />
          </label>
          <Choice
            label="Direction"
            value={spec.direction}
            options={[
              ['up', 'Up'],
              ['down', 'Down'],
              ['updown', 'Up/down'],
            ]}
            onChange={(direction) => set({ direction })}
          />
          <Choice
            label="Flip-flop type"
            value={spec.ff}
            options={[
              ['T', 'T'],
              ['JK', 'JK'],
              ['D', 'D'],
            ]}
            onChange={(ff) => set({ ff })}
          />
          <Choice
            label="Clocking"
            value={spec.style}
            options={[
              ['sync', 'Synchronous'],
              ['ripple', 'Ripple'],
            ]}
            onChange={(style) => set({ style })}
          />
        </div>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
      </Panel>
      {!problem && <CounterRun spec={spec} up={up} />}
    </div>
  );
}

function CounterRun({ spec, up }: { spec: CounterSpec; up: (0 | 1)[] }) {
  const update = useLab((s) => s.update);
  const schematicRef = useRef<SVGSVGElement>(null);
  const waveRef = useRef<SVGSVGElement>(null);
  const cycles = up.length;
  const ripple = spec.style === 'ripple';

  const run = useMemo(() => {
    const netlist = buildCounter(spec);
    const bits = netlist.ffs.map((f) => f.q);
    const period = Math.max(safePeriod(netlist), 2 * (bits.length + 2));
    const plan: ClockPlan = { clock: 'CLK', edge: netlist.ffs[0].edge, period, cycles: up.length };
    const res = simulate(
      netlist,
      clockedStimulus(plan, spec.direction === 'updown' ? { U: up } : {}),
    );
    const end = up.length * period;
    return { netlist, bits, plan, res, end, count: countWave(res.waves, bits, plan, end) };
  }, [spec, up]);
  const { netlist, bits, plan, res, end, count } = run;

  const play = usePlayback(
    end,
    count.map((c) => c.t),
  );
  const values = Object.fromEntries(
    Object.entries(res.waves).map(([n, w]) => [n, valueAt(w, play.time)]),
  );
  const rows: (WaveRow | BusRow)[] = [
    { id: 'CLK', label: 'CLK', changes: res.waves.CLK, kind: 'clock' },
    ...(spec.direction === 'updown'
      ? [{ id: 'U', label: 'U', changes: res.waves.U, kind: 'input' as const }]
      : []),
    ...(res.waves["CLR'"] ? [{ id: "CLR'", label: "CLR'", changes: res.waves["CLR'"] }] : []),
    ...[...bits]
      .reverse()
      .map((b): WaveRow => ({ id: b, label: b, changes: res.waves[b], kind: 'output' })),
    { id: 'count', label: 'Count', bus: count },
  ];
  const wrong = count.filter((c) => c.bad).length;
  // How long after each clock edge the last flip-flop is still moving.
  const settling = Array.from({ length: cycles }, (_, k) => {
    const from = edgeTime(plan, k);
    const moves = bits.flatMap((b) =>
      res.waves[b].filter((c) => c.t > from && c.t < from + plan.period).map((c) => c.t - from),
    );
    return Math.max(0, ...moves);
  });

  return (
    <>
      <Panel
        title="Circuit"
        actions={
          <ExportMenu
            name="counter"
            svg={schematicRef}
            extra={verilogExports(netlist, 'counter')}
          />
        }
      >
        <Schematic
          svgRef={schematicRef}
          netlist={netlist}
          values={values}
          label="Counter circuit"
          maxScale={1.1}
        />
        <p className="hint">
          Flip-flop outputs on the right come back as the purple terminals on the left.
          {ripple
            ? ' Each flip-flop is clocked by the one before it (see "clk" under each symbol).'
            : ' Every flip-flop shares one clock.'}
        </p>
      </Panel>
      <Panel
        title="Timing diagram"
        actions={
          <ExportMenu
            name="counter-waveform"
            svg={waveRef}
            extra={[
              {
                label: 'CSV data',
                file: 'counter.csv',
                content: () => wavesToCsv(res.waves, ['CLK', ...bits]),
              },
            ]}
          />
        }
      >
        {play.controls}
        {spec.direction === 'updown' ? (
          <CycleGrid
            rows={[{ name: 'U', bits: up }]}
            cycles={cycles}
            activeCycle={Math.min(cycles - 1, Math.floor(play.time / plan.period))}
            onChange={(_, b) => update('counter', { up: b })}
            onCycles={(n) =>
              update('counter', { up: Array.from({ length: n }, (_, i) => up[i] ?? 1) })
            }
          />
        ) : (
          <label className="row">
            Clock cycles
            <input
              className="num"
              type="number"
              min={2}
              max={32}
              value={cycles}
              onChange={(e) => {
                const n = Math.max(2, Math.min(32, Number(e.target.value) || 2));
                update('counter', { up: Array.from({ length: n }, (_, i) => up[i] ?? 1) });
              }}
            />
          </label>
        )}
        <Waveform
          svgRef={waveRef}
          rows={rows}
          end={end}
          major={plan.period}
          cursor={play.time}
          onCursor={play.seek}
          label="Counter timing diagram"
        />
        {ripple ? (
          <p className="note-box">
            A change ripples from one flip-flop to the next, so the last bit can settle{' '}
            <b>{Math.max(...settling)} units</b> after the clock edge (1 per stage
            {res.waves["CLR'"] ? ', plus the clear path' : ''}). Until then the count is wrong:{' '}
            {wrong} transient {wrong === 1 ? 'value is' : 'values are'} marked in red.
          </p>
        ) : (
          <p className="hint">
            All flip-flops change together, 1 unit after the clock edge, so there are no wrong
            counts in between.
          </p>
        )}
      </Panel>
    </>
  );
}
