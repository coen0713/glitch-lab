import { parseExpr } from '../engine/boolean/parser';
import type { Cell } from '../engine/boolean/types';
import { comboCount, MAX_STATES, type Fsm } from '../engine/fsm/model';
import type { Circuit, CircuitNode, NodeType } from '../engine/netlist/circuit';
import { FF_TYPES, GATE_TYPES } from '../engine/netlist/types';
import { PROBLEM_KINDS } from '../engine/problems/problems';
import type { Stimulus } from '../engine/sim/simulate';
import type { Bits, LabDoc } from './store';

/**
 * Links and files can be edited or damaged, so every field is checked before it reaches the app.
 * Each reader returns a clean copy and throws when a value does not fit.
 */
type Reader<T> = (v: unknown) => T;

const fail = (): never => {
  throw new Error('This Glitch Lab file or link has values the app cannot use.');
};
const num =
  (min: number, max: number, whole = true): Reader<number> =>
  (v) =>
    typeof v === 'number' && v >= min && v <= max && (!whole || Number.isInteger(v)) ? v : fail();
const str =
  (pattern: RegExp): Reader<string> =>
  (v) =>
    typeof v === 'string' && pattern.test(v) ? v : fail();
const bool: Reader<boolean> = (v) => (typeof v === 'boolean' ? v : fail());
const oneOf =
  <T>(...options: readonly T[]): Reader<T> =>
  (v) =>
    options.includes(v as T) ? (v as T) : fail();
const list =
  <T>(item: Reader<T>, min = 0, max = 500): Reader<T[]> =>
  (v) =>
    Array.isArray(v) && v.length >= min && v.length <= max ? v.map(item) : fail();
const obj =
  <T extends object>(fields: { [K in keyof T]-?: Reader<T[K]> }): Reader<T> =>
  (v) => {
    if (typeof v !== 'object' || v === null) return fail();
    const keys = Object.keys(fields) as (keyof T)[];
    return Object.fromEntries(
      keys.map((k) => [k, fields[k]((v as Record<keyof T, unknown>)[k])]),
    ) as T;
  };
const record =
  <T>(item: Reader<T>): Reader<Record<string, T>> =>
  (v) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail();
    const entries = Object.entries(v);
    if (entries.length > 500) return fail();
    return Object.fromEntries(entries.map(([k, x]) => [text(k), item(x)]));
  };
const must = (ok: boolean) => ok || fail();

const text = str(/^[^<>]{0,400}$/);
const name = str(/^[A-Za-z0-9_]{1,12}$/);
const bit = oneOf<0 | 1>(0, 1);
const bits: Reader<Bits> = list(bit, 1, 64);
const delay = num(0, 50);
const delays = record(delay);

const func = (v: unknown) => {
  const f = obj<LabDoc['logic']['func']>({
    vars: list(str(/^[A-Z]$/), 0, 6),
    cells: list(oneOf<Cell>(0, 1, 'X'), 1, 64),
  })(v);
  must(new Set(f.vars).size === f.vars.length && f.cells.length === 1 << f.vars.length);
  return f;
};
const expression: Reader<string> = (v) => {
  const t = text(v);
  parseExpr(t);
  return t;
};

const stimulus: Reader<Stimulus> = obj<Stimulus>({
  initial: record(bit),
  changes: list(obj<Stimulus['changes'][number]>({ t: num(0, 5000), net: name, v: bit }), 0, 200),
});

const NODE_TYPES: NodeType[] = [
  'IN',
  'OUT',
  'CONST0',
  'CONST1',
  ...GATE_TYPES,
  ...FF_TYPES.map((t) => `FF_${t}` as const),
];
const circuit: Reader<Circuit> = (v) => {
  const c = obj<Circuit>({
    nodes: list(
      obj<CircuitNode>({
        id: name,
        type: oneOf(...NODE_TYPES),
        x: num(0, 8000, false),
        y: num(0, 8000, false),
        label: text,
        pins: num(0, 8),
        delay,
      }),
      0,
      150,
    ),
    wires: list(
      obj<Circuit['wires'][number]>({ from: name, fromPin: num(0, 1), to: name, toPin: num(0, 7) }),
    ),
  })(v);
  const ids = new Set(c.nodes.map((n) => n.id));
  must(ids.size === c.nodes.length && c.wires.every((w) => ids.has(w.from) && ids.has(w.to)));
  return c;
};

const machine: Reader<Fsm> = (v) => {
  const signals = list(name, 0, 2);
  const out = str(/^[01-]{0,2}$/);
  type S = Fsm['states'][number];
  const to: Reader<S['next'][number]['to']> = (x) => (x === null || x === '-' ? x : name(x));
  const m = obj<Fsm>({
    kind: oneOf('moore', 'mealy'),
    inputs: signals,
    outputs: signals,
    reset: name,
    states: list(
      obj<S>({
        id: name,
        name,
        x: num(0, 8000, false),
        y: num(0, 8000, false),
        out,
        next: list(obj<S['next'][number]>({ to, out }), 1, 4),
      }),
      1,
      MAX_STATES,
    ),
  })(v);
  const ids = new Set(m.states.map((s) => s.id));
  must(ids.size === m.states.length && ids.has(m.reset));
  for (const s of m.states) {
    must(s.next.length === comboCount(m) && s.out.length === m.outputs.length);
    for (const e of s.next)
      must((e.to === null || e.to === '-' || ids.has(e.to)) && e.out.length === m.outputs.length);
  }
  return m;
};

const time = num(0, 200, false);

export const readDoc: Reader<LabDoc> = obj<LabDoc>({
  tab: oneOf('logic', 'hazards', 'sequential', 'practice'),
  logic: obj<LabDoc['logic']>({
    func,
    exprText: expression,
    form: oneOf('SOP', 'POS'),
    style: oneOf('basic', 'uniform'),
    swapAxes: bool,
    choice: num(0, 100_000),
  }),
  hazards: obj<LabDoc['hazards']>({
    source: oneOf('minimal', 'typed', 'custom'),
    model: oneOf('transport', 'inertial'),
    wireDelay: delay,
    delays,
    stimulus,
    fixed: bool,
    circuit,
  }),
  seqTab: oneOf('flipflops', 'counters', 'machines', 'timing', 'analysis'),
  flipflop: (v) => {
    const f = obj<LabDoc['flipflop']>({
      type: oneOf(...FF_TYPES),
      edge: oneOf('pos', 'neg'),
      asyncControls: bool,
      sequences: record(bits),
    })(v);
    for (const pin of ['D', 'T', 'J', 'K', 'S', 'R', "PRE'", "CLR'"]) must(pin in f.sequences);
    return f;
  },
  counter: obj<LabDoc['counter']>({
    spec: obj<LabDoc['counter']['spec']>({
      bits: num(1, 4),
      modulus: num(0, 100),
      direction: oneOf('up', 'down', 'updown'),
      ff: oneOf('T', 'JK', 'D'),
      style: oneOf('sync', 'ripple'),
    }),
    up: bits,
  }),
  fsm: obj<LabDoc['fsm']>({
    machine,
    useReduced: bool,
    ff: oneOf(...FF_TYPES),
    encoding: oneOf('binary', 'gray', 'onehot', 'custom'),
    custom: record(str(/^[01]{0,4}$/)),
    inputs: list(num(0, 3), 1, 64),
    delays,
  }),
  timing: obj<LabDoc['timing']>({
    params: obj<LabDoc['timing']['params']>({
      tcqMin: time,
      tcqMax: time,
      logicMin: time,
      logicMax: time,
      setup: time,
      hold: time,
      period: num(0.5, 400, false),
      skew: num(-100, 100, false),
    }),
    loadedFrom: (v) => (v === null ? null : text(v)),
  }),
  analysis: obj<LabDoc['analysis']>({ circuit }),
  practice: obj<LabDoc['practice']>({ kind: oneOf(...PROBLEM_KINDS), seed: num(0, 999_999_999) }),
});
