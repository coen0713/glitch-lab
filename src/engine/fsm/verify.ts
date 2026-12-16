import type { Netlist } from '../netlist/types';
import { simulate, valueAt, type SimResult, type Stimulus } from '../sim/simulate';
import { clockedStimulus, edgeTime, type ClockPlan } from '../sim/stimulus';
import { safePeriod } from '../timing/criticalPath';
import { runFsm, stateById, type Fsm, type StateId } from './model';
import { CLOCK, type FsmSynthesis } from './synth';

export interface VerifyRow {
  cycle: number;
  input: number;
  /** Null once the diagram takes a don't-care transition and stops predicting anything. */
  expected: StateId | null;
  actualCode: string;
  actual: StateId | null;
  expectedOut: string;
  actualOut: string;
  ok: boolean;
}

export interface FsmRun {
  plan: ClockPlan;
  stimulus: Stimulus;
  sim: SimResult;
  rows: VerifyRow[];
  ok: boolean;
}

/** Splits input combinations into one bit sequence per input signal. */
export const splitInputs = (m: Pick<Fsm, 'inputs'>, inputs: number[]) =>
  Object.fromEntries(
    m.inputs.map((name, i) => [
      name,
      inputs.map((k) => ((k >> (m.inputs.length - 1 - i)) & 1) as 0 | 1),
    ]),
  );

/**
 * Runs the synthesized circuit through the event simulator and compares it with the diagram.
 * Both are read just before each rising edge, when every signal has settled.
 */
export function runAndVerify(
  m: Fsm,
  s: FsmSynthesis,
  inputs: number[],
  netlist: Netlist = s.netlist,
): FsmRun {
  const plan: ClockPlan = {
    clock: CLOCK,
    edge: 'pos',
    period: safePeriod(netlist),
    cycles: inputs.length,
  };
  const stimulus = clockedStimulus(plan, splitInputs(m, inputs));
  const sim = simulate(netlist, stimulus);
  const byCode = new Map(Object.entries(s.encoding).map(([id, code]) => [code, id]));
  const read = (nets: string[], t: number) => nets.map((n) => valueAt(sim.waves[n], t)).join('');
  const rows = runFsm(m, inputs).map((step, cycle): VerifyRow => {
    const t = edgeTime(plan, cycle) - 0.5;
    const actualCode = read(s.stateVars, t);
    const actualOut = read(m.outputs, t);
    const outOk = [...step.out].every((b, i) => b === '-' || b === actualOut[i]);
    const stateOk = step.state === null || actualCode === s.encoding[step.state];
    return {
      cycle,
      input: step.input,
      expected: step.state,
      actualCode,
      actual: byCode.get(actualCode) ?? null,
      expectedOut: step.out,
      actualOut,
      ok: outOk && stateOk,
    };
  });
  return { plan, stimulus, sim, rows, ok: rows.every((r) => r.ok) };
}

/** Plain-language result for the verification panel. */
export function describeMismatch(m: Fsm, run: FsmRun): string | null {
  const r = run.rows.find((x) => !x.ok);
  if (!r) return null;
  const want = r.expected ? stateById(m, r.expected)!.name : 'any state';
  const got = r.actual ? stateById(m, r.actual)!.name : `unused code ${r.actualCode}`;
  return `Cycle ${r.cycle}: expected ${want} with output ${r.expectedOut || 'none'}, but the circuit is in ${got} with output ${r.actualOut || 'none'}.`;
}
