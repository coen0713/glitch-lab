import { describe, expect, it } from 'vitest';
import { mealy101, moore101, redundantMachine } from '../../src/engine/examples/machines';
import { boxesTouch, labelBox, layoutArcs, RADIUS } from '../../src/ui/layout/stateDiagram';

describe('state diagram layout', () => {
  it.each([
    ['moore101', moore101()],
    ['mealy101', mealy101()],
    ['redundant', redundantMachine()],
  ])('keeps the labels and arcs of %s apart', (_, m) => {
    const arcs = layoutArcs(m);
    const boxes = arcs.map((a) => labelBox(a.label, a.text));
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => expect(boxesTouch(a, b)).toBe(false)),
    );
    for (const a of arcs)
      for (const s of m.states)
        if (s.id !== a.from && s.id !== a.to)
          for (const p of a.samples)
            expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThan(RADIUS);
  });
});
