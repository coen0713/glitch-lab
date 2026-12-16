import type { Cell } from '../boolean/types';
import type { FFType } from '../netlist/types';
import type { Fsm, StateId } from './model';

export type EncodingKind = 'binary' | 'gray' | 'onehot' | 'custom';
/** State id to bit string, most significant flip-flop first. */
export type Encoding = Record<StateId, string>;

export function encodeStates(m: Fsm, kind: EncodingKind, custom: Encoding = {}): Encoding {
  const n = m.states.length;
  const bits = kind === 'onehot' ? n : Math.max(1, Math.ceil(Math.log2(n)));
  return Object.fromEntries(
    m.states.map((s, i) => {
      const code = kind === 'onehot' ? 1 << i : kind === 'gray' ? i ^ (i >> 1) : i;
      const text = code.toString(2).padStart(bits, '0');
      return [s.id, kind === 'custom' ? (custom[s.id] ?? text) : text];
    }),
  );
}

/** Explains what is wrong with a user-defined assignment, or returns null. */
export function encodingProblem(m: Fsm, e: Encoding): string | null {
  const codes = m.states.map((s) => e[s.id] ?? '');
  if (codes.some((c) => !/^[01]+$/.test(c))) return 'Each code must use only 0 and 1.';
  if (new Set(codes.map((c) => c.length)).size > 1) return 'All codes must have the same length.';
  if (codes[0].length > 4) return 'Use at most 4 bits for a custom assignment.';
  const twice = m.states.find((_, i) => codes.indexOf(codes[i]) !== i);
  return twice ? `Code ${e[twice.id]} is used twice.` : null;
}

/** Flip-flop inputs that take Q to Q+. 'X' means the input does not matter. */
export function excitation(type: FFType, q: 0 | 1, next: 0 | 1): Cell[] {
  switch (type) {
    case 'D':
      return [next];
    case 'T':
      return [q === next ? 0 : 1];
    case 'JK':
      return q ? ['X', next ? 0 : 1] : [next, 'X'];
    case 'SR':
      return q ? (next ? ['X', 0] : [0, 1]) : next ? [1, 0] : [0, 'X'];
  }
}
