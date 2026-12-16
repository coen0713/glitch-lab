import { describe, expect, it } from 'vitest';
import { assignment, funcFromExpr } from '../../src/engine/boolean/func';
import { minimize } from '../../src/engine/boolean/minimize';
import { parseExpr } from '../../src/engine/boolean/parser';
import type { BoolFunc, Cell } from '../../src/engine/boolean/types';
import { settle } from '../../src/engine/netlist/analyze';
import { netlistFromExpr, synthesize } from '../../src/engine/netlist/synth';
import { rng } from '../../src/engine/problems/rng';
import { minimalCircuit } from '../helpers';

describe('synthesis', () => {
  it.each(['basic', 'uniform'] as const)('matches the function in %s style', (style) => {
    const r = rng(5);
    for (let i = 0; i < 150; i++) {
      const vars = ['A', 'B', 'C', 'D'].slice(0, r.int(1, 4));
      const cells = Array.from({ length: 1 << vars.length }, () => r.int(0, 1) as Cell);
      const f: BoolFunc = { vars, cells };
      for (const form of ['SOP', 'POS'] as const) {
        const { cover } = minimize(f, form);
        const net = synthesize([{ name: 'F', vars, cover }], style);
        cells.forEach((v, m) => expect(settle(net, assignment(vars, m)).F).toBe(v));
      }
    }
  });
  it('uses only NAND gates and inverters in NAND-NAND form', () => {
    const { f, cover } = minimalCircuit("AB' + BC");
    const net = synthesize([{ name: 'F', vars: f.vars, cover }], 'uniform');
    expect(net.gates.map((g) => g.type).sort()).toEqual(['NAND', 'NAND', 'NAND', 'NOT']);
  });
  it('builds expressions exactly as written', () => {
    const e = parseExpr("((A^B)'C + AB)'");
    const f = funcFromExpr(e);
    const net = netlistFromExpr(e, f.vars);
    f.cells.forEach((v, m) => expect(settle(net, assignment(f.vars, m)).F).toBe(v));
    expect(net.gates).toHaveLength(6);
  });
});
