import { describe, expect, it } from 'vitest';
import { combTestbench, netlistToVerilog, verilogNames } from '../../src/engine/export/verilog';
import type { Netlist } from '../../src/engine/netlist/types';

const and = (a: string, b: string): Netlist => ({
  inputs: [a, b],
  outputs: ['F'],
  gates: [{ id: 'g', type: 'AND', inputs: [a, b], output: 'F', delay: 1 }],
  ffs: [],
});

describe('Verilog names', () => {
  it('are legal and unique', () => {
    const names = [...verilogNames(["A'", 'A_n', 'A·B', 'A+B', '1x', 'case', 'buf']).values()];
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[A-Za-z_]\w*$/);
    expect(names).not.toContain('case');
    expect(names).not.toContain('buf');
  });

  it('do not clash with names the exporter adds itself', () => {
    const n = and('i', 'g1');
    const bench = combTestbench(n, 'm');
    expect(bench).toContain('reg  i, g1;');
    expect(bench).not.toContain('integer i;');
    expect(netlistToVerilog(n, 'm')).toContain('and #(1) gate_inst_1 (F, i, g1);');
  });

  it('uses the same port names in the module and its testbench', () => {
    const n = and('case', 'B');
    expect(netlistToVerilog(n, 'm')).toContain('input  wire n_case');
    expect(combTestbench(n, 'm')).toContain('.n_case(n_case)');
  });

  it('makes a valid testbench for a circuit without inputs', () => {
    const n: Netlist = { ...and('1', '1'), inputs: [] };
    const bench = combTestbench(n, 'm');
    expect(bench).not.toMatch(/reg\s*;|\{\}/);
    expect(bench).toContain('row_index < 1;');
  });
});
