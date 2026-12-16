import { funcFromExpr, funcFromTerms } from '../engine/boolean/func';
import { parseExpr, parseTermList } from '../engine/boolean/parser';
import { formatCover } from '../engine/boolean/cube';
import { minimize } from '../engine/boolean/minimize';
import { mealy101, moore101, redundantMachine } from '../engine/examples/machines';
import type { Fsm } from '../engine/fsm/model';
import { defaultDoc, type LabDoc } from './store';

export interface Example {
  id: string;
  name: string;
  /** What to look at once it is open. */
  about: string;
  doc: () => LabDoc;
}

const logicOf = (expr: string): LabDoc['logic'] => ({
  ...defaultDoc().logic,
  func: funcFromExpr(parseExpr(expr)),
  exprText: expr,
});
const machineDoc = (machine: Fsm): LabDoc => {
  const d = defaultDoc();
  return { ...d, tab: 'sequential', seqTab: 'machines', fsm: { ...d.fsm, machine } };
};

export const EXAMPLES: Example[] = [
  {
    id: 'static1',
    name: 'Classic static-1 hazard',
    about: "F = AB' + BC. Press Fix it to add the missing term AC.",
    doc: () => ({ ...defaultDoc(), tab: 'hazards' }),
  },
  {
    id: 'inertial',
    name: 'Glitch removed by a slow gate',
    about: 'The OR gate has delay 2, so it swallows a 1-unit pulse. Switch to Transport to see it.',
    doc: () => {
      const d = defaultDoc();
      return {
        ...d,
        tab: 'hazards',
        hazards: { ...d.hazards, model: 'inertial', delays: { 'out:F': 2 } },
      };
    },
  },
  {
    id: 'kmap4',
    name: "4-variable K-map with don't-cares",
    about: "Step through the groups. The don't-care cells make them larger.",
    doc: () => {
      const d = defaultDoc();
      const vars = ['A', 'B', 'C', 'D'];
      const func = funcFromTerms(parseTermList('m(1,3,7,11,15) + d(0,2,5)', 4), vars);
      const exprText = formatCover(minimize(func, 'SOP').cover, vars);
      return { ...d, logic: { ...d.logic, func, exprText } };
    },
  },
  {
    id: 'mux',
    name: '2:1 MUX with a hazard',
    about: 'Both data inputs are 1, yet the output dips when S changes.',
    doc: () => {
      const d = defaultDoc();
      return {
        ...d,
        tab: 'hazards',
        logic: logicOf("AS' + BS"),
        hazards: {
          ...d.hazards,
          stimulus: { initial: { A: 1, B: 1, S: 1 }, changes: [{ t: 5, net: 'S', v: 0 }] },
        },
      };
    },
  },
  {
    id: 'counter',
    name: '3-bit up/down counter',
    about: 'U = 1 counts up and U = 0 counts down. Try Up with Ripple to see wrong counts.',
    doc: () => ({ ...defaultDoc(), tab: 'sequential', seqTab: 'counters' }),
  },
  {
    id: 'moore101',
    name: '"101" detector, Moore',
    about: 'Follow the numbered tabs from the diagram to the simulated circuit.',
    doc: () => machineDoc(moore101()),
  },
  {
    id: 'mealy101',
    name: '"101" detector, Mealy',
    about: 'Needs one state fewer than the Moore machine, and its output reacts one cycle earlier.',
    doc: () => machineDoc(mealy101()),
  },
  {
    id: 'redundant',
    name: 'Machine with equivalent states',
    about: 'Open tab 3 and step through the implication table.',
    doc: () => machineDoc(redundantMachine()),
  },
  {
    id: 'skew',
    name: 'Hold violation from clock skew',
    about: 'The capture clock is 3 ns late. Change the period: the violation stays.',
    doc: () => {
      const d = defaultDoc();
      return {
        ...d,
        tab: 'sequential',
        seqTab: 'timing',
        timing: { ...d.timing, params: { ...d.timing.params, skew: 3 } },
      };
    },
  },
];
