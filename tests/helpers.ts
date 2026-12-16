import { funcFromExpr } from '../src/engine/boolean/func';
import { minimize } from '../src/engine/boolean/minimize';
import { parseExpr } from '../src/engine/boolean/parser';
import type { Form } from '../src/engine/boolean/types';
import { synthesize } from '../src/engine/netlist/synth';
import type { FlipFlop, Gate, Netlist } from '../src/engine/netlist/types';
import { DEFAULT_SIM } from '../src/engine/sim/simulate';

export const inertial = { ...DEFAULT_SIM, model: 'inertial' as const };

export const gate = (
  id: string,
  type: Gate['type'],
  inputs: string[],
  output: string,
  delay = 1,
): Gate => ({ id, type, inputs, output, delay });

export const comb = (inputs: string[], gates: Gate[], outputs = ['F']): Netlist => ({
  inputs,
  outputs,
  gates,
  ffs: [],
});

export const ff = (over: Partial<FlipFlop> = {}): FlipFlop => ({
  id: 'ff',
  type: 'D',
  edge: 'pos',
  clk: 'CLK',
  inputs: ['D'],
  q: 'Q',
  qn: "Q'",
  tcq: 1,
  init: 0,
  ...over,
});

export function minimalCircuit(expr: string, form: Form = 'SOP') {
  const f = funcFromExpr(parseExpr(expr));
  const { cover } = minimize(f, form);
  return { f, cover, net: synthesize([{ name: 'F', vars: f.vars, cover }]) };
}
