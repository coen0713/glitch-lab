import { compressToEncodedURIComponent } from 'lz-string';
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/state/examples';
import { docFromHash, docFromJson, docToJson } from '../../src/state/share';
import { defaultDoc, type LabDoc } from '../../src/state/store';

const hashOf = (doc: unknown) =>
  `#s=${compressToEncodedURIComponent(JSON.stringify({ app: 'glitch-lab', version: 1, doc }))}`;

describe('saved files and links', () => {
  it.each(EXAMPLES.map((e) => [e.id, e.doc()]))('round-trips the %s example', (_, doc) => {
    expect(docFromJson(docToJson(doc))).toEqual(doc);
    expect(docFromHash(hashOf(doc))).toEqual(doc);
  });

  it('keeps ordinary links short enough to paste', () => {
    for (const e of EXAMPLES) expect(hashOf(e.doc()).length).toBeLessThan(4000);
  });

  it('opens a practice problem by kind and seed', () => {
    expect(docFromHash('#practice=hazard.123')?.practice).toEqual({ kind: 'hazard', seed: 123 });
    expect(docFromHash('')).toBeNull();
    expect(docFromHash('#something')).toBeNull();
  });

  it('rejects files that are not Glitch Lab files', () => {
    for (const bad of ['', 'hello', '{}', 'null', '[]', '{"app":"glitch-lab","version":99}'])
      expect(() => docFromJson(bad)).toThrow();
    expect(() => docFromHash('#s=garbage')).toThrow();
    expect(() => docFromHash('#practice=nothing.1')).toThrow();
  });

  it('rejects values that would break a page', () => {
    const broken: ((d: LabDoc) => void)[] = [
      (d) => d.logic.func.cells.pop(),
      (d) => (d.logic.func.vars = ['A', 'A', 'B']),
      (d) => (d.logic.exprText = 'A + ('),
      (d) => (d.hazards.wireDelay = 1e9),
      (d) => (d.fsm.machine.states[0].next[0].to = 'nowhere'),
      (d) => (d.fsm.machine.reset = 'nowhere'),
      (d) => (d.fsm.machine.states = []),
      (d) => (d.timing.params.period = NaN),
      (d) => (d.counter.spec.bits = 30),
      (d) => (d.analysis.circuit.wires = [{ from: 'a', fromPin: 0, to: 'b', toPin: 0 }]),
      (d) => delete (d as Partial<LabDoc>).practice,
    ];
    for (const damage of broken) {
      const doc = defaultDoc();
      damage(doc);
      expect(() => docFromHash(hashOf(doc))).toThrow();
    }
  });
});
