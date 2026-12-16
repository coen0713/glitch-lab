import type { Encoding } from '../fsm/encode';
import { comboText, outputOf, stateById, type Fsm } from '../fsm/model';
import { verilogNames } from './verilog';

const bitsOf = (text: string) => text.replace(/-/g, 'x');

/** Behavioral Verilog: a state register, next-state logic and output logic. */
export function fsmToVerilog(m: Fsm, encoding: Encoding, module: string): string {
  const width = encoding[m.states[0].id].length;
  const names = verilogNames(m.states.map((s) => `S_${s.name}`));
  const label = (id: string) => names.get(`S_${stateById(m, id)!.name}`)!;
  const nIn = m.inputs.length;
  const inputs = nIn === 1 ? m.inputs[0] : `{${m.inputs.join(', ')}}`;
  const outputs = m.outputs.length === 1 ? m.outputs[0] : `{${m.outputs.join(', ')}}`;
  const target = (to: string | null) => (to === null || to === '-' ? `${width}'bx` : label(to));
  const lines = [
    '`timescale 1ns/1ns',
    `// ${m.kind === 'moore' ? 'Moore' : 'Mealy'} state machine`,
    `module ${module} (`,
    [
      '  input  wire clk',
      '  input  wire reset',
      ...m.inputs.map((i) => `  input  wire ${i}`),
      ...m.outputs.map((o) => `  output reg  ${o}`),
    ].join(',\n'),
    ');',
    ...m.states.map((s) => `  localparam ${label(s.id)} = ${width}'b${encoding[s.id]};`),
    `  reg [${width - 1}:0] state, next_state;`,
    '',
    '  // State register with synchronous reset',
    '  always @(posedge clk)',
    `    if (reset) state <= ${label(m.reset)};`,
    '    else       state <= next_state;',
    '',
    '  // Next-state logic',
    '  always @(*)',
    '    case (state)',
  ];
  for (const s of m.states) {
    if (!nIn || s.next.every((e) => e.to === s.next[0].to)) {
      lines.push(`      ${label(s.id)}: next_state = ${target(s.next[0].to)};`);
      continue;
    }
    lines.push(`      ${label(s.id)}:`, `        case (${inputs})`);
    s.next.forEach((e, k) =>
      lines.push(`          ${nIn}'b${comboText(k, nIn)}: next_state = ${target(e.to)};`),
    );
    lines.push(`          default: next_state = ${width}'bx;`, '        endcase');
  }
  lines.push(`      default: next_state = ${label(m.reset)};`, '    endcase');
  if (m.outputs.length) {
    const w = m.outputs.length;
    lines.push('', '  // Output logic', '  always @(*)', '    case (state)');
    for (const s of m.states) {
      const values = s.next.map((_, k) => `${w}'b${bitsOf(outputOf(m, s, k))}`);
      if (values.every((v) => v === values[0])) {
        lines.push(`      ${label(s.id)}: ${outputs} = ${values[0]};`);
        continue;
      }
      lines.push(`      ${label(s.id)}:`, `        case (${inputs})`);
      values.forEach((v, k) =>
        lines.push(`          ${nIn}'b${comboText(k, nIn)}: ${outputs} = ${v};`),
      );
      lines.push(`          default: ${outputs} = ${w}'bx;`, '        endcase');
    }
    lines.push(`      default: ${outputs} = ${w}'b${'0'.repeat(w)};`, '    endcase');
  }
  lines.push('endmodule', '');
  return lines.join('\n');
}

/** Applies a given input sequence and prints one line per clock cycle. */
export function fsmTestbench(m: Fsm, module: string, inputs: number[]): string {
  const nIn = m.inputs.length;
  const ports = ['clk', 'reset', ...m.inputs, ...m.outputs];
  const show = [...m.inputs, ...m.outputs];
  return [
    '`timescale 1ns/1ns',
    `module ${module}_tb;`,
    `  reg  ${['clk', 'reset', ...m.inputs].join(', ')};`,
    ...(m.outputs.length ? [`  wire ${m.outputs.join(', ')};`] : []),
    '',
    `  ${module} dut (${ports.map((p) => `.${p}(${p})`).join(', ')});`,
    '',
    '  always #5 clk = ~clk;',
    '',
    '  initial begin',
    `    $dumpfile("${module}.vcd");`,
    `    $dumpvars(0, ${module}_tb);`,
    `    clk = 0; reset = 1;${nIn ? ` {${m.inputs.join(', ')}} = 0;` : ''}`,
    '    @(negedge clk) reset = 0;',
    ...inputs.flatMap((k) => [
      ...(nIn ? [`    {${m.inputs.join(', ')}} = ${nIn}'b${comboText(k, nIn)};`] : []),
      `    #4 $display("t=%0t state=%b${show.map((s) => ` ${s}=%b`).join('')}", $time, dut.state${show.map((s) => `, ${s}`).join('')});`,
      '    @(negedge clk);',
    ]),
    '    $finish;',
    '  end',
    'endmodule',
    '',
  ].join('\n');
}
