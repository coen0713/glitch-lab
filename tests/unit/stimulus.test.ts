import { describe, expect, it } from 'vitest';
import { wavesToCsv } from '../../src/engine/export/csv';
import { simulate } from '../../src/engine/sim/simulate';
import { formatStimulus, parseStimulus, toggleInputAt } from '../../src/engine/sim/stimulus';
import { minimalCircuit } from '../helpers';

describe('stimulus text', () => {
  it('parses and formats', () => {
    const inputs = ['A', 'B', 'C', 'D'];
    const s = parseStimulus('ABCD: 0111 @0, 1111 @5', inputs);
    expect(s.changes).toEqual([{ t: 5, net: 'A', v: 1 }]);
    expect(formatStimulus(s, inputs)).toBe('ABCD: 0111 @0, 1111 @5');
  });
  it.each(['X1,X0: 01 @0', 'X1X0: 01 @0'])('reads multi-letter names in %j', (text) => {
    expect(parseStimulus(text, ['X1', 'X0']).initial).toEqual({ X1: 0, X0: 1 });
  });
  it.each(['0111 @0', 'AB: 011 @0', 'AZ: 01 @0', 'AB: 01 @3', 'AB: 01 @0, 11 @0', 'AB: 01'])(
    'rejects %j',
    (t) => expect(() => parseStimulus(t, ['A', 'B'])).toThrow(),
  );
  it('toggles an input at a time, and toggling twice undoes it', () => {
    const s = parseStimulus('AB: 01 @0', ['A', 'B']);
    const once = toggleInputAt(s, 'A', 4);
    expect(once.changes).toEqual([{ t: 4, net: 'A', v: 1 }]);
    expect(toggleInputAt(once, 'A', 4)).toEqual(s);
    expect(toggleInputAt(s, 'A', 0).initial.A).toBe(1);
  });
});

it('exports waveforms as CSV', () => {
  const { net } = minimalCircuit("AB' + BC");
  const r = simulate(net, parseStimulus('ABC: 111 @0, 101 @5', ['A', 'B', 'C']));
  expect(wavesToCsv(r.waves, ['B', 'F'])).toBe('time,B,F\n0,1,1\n5,0,1\n7,0,0\n8,0,1\n');
});
