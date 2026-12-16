import { driverMap, settle } from '../netlist/analyze';
import {
  FF_PINS,
  isConst,
  nextQ,
  type Gate,
  type Logic,
  type NetId,
  type Netlist,
} from '../netlist/types';
import { fsmFromTable, type Fsm } from './model';

export const MAX_ANALYZE = { ffs: 4, inputs: 3 };

export interface CircuitAnalysis {
  /** One equation per flip-flop input and output, as drawn. */
  equations: { name: string; text: string }[];
  fsm: Fsm;
}

/** The expression a net carries, in terms of inputs and flip-flop outputs. */
function netText(n: Netlist, net: NetId): string {
  const drivers = driverMap(n);
  const rank = { const: 4, var: 4, not: 4, and: 3, xor: 2, or: 1 } as const;
  type Text = { text: string; rank: number };
  const wrap = (t: Text, min: number) => (t.rank < min ? `(${t.text})` : t.text);
  const invert = (t: Text): Text =>
    // Q'' reads badly, so cancel a trailing complement on a plain signal.
    /^\w+'$/.test(t.text)
      ? { text: t.text.slice(0, -1), rank: rank.var }
      : { text: `${wrap(t, 4)}'`, rank: rank.not };
  const walk = (x: NetId): Text => {
    const g: Gate | undefined = drivers.get(x);
    if (!g) return { text: x, rank: rank.var };
    const args = g.inputs.map(walk);
    if (g.type === 'BUF') return args[0];
    if (g.type === 'NOT') return invert(args[0]);
    const op = g.type.replace('NAND', 'AND').replace('XNOR', 'XOR').replace(/^NOR/, 'OR');
    const r = op === 'AND' ? rank.and : op === 'OR' ? rank.or : rank.xor;
    const sep = op === 'AND' ? '·' : op === 'OR' ? ' + ' : ' ⊕ ';
    const t = { text: args.map((a) => wrap(a, r)).join(sep), rank: r };
    return op === g.type ? t : invert(t);
  };
  return walk(net).text;
}

/**
 * Circuit to state diagram: write the equations, evaluate them for every state and input, then
 * read off the table. The machine is Mealy when any output depends directly on an input.
 */
export function analyzeCircuit(n: Netlist): CircuitAnalysis {
  const inputs = n.inputs.filter((i) => !n.ffs.some((f) => f.clk === i));
  const qs = n.ffs.map((f) => f.q);
  const equations = [
    ...n.ffs.flatMap((f) =>
      f.inputs.map((net, i) => ({ name: `${FF_PINS[f.type][i]}(${f.q})`, text: netText(n, net) })),
    ),
    ...n.outputs.map((o) => ({ name: o, text: netText(n, o) })),
  ];
  const bits = (v: number, count: number) =>
    Array.from({ length: count }, (_, i) => ((v >> (count - 1 - i)) & 1) as 0 | 1);
  const digit = (v: Logic) => (v === 'X' ? '-' : String(v));

  const table = Array.from({ length: 1 << qs.length }, (_, s) =>
    Array.from({ length: 1 << inputs.length }, (_, k) => {
      const env: Record<NetId, Logic> = {};
      bits(s, qs.length).forEach((v, i) => {
        env[qs[i]] = v;
        const { qn } = n.ffs[i];
        if (qn) env[qn] = v ? 0 : 1;
      });
      bits(k, inputs.length).forEach((v, i) => (env[inputs[i]] = v));
      const v = settle(n, env);
      const read = (net: NetId): Logic => (isConst(net) ? (net === '1' ? 1 : 0) : (v[net] ?? 'X'));
      return {
        next: n.ffs.map((f) => digit(nextQ(f.type, f.inputs.map(read), read(f.q)))).join(''),
        out: n.outputs.map((o) => digit(read(o))).join(''),
      };
    }),
  );
  const moore = table.every((row) => row.every((e) => e.out === row[0].out));
  const init = n.ffs.map((f) => f.init).join('');
  const codes = table.map((_, s) => bits(s, qs.length).join(''));
  // fsmFromTable takes the first row as the reset state.
  const order = [init, ...codes.filter((c) => c !== init)];
  const rows = Object.fromEntries(
    order.map((code) => {
      const row = table[parseInt(code, 2)];
      return [
        // A prefix keeps JavaScript from sorting numeric-looking keys.
        `#${code}`,
        {
          out: row[0].out,
          next: row.map((e) => (e.next.includes('-') ? '-' : `#${e.next}`)),
          outs: row.map((e) => e.out),
        },
      ];
    }),
  );
  const raw = fsmFromTable(moore ? 'moore' : 'mealy', inputs, n.outputs, rows);
  const fsm = { ...raw, states: raw.states.map((s) => ({ ...s, name: s.name.slice(1) })) };
  return { equations, fsm };
}
