/**
 * Register-to-register timing.
 *
 * Skew is (arrival time of the clock at the capture flip-flop) minus (arrival time at the launch
 * flip-flop). Positive skew means the capture clock is late: it helps setup and hurts hold.
 */
export interface TimingParams {
  tcqMin: number;
  tcqMax: number;
  logicMin: number;
  logicMax: number;
  setup: number;
  hold: number;
  period: number;
  skew: number;
}

export interface TimingReport {
  /** Period minus the smallest period that works. Negative means a setup violation. */
  setupSlack: number;
  /** Negative means a hold violation. No clock period can fix it. */
  holdSlack: number;
  minPeriod: number;
  /** In MHz when times are in nanoseconds. Infinity when the path needs no time at all. */
  fMax: number;
  /** When the data at the capture flip-flop starts and stops changing after a launch edge at 0. */
  dataEarliest: number;
  dataLatest: number;
  /** Capture edge that should take the new data, and the edge that must still see the old data. */
  captureEdge: number;
  holdEdge: number;
  setupOk: boolean;
  holdOk: boolean;
}

/** Removes binary floating-point noise such as 0.30000000000000004, and turns -0 into 0. */
const tidy = (v: number) => (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 + 0 : v);

export function analyzeTiming(p: TimingParams): TimingReport {
  const minPeriod = tidy(Math.max(0, p.tcqMax + p.logicMax + p.setup - p.skew));
  const setupSlack = tidy(p.period - (p.tcqMax + p.logicMax + p.setup - p.skew));
  const holdSlack = tidy(p.tcqMin + p.logicMin - (p.hold + p.skew));
  return {
    setupSlack,
    holdSlack,
    minPeriod,
    fMax: minPeriod > 0 ? 1000 / minPeriod : Infinity,
    dataEarliest: tidy(p.tcqMin + p.logicMin),
    dataLatest: tidy(p.tcqMax + p.logicMax),
    captureEdge: tidy(p.period + p.skew),
    holdEdge: p.skew,
    setupOk: setupSlack >= 0,
    holdOk: holdSlack >= 0,
  };
}
