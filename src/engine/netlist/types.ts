/** Logic value during simulation. 'X' means unknown. */
export type Logic = 0 | 1 | 'X';
export type NetId = string;

export const GATE_TYPES = ['NOT', 'BUF', 'AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'] as const;
export type GateType = (typeof GATE_TYPES)[number];

export interface Gate {
  id: string;
  type: GateType;
  inputs: NetId[];
  output: NetId;
  /** Propagation delay in whole time units. */
  delay: number;
}

export const FF_TYPES = ['D', 'T', 'JK', 'SR'] as const;
export type FFType = (typeof FF_TYPES)[number];

/** Names of the synchronous input pins of each flip-flop type, in drawing order. */
export const FF_PINS: Record<FFType, string[]> = {
  D: ['D'],
  T: ['T'],
  JK: ['J', 'K'],
  SR: ['S', 'R'],
};

export interface FlipFlop {
  id: string;
  type: FFType;
  edge: 'pos' | 'neg';
  clk: NetId;
  /** One net per entry of FF_PINS[type]. */
  inputs: NetId[];
  q: NetId;
  qn?: NetId;
  /** Active-low asynchronous controls. */
  presetN?: NetId;
  clearN?: NetId;
  /** Clock-to-Q delay. */
  tcq: number;
  init: 0 | 1;
}

/** The nets '0' and '1' are constants and need no driver. */
export interface Netlist {
  inputs: NetId[];
  outputs: NetId[];
  gates: Gate[];
  ffs: FlipFlop[];
}

export const isConst = (n: NetId): n is '0' | '1' => n === '0' || n === '1';

export function evalGate(type: GateType, inputs: Logic[]): Logic {
  const not = (v: Logic): Logic => (v === 'X' ? 'X' : v ? 0 : 1);
  const and = (): Logic => (inputs.includes(0) ? 0 : inputs.includes('X') ? 'X' : 1);
  const or = (): Logic => (inputs.includes(1) ? 1 : inputs.includes('X') ? 'X' : 0);
  const xor = (): Logic =>
    inputs.includes('X') ? 'X' : ((inputs.filter((v) => v === 1).length % 2) as 0 | 1);
  switch (type) {
    case 'BUF':
      return inputs[0] ?? 'X';
    case 'NOT':
      return not(inputs[0] ?? 'X');
    case 'AND':
      return and();
    case 'NAND':
      return not(and());
    case 'OR':
      return or();
    case 'NOR':
      return not(or());
    case 'XOR':
      return xor();
    case 'XNOR':
      return not(xor());
  }
}

/** Next state on an active clock edge. SR with S = R = 1 is forbidden and gives X. */
export function nextQ(type: FFType, inputs: Logic[], q: Logic): Logic {
  const [a, b] = inputs;
  if (type === 'D') return a;
  if (type === 'T') return a === 0 ? q : a === 'X' || q === 'X' ? 'X' : q ? 0 : 1;
  if (a === 0 && b === 0) return q;
  if (a === 1 && b === 0) return 1;
  if (a === 0 && b === 1) return 0;
  if (a === 1 && b === 1 && type === 'JK') return q === 'X' ? 'X' : q ? 0 : 1;
  return 'X';
}
