import { combTestbench, netlistToVerilog } from '../engine/export/verilog';
import type { Netlist } from '../engine/netlist/types';
import type { ExtraExport } from './components/Panel';

export function verilogExports(n: Netlist, name: string): ExtraExport[] {
  const out = [
    { label: 'Verilog module', file: `${name}.v`, content: () => netlistToVerilog(n, name) },
  ];
  if (!n.ffs.length)
    out.push({
      label: 'Verilog testbench',
      file: `${name}_tb.v`,
      content: () => combTestbench(n, name),
    });
  return out;
}
