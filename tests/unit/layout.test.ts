import { describe, expect, it } from 'vitest';
import { minimize } from '../../src/engine/boolean/minimize';
import type { BoolFunc, Cell } from '../../src/engine/boolean/types';
import { synthesize } from '../../src/engine/netlist/synth';
import type { Netlist } from '../../src/engine/netlist/types';
import { rng } from '../../src/engine/problems/rng';
import { layoutSchematic, type SchematicLayout } from '../../src/ui/layout/schematic';
import { comb, ff, gate, minimalCircuit } from '../helpers';

/** Collinear segments of different nets that share more than a point, plus wires through symbols. */
function problems(l: SchematicLayout): string[] {
  const out: string[] = [];
  const all = l.wires.flatMap((w) => w.segments.map((s) => ({ net: w.net, s })));
  const span = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)];
  all.forEach((p, i) => {
    for (const q of all.slice(i + 1)) {
      if (p.net === q.net) continue;
      for (const axis of [0, 1]) {
        const o = 1 - axis;
        // Both segments lie on the same line along `axis`.
        if (p.s[o] !== p.s[o + 2] || q.s[o] !== q.s[o + 2] || p.s[o] !== q.s[o]) continue;
        const [a, b] = span(p.s[axis], p.s[axis + 2]);
        const [c, d] = span(q.s[axis], q.s[axis + 2]);
        if (Math.max(a, c) <= Math.min(b, d)) out.push(`${p.net} overlaps ${q.net}`);
      }
    }
    for (const n of l.nodes) {
      const [x1, x2] = span(p.s[0], p.s[2]);
      const [y1, y2] = span(p.s[1], p.s[3]);
      const inside =
        x1 < n.x + n.w / 2 - 1 &&
        x2 > n.x - n.w / 2 + 1 &&
        y1 < n.y + n.h / 2 &&
        y2 > n.y - n.h / 2;
      if (inside) out.push(`${p.net} crosses ${n.key}`);
    }
  });
  return out;
}

describe('schematic layout', () => {
  it('routes the classic hazard circuit', () => {
    const l = layoutSchematic(minimalCircuit("AB' + BC").net);
    expect(problems(l)).toEqual([]);
    expect(l.nodes.filter((n) => n.kind === 'gate')).toHaveLength(4);
  });
  it('never overlaps wires or symbols on random two-level circuits', () => {
    const r = rng(8);
    for (let i = 0; i < 250; i++) {
      const n = r.int(1, 6);
      const vars = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n);
      const f: BoolFunc = {
        vars,
        cells: Array.from({ length: 1 << n }, () => r.pick([0, 1, 1, 'X'] as Cell[])),
      };
      const { cover } = minimize(f, r.pick(['SOP', 'POS'] as const));
      const net = synthesize([{ name: 'Z', vars, cover }], r.pick(['basic', 'uniform'] as const));
      expect(problems(layoutSchematic(net))).toEqual([]);
    }
  });
  it('never overlaps on random multi-level circuits with flip-flops', () => {
    const r = rng(9);
    for (let i = 0; i < 250; i++) {
      const nets = ['X', 'Q1', "Q1'", 'Q0', "Q0'"];
      const gates = Array.from({ length: r.int(1, 14) }, (_, k) => {
        const from = r.shuffle(nets).slice(0, r.int(2, 4));
        nets.push(`n${k}`);
        return gate(`g${k}`, 'AND', from, `n${k}`);
      });
      const net: Netlist = {
        ...comb(['X', 'CLK'], gates, [r.pick(nets.slice(5))]),
        ffs: [1, 0].map((b) =>
          ff({
            id: `f${b}`,
            type: 'JK',
            inputs: [r.pick(nets), r.pick(nets)],
            q: `Q${b}`,
            qn: `Q${b}'`,
          }),
        ),
      };
      const l = layoutSchematic(net);
      expect(problems(l)).toEqual([]);
      expect(l.nodes.filter((x) => x.kind === 'gate')).toHaveLength(gates.length);
    }
  });
  it('draws feedback loops by name', () => {
    const latch = comb(
      ['S', 'R'],
      [gate('a', 'NOR', ['R', 'Qn'], 'Q'), gate('b', 'NOR', ['S', 'Q'], 'Qn')],
      ['Q'],
    );
    expect(problems(layoutSchematic(latch))).toEqual([]);
  });
});
