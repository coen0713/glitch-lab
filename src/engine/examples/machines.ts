import { fsmFromTable } from '../fsm/model';

/** Overlapping "101" detector, Moore form: the state alone tells you the output. */
export const moore101 = () =>
  fsmFromTable('moore', ['X'], ['Z'], {
    S0: { out: '0', next: ['S0', 'S1'], at: [120, 130] },
    S1: { out: '0', next: ['S2', 'S1'], at: [340, 130] },
    S2: { out: '0', next: ['S0', 'S3'], at: [560, 130] },
    S3: { out: '1', next: ['S2', 'S1'], at: [450, 310] },
  });

/** The same detector in Mealy form needs one state fewer. */
export const mealy101 = () =>
  fsmFromTable('mealy', ['X'], ['Z'], {
    S0: { next: ['S0', 'S1'], outs: ['0', '0'], at: [130, 200] },
    S1: { next: ['S2', 'S1'], outs: ['0', '0'], at: [350, 110] },
    S2: { next: ['S0', 'S1'], outs: ['0', '1'], at: [570, 200] },
  });

/** Seven states that reduce to four, for practicing the implication table. */
export const redundantMachine = () =>
  fsmFromTable('moore', ['X'], ['Z'], {
    A: { out: '0', next: ['B', 'C'] },
    B: { out: '0', next: ['D', 'E'] },
    C: { out: '0', next: ['F', 'G'] },
    D: { out: '0', next: ['B', 'C'] },
    E: { out: '1', next: ['F', 'G'] },
    F: { out: '0', next: ['B', 'C'] },
    G: { out: '1', next: ['D', 'E'] },
  });
