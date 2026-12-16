import { cubeLiterals, formatCube, literalText } from '../boolean/cube';
import type { Cover } from '../boolean/types';
import type { Expr } from '../boolean/parser';
import type { Gate, GateType, NetId, Netlist } from './types';

/** 'basic' is AND-OR for SOP and OR-AND for POS. 'uniform' is NAND-NAND or NOR-NOR. */
export type GateStyle = 'basic' | 'uniform';

export interface SynthOutput {
  name: NetId;
  vars: string[];
  cover: Cover;
}

/**
 * Builds a two-level circuit per output. Inverters and identical terms are shared.
 * Gate ids depend only on what the gate computes (`inv:B`, `t:AC`, `out:F`), so a delay the user
 * set on a gate survives when the circuit is rebuilt, for example after "Fix it".
 * `complements` maps a variable to a net that already carries its complement, such as Q'.
 */
export function synthesize(
  outputs: SynthOutput[],
  style: GateStyle = 'basic',
  complements: Record<string, NetId> = {},
): Netlist {
  const gates = new Map<string, Gate>();
  const add = (id: string, type: GateType, inputs: NetId[], output: NetId) => {
    if (!gates.has(id)) gates.set(id, { id, type, inputs, output, delay: 1 });
    return output;
  };
  const literal = (name: string, negated: boolean): NetId =>
    !negated ? name : (complements[name] ?? add(`inv:${name}`, 'NOT', [name], `${name}'`));

  for (const { name: out, vars, cover } of outputs) {
    const sop = cover.form === 'SOP';
    const [inner, outer]: GateType[] =
      style === 'uniform'
        ? sop
          ? ['NAND', 'NAND']
          : ['NOR', 'NOR']
        : sop
          ? ['AND', 'OR']
          : ['OR', 'AND'];
    if (!cover.cubes.length || cover.cubes.some((c) => c.mask === 0)) {
      const value = sop === cover.cubes.length > 0 ? '1' : '0';
      add(`out:${out}`, 'BUF', [value], out);
      continue;
    }
    if (cover.cubes.length === 1) {
      const lits = cubeLiterals(cover.cubes[0], vars, cover.form);
      if (lits.length === 1) {
        const [l] = lits;
        const ready = l.negated ? complements[l.name] : l.name;
        if (ready) add(`out:${out}`, 'BUF', [ready], out);
        else add(`out:${out}`, 'NOT', [l.name], out);
        continue;
      }
      const nets = lits.map((l) => literal(l.name, l.negated));
      if (style === 'basic') add(`out:${out}`, inner, nets, out);
      else {
        const term = `(${lits.map(literalText).join(sop ? '·' : '+')})'`;
        add(`t:${term}`, inner, nets, term);
        add(`out:${out}`, 'NOT', [term], out);
      }
      continue;
    }
    const terms = cover.cubes.map((c) => {
      const lits = cubeLiterals(c, vars, cover.form);
      // A lone literal skips the first level, so NAND/NOR circuits need its complement there.
      if (lits.length === 1)
        return literal(lits[0].name, lits[0].negated !== (style === 'uniform'));
      const text = formatCube(c, vars, cover.form);
      const net = style === 'basic' ? text : sop ? `(${text})'` : `${text}'`;
      return add(
        `t:${text}`,
        inner,
        lits.map((l) => literal(l.name, l.negated)),
        net,
      );
    });
    add(`out:${out}`, outer, terms, out);
  }
  const inputs = [...new Set(outputs.flatMap((o) => o.vars))];
  return { inputs, outputs: outputs.map((o) => o.name), gates: [...gates.values()], ffs: [] };
}

export function formatExpr(e: Expr): string {
  switch (e.k) {
    case 'const':
      return String(e.v);
    case 'var':
      return e.name;
    case 'not':
      return e.a.k === 'var' || e.a.k === 'const' ? `${formatExpr(e.a)}'` : `(${formatExpr(e.a)})'`;
    case 'and':
      return e.args
        .map((a) => (a.k === 'or' || a.k === 'xor' ? `(${formatExpr(a)})` : formatExpr(a)))
        .join('');
    case 'xor':
      return e.args.map((a) => (a.k === 'or' ? `(${formatExpr(a)})` : formatExpr(a))).join(' ^ ');
    case 'or':
      return e.args.map(formatExpr).join(' + ');
  }
}

/** Builds the circuit exactly as the expression is written, one gate per operator. */
export function netlistFromExpr(e: Expr, inputs: string[], out: NetId = 'F'): Netlist {
  const gates = new Map<string, Gate>();
  const build = (x: Expr, net?: NetId): NetId => {
    if (x.k === 'var' || x.k === 'const') {
      const src = x.k === 'var' ? x.name : String(x.v);
      if (!net) return src;
      gates.set('out', { id: `out:${net}`, type: 'BUF', inputs: [src], output: net, delay: 1 });
      return net;
    }
    const text = formatExpr(x);
    const existing = gates.get(text);
    if (existing && !net) return existing.output;
    const args = x.k === 'not' ? [x.a] : x.args;
    const gate: Gate = {
      id: net ? `out:${net}` : x.k === 'not' && x.a.k === 'var' ? `inv:${x.a.name}` : `t:${text}`,
      type: x.k === 'not' ? 'NOT' : x.k === 'and' ? 'AND' : x.k === 'or' ? 'OR' : 'XOR',
      inputs: args.map((a) => build(a)),
      output: net ?? text,
      delay: 1,
    };
    gates.set(net ? 'out' : text, gate);
    return gate.output;
  };
  build(e, out);
  return { inputs, outputs: [out], gates: [...gates.values()], ffs: [] };
}
