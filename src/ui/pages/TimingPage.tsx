import { useId, useRef, type Ref } from 'react';
import { analyzeTiming, type TimingParams, type TimingReport } from '../../engine/timing/setupHold';
import { useLab } from '../../state/store';
import { ExportMenu, Panel } from '../components/Panel';
import { usePlayback } from '../components/usePlayback';

interface Slider {
  key: keyof TimingParams;
  label: string;
  help: string;
  min: number;
  max: number;
}
const SLIDERS: Slider[] = [
  { key: 'period', label: 'Clock period', help: 'T_clk', min: 1, max: 40 },
  { key: 'skew', label: 'Clock skew', help: 't_skew, capture minus launch', min: -8, max: 8 },
  { key: 'tcqMax', label: 'Clock-to-Q, slowest', help: 't_cq,max', min: 0, max: 10 },
  { key: 'tcqMin', label: 'Clock-to-Q, fastest', help: 't_cq,min', min: 0, max: 10 },
  { key: 'logicMax', label: 'Logic, slowest path', help: 't_logic,max', min: 0, max: 25 },
  { key: 'logicMin', label: 'Logic, fastest path', help: 't_logic,min', min: 0, max: 25 },
  { key: 'setup', label: 'Setup time', help: 't_setup', min: 0, max: 8 },
  { key: 'hold', label: 'Hold time', help: 't_hold', min: 0, max: 8 },
];
const STEPS = 60;
const num = (v: number) => String(Math.round(v * 100) / 100);
const plus = (v: number) => (v < 0 ? `(${num(v)})` : num(v));

/** Applies one change and keeps every minimum at or below its maximum. */
function adjust(p: TimingParams, key: keyof TimingParams, v: number): TimingParams {
  const q = { ...p, [key]: v };
  if (key === 'tcqMin') q.tcqMax = Math.max(q.tcqMax, v);
  if (key === 'tcqMax') q.tcqMin = Math.min(q.tcqMin, v);
  if (key === 'logicMin') q.logicMax = Math.max(q.logicMax, v);
  if (key === 'logicMax') q.logicMin = Math.min(q.logicMin, v);
  return q;
}

export function TimingPage() {
  const { params: p, loadedFrom } = useLab((s) => s.doc.timing);
  const update = useLab((s) => s.update);
  const svgRef = useRef<SVGSVGElement>(null);
  const r = analyzeTiming(p);
  const play = usePlayback(STEPS, [], (t) => `${Math.round((t / STEPS) * 100)}%`);
  const set = (key: keyof TimingParams, v: number) => {
    if (Number.isFinite(v)) update('timing', { params: adjust(p, key, v) });
  };

  return (
    <div className="with-side">
      <aside className="side">
        <Panel title="Parameters (ns)" className="keep">
          {SLIDERS.map((s) => (
            <div className="slider" key={s.key}>
              <label htmlFor={`t-${s.key}`}>
                {s.label} <span className="muted">{s.help}</span>
              </label>
              <div className="row">
                <input
                  id={`t-${s.key}`}
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={0.5}
                  value={p[s.key]}
                  onChange={(e) => set(s.key, Number(e.target.value))}
                />
                <input
                  className="num"
                  type="number"
                  min={s.min}
                  max={s.max}
                  step={0.5}
                  aria-label={`${s.label} value`}
                  value={p[s.key]}
                  onChange={(e) =>
                    set(s.key, Math.max(s.min, Math.min(s.max * 4, Number(e.target.value))))
                  }
                />
              </div>
            </div>
          ))}
        </Panel>
      </aside>
      <div className="stack">
        <Panel title="Register-to-register path">
          <PathPicture p={p} />
          {loadedFrom && (
            <p className="hint">
              Logic delays come from the state machine&apos;s critical path: {loadedFrom}. One delay
              unit counts as 1 ns.
            </p>
          )}
          <p className="note-box">
            <b>Sign of skew:</b> t_skew = capture clock arrival − launch clock arrival. Positive
            skew means the capture clock is late. That gives data more time (helps setup), but the
            old data must also stay longer (hurts hold).
          </p>
        </Panel>
        <div className="split">
          <Check
            title="Setup check"
            ok={r.setupOk}
            slack={r.setupSlack}
            rule="T_clk ≥ t_cq,max + t_logic,max + t_setup − t_skew"
            numbers={`${num(p.period)} ≥ ${num(p.tcqMax)} + ${num(p.logicMax)} + ${num(p.setup)} − ${plus(p.skew)} = ${num(p.tcqMax + p.logicMax + p.setup - p.skew)}`}
            advice="The new data arrives too late. Slow the clock down or shorten the slowest path."
          >
            <p>
              Fastest clock:{' '}
              <b data-testid="fmax">
                {Number.isFinite(r.fMax) ? `${num(r.fMax)} MHz` : 'no limit'}
              </b>{' '}
              (period {num(r.minPeriod)} ns)
            </p>
          </Check>
          <Check
            title="Hold check"
            ok={r.holdOk}
            slack={r.holdSlack}
            rule="t_cq,min + t_logic,min ≥ t_hold + t_skew"
            numbers={`${num(p.tcqMin)} + ${num(p.logicMin)} = ${num(p.tcqMin + p.logicMin)} ≥ ${num(p.hold)} + ${plus(p.skew)} = ${num(p.hold + p.skew)}`}
            advice="The old data disappears too soon. A slower clock cannot fix this: add delay to the fastest path or reduce the skew."
          >
            <p className="muted">The clock period does not appear in this check.</p>
          </Check>
        </div>
        <Panel title="Timing diagram" actions={<ExportMenu name="clock-timing" svg={svgRef} />}>
          {play.controls}
          <TimingDiagram p={p} r={r} progress={play.time / STEPS} svgRef={svgRef} />
        </Panel>
      </div>
    </div>
  );
}

interface CheckProps {
  title: string;
  ok: boolean;
  slack: number;
  rule: string;
  numbers: string;
  advice: string;
  children: React.ReactNode;
}

function Check(c: CheckProps) {
  return (
    <Panel title={c.title} className={c.ok ? 'pass' : 'fail'}>
      <p className={c.ok ? 'good' : 'bad'} role="status">
        {c.ok ? '✓ Met' : '✗ Violated'}, slack {num(c.slack)} ns
      </p>
      <p className="formula">{c.rule}</p>
      <p className="formula">{c.numbers}</p>
      {!c.ok && <p>{c.advice}</p>}
      {c.children}
    </Panel>
  );
}

function PathPicture({ p }: { p: TimingParams }) {
  const ff = (x: number, title: string) => (
    <g transform={`translate(${x},20)`}>
      <rect className="gate-body" width={86} height={64} rx={3} />
      <text x={14} y={24}>
        D
      </text>
      <text x={72} y={24}>
        Q
      </text>
      <path className="stub" d="M0,42 l9,6 l-9,6" />
      <text x={43} y={-6}>
        {title}
      </text>
    </g>
  );
  return (
    <svg
      className="schematic"
      viewBox="0 0 640 130"
      style={{ maxWidth: 760 }}
      role="img"
      aria-label="Launch flip-flop, combinational logic and capture flip-flop"
    >
      {ff(70, 'Launch FF')}
      {ff(480, 'Capture FF')}
      <rect className="cloud" x={235} y={20} width={165} height={48} rx={24} />
      <text x={317} y={40}>
        Combinational logic
      </text>
      <text x={317} y={57}>
        {num(p.logicMin)} to {num(p.logicMax)} ns
      </text>
      <path className="stub" d="M156,40 H235 M400,40 H480 M20,40 H70 M566,40 H620" />
      <text x={196} y={32}>
        {num(p.tcqMin)}–{num(p.tcqMax)} ns
      </text>
      <path className="stub" d="M20,118 H455 M50,118 V68 H70 M455,118 V68 H480" />
      <text x={250} y={110}>
        skew {p.skew > 0 ? '+' : ''}
        {num(p.skew)} ns
      </text>
      <text x={30} y={110}>
        CLK
      </text>
    </svg>
  );
}

interface DiagramProps {
  p: TimingParams;
  r: TimingReport;
  progress: number;
  svgRef: Ref<SVGSVGElement>;
}

/** Both clocks, the data arrival window and the setup and hold windows on one time axis. */
function TimingDiagram({ p, r, progress, svgRef }: DiagramProps) {
  const hatch = useId();
  const t0 = Math.min(-2, p.skew - p.setup - 1);
  const t1 =
    Math.max(r.captureEdge + p.hold, r.dataLatest, p.period) + Math.max(3, p.period * 0.25);
  const W = 900;
  const G = 130;
  const x = (t: number) => G + ((t - t0) / (t1 - t0)) * (W - G - 16);
  const row = (i: number) => 34 + i * 52;
  const H = row(4) + 34;
  const now = t0 + progress * (t1 - t0);

  const clock = (offset: number, y: number) => {
    let d = `M${x(t0)},${y + 26}`;
    for (let k = -2; k < 4; k++) {
      const rise = k * p.period + offset;
      const fall = rise + p.period / 2;
      if (rise > t0 && rise < t1) d += ` H${x(rise)} V${y}`;
      if (fall > t0 && fall < t1) d += ` H${x(fall)} V${y + 26}`;
      if (k < 0 && rise <= t0 && fall > t0) d = `M${x(t0)},${y} H${x(fall)} V${y + 26}`;
    }
    return `${d} H${x(t1)}`;
  };
  /** A stretch of stable data, drawn as a bus. */
  const stable = (a: number, b: number, y: number, text: string) => {
    const [xa, xb] = [x(Math.max(a, t0)), x(Math.min(b, t1))];
    if (xb <= xa) return null;
    return (
      <g className="bus">
        <path d={`M${xa},${y + 13} l4,-13 H${xb - 4} l4,13 l-4,13 H${xa + 4} Z`} />
        {xb - xa > text.length * 7.5 && (
          <text x={(xa + xb) / 2} y={y + 17.5}>
            {text}
          </text>
        )}
      </g>
    );
  };
  const hatched = (a: number, b: number, y: number, text: string, bad: boolean) => {
    const [xa, xb] = [x(Math.max(a, t0)), x(Math.min(b, t1))];
    if (xb <= xa) return null;
    return (
      <g className={bad ? 'meta bad' : 'meta'}>
        <rect x={xa} y={y} width={xb - xa} height={26} fill={`url(#${hatch}${bad ? 'b' : ''})`} />
        {xb - xa > text.length * 7.5 && (
          <text x={(xa + xb) / 2} y={y + 17.5}>
            {text}
          </text>
        )}
      </g>
    );
  };
  const dataY = row(2);
  const next = p.period;
  const captured = r.captureEdge + p.tcqMax;
  const held = r.holdEdge + p.tcqMax;

  return (
    <svg
      ref={svgRef}
      className="clocking"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Clock timing diagram. Setup ${r.setupOk ? 'met' : 'violated'}, hold ${r.holdOk ? 'met' : 'violated'}.`}
    >
      <defs>
        {['', 'b'].map((k) => (
          <pattern
            key={k}
            id={hatch + k}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="7" height="7" fill={k ? '#f7d3d8' : '#e8ebef'} />
            <line y2="7" stroke={k ? '#c01227' : '#8d99a8'} strokeWidth="2" />
          </pattern>
        ))}
      </defs>
      {[
        ['Launch clock', 0],
        ['Capture clock', 1],
        ['Data at capture D', 2],
        ['Capture Q', 3],
      ].map(([name, i]) => (
        <text key={name} className="name" x={G - 12} y={row(i as number) + 18}>
          {name}
        </text>
      ))}

      <Window
        x1={x(r.captureEdge - p.setup)}
        x2={x(r.captureEdge)}
        y={row(1)}
        h={row(3) - row(1) - 14}
        ok={r.setupOk}
        name="setup"
      />
      <Window
        x1={x(r.holdEdge)}
        x2={x(r.holdEdge + p.hold)}
        y={row(1)}
        h={row(3) - row(1) - 14}
        ok={r.holdOk}
        name="hold"
      />

      <path className="trace clock" d={clock(0, row(0))} />
      <path className="trace" d={clock(p.skew, row(1))} />
      <path
        className="guide"
        d={`M${x(0)},${row(0)} V${row(3) + 30} M${x(r.captureEdge)},${row(1)} V${row(3) + 30}`}
      />

      {stable(t0, r.dataEarliest, dataY, 'old data')}
      {hatched(r.dataEarliest, r.dataLatest, dataY, 'changing', false)}
      {stable(r.dataLatest, next + r.dataEarliest, dataY, 'new data')}
      {hatched(
        Math.max(r.dataLatest, next + r.dataEarliest),
        next + r.dataLatest,
        dataY,
        'changing',
        false,
      )}

      {stable(t0, held, row(3), 'earlier')}
      {r.holdOk
        ? stable(held, captured, row(3), 'old data')
        : hatched(held, captured, row(3), 'X: hold violated', true)}
      {r.setupOk
        ? stable(captured, t1, row(3), 'new data')
        : hatched(captured, t1, row(3), 'X: setup violated', true)}

      {Array.from({ length: Math.floor(t1) - Math.ceil(t0) + 1 }, (_, i) => Math.ceil(t0) + i)
        .filter((t) => t % (t1 - t0 > 24 ? 5 : t1 - t0 > 12 ? 2 : 1) === 0)
        .map((t) => (
          <g key={t}>
            <path className="tick" d={`M${x(t)},${H - 34} v6`} />
            <text className="time" x={x(t)} y={H - 14}>
              {t}
            </text>
          </g>
        ))}
      {progress > 0 && (
        <>
          <rect
            className="future"
            x={x(now)}
            y={0}
            width={Math.max(0, W - x(now))}
            height={H - 36}
          />
          <g className="cursor">
            <path d={`M${x(now)},4 V${H - 36}`} />
          </g>
        </>
      )}
    </svg>
  );
}

function Window(w: { x1: number; x2: number; y: number; h: number; ok: boolean; name: string }) {
  return (
    <g className={`window ${w.ok ? '' : 'bad'}`}>
      <rect x={w.x1} y={w.y - 4} width={Math.max(1.5, w.x2 - w.x1)} height={w.h + 8} />
      <text x={(w.x1 + w.x2) / 2} y={w.y - 8}>
        {w.ok ? w.name : `✗ ${w.name}`}
      </text>
    </g>
  );
}
