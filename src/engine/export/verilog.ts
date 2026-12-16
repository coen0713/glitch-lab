import { FF_PINS, isConst, type GateType, type NetId, type Netlist } from '../netlist/types';

const KEYWORDS = new Set(['input', 'output', 'wire', 'reg', 'module', 'and', 'or', 'not', 'if']);

/** Maps net names such as A'B to unique, legal Verilog identifiers. */
export function verilogNames(nets: Iterable<NetId>): Map<NetId, string> {
  const out = new Map<NetId, string>();
  const used = new Set<string>();
  for (const net of nets) {
    let id = net
      .replace(/'/g, '_n')
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/^_+(?=.)|_+$/g, '');
    if (!/^[A-Za-z_]/.test(id) || KEYWORDS.has(id)) id = `n_${id}`;
    let unique = id;
    for (let i = 2; used.has(unique); i++) unique = `${id}_${i}`;
    used.add(unique);
    out.set(net, unique);
  }
  return out;
}

const PRIMITIVE: Record<GateType, string> = {
  NOT: 'not',
  BUF: 'buf',
  AND: 'and',
  OR: 'or',
  NAND: 'nand',
  NOR: 'nor',
  XOR: 'xor',
  XNOR: 'xnor',
};

/** Structural Verilog: one primitive per gate and one always block per flip-flop. */
export function netlistToVerilog(n: Netlist, module: string): string {
  const inner = [...n.gates.map((g) => g.output), ...n.ffs.flatMap((f) => [f.q, f.qn ?? f.q])];
  const names = verilogNames(new Set([...n.inputs, ...n.outputs, ...inner]));
  const name = (net: NetId) => (isConst(net) ? `1'b${net}` : (names.get(net) ?? `1'bx`));
  const regs = new Set(n.ffs.map((f) => f.q));
  const wires = [...new Set(inner)].filter((w) => !n.outputs.includes(w) && !regs.has(w));
  const lines = [
    '`timescale 1ns/1ns',
    `module ${module} (`,
    [
      ...n.inputs.map((i) => `  input  wire ${name(i)}`),
      ...n.outputs.map((o) => `  output ${regs.has(o) ? 'reg ' : 'wire'} ${name(o)}`),
    ].join(',\n'),
    ');',
  ];
  if (wires.length) lines.push(`  wire ${wires.map(name).join(', ')};`);
  const hidden = [...regs].filter((r) => !n.outputs.includes(r));
  if (hidden.length) lines.push(`  reg  ${hidden.map(name).join(', ')};`);
  lines.push('');
  n.gates.forEach((g, i) =>
    lines.push(
      `  ${PRIMITIVE[g.type]} #(${g.delay}) g${i + 1} (${[g.output, ...g.inputs].map(name).join(', ')});`,
    ),
  );
  for (const f of n.ffs) {
    const q = name(f.q);
    const [a, b] = f.inputs.map(name);
    const controls = [
      f.presetN && { net: name(f.presetN), v: 1 },
      f.clearN && { net: name(f.clearN), v: 0 },
    ].filter((c) => !!c);
    const next = {
      D: a,
      T: `${q} ^ ${a}`,
      JK: `(${a} & ~${q}) | (~${b} & ${q})`,
      SR: `${a} | (~${b} & ${q})`,
    }[f.type];
    const sense = [`${f.edge}edge ${name(f.clk)}`, ...controls.map((c) => `negedge ${c.net}`)];
    lines.push('', `  // ${f.type} flip-flop, inputs ${FF_PINS[f.type].join(' and ')}`);
    lines.push(`  initial ${q} = 1'b${f.init};`);
    lines.push(`  always @(${sense.join(' or ')})`);
    controls.forEach((c, i) =>
      lines.push(`    ${i ? 'else ' : ''}if (!${c.net}) ${q} <= #${f.tcq} 1'b${c.v};`),
    );
    lines.push(`    ${controls.length ? 'else ' : ''}${q} <= #${f.tcq} ${next};`);
    if (f.qn) lines.push(`  assign ${name(f.qn)} = ~${q};`);
  }
  lines.push('endmodule', '');
  return lines.join('\n');
}

/** A testbench that applies every input combination and prints a truth table. */
export function combTestbench(n: Netlist, module: string): string {
  const names = verilogNames([...n.inputs, ...n.outputs]);
  const ins = n.inputs.map((i) => names.get(i)!);
  const outs = n.outputs.map((o) => names.get(o)!);
  const settleTime = 1 + n.gates.reduce((s, g) => s + g.delay, 0);
  return [
    '`timescale 1ns/1ns',
    `module ${module}_tb;`,
    `  reg  ${ins.join(', ')};`,
    `  wire ${outs.join(', ')};`,
    '  integer i;',
    '',
    `  ${module} dut (${[...ins, ...outs].map((x) => `.${x}(${x})`).join(', ')});`,
    '',
    '  initial begin',
    `    $dumpfile("${module}.vcd");`,
    `    $dumpvars(0, ${module}_tb);`,
    `    $display("${[...ins, '|', ...outs].join(' ')}");`,
    `    for (i = 0; i < ${1 << ins.length}; i = i + 1) begin`,
    `      {${ins.join(', ')}} = i;`,
    `      #${settleTime};`,
    `      $display("${[...ins.map(() => '%b'), '|', ...outs.map(() => '%b')].join(' ')}", ${[...ins, ...outs].join(', ')});`,
    '    end',
    '    $finish;',
    '  end',
    'endmodule',
    '',
  ].join('\n');
}
