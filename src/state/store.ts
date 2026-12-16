import { create } from 'zustand';
import { parseExpr } from '../engine/boolean/parser';
import { funcFromExpr } from '../engine/boolean/func';
import { minimize, type Minimization } from '../engine/boolean/minimize';
import { formatCover } from '../engine/boolean/cube';
import type { BoolFunc, Form } from '../engine/boolean/types';
import type { GateStyle } from '../engine/netlist/synth';
import type { Stimulus } from '../engine/sim/simulate';
import type { Circuit } from '../engine/netlist/circuit';

export type Tab = 'logic' | 'hazards' | 'sequential' | 'practice';

export interface LogicDoc {
  func: BoolFunc;
  /** The expression as typed, or the minimal SOP when the function was edited another way. */
  exprText: string;
  form: Form;
  style: GateStyle;
  swapAxes: boolean;
  /** Which of several equally minimal covers to use. */
  choice: number;
}

export interface HazardDoc {
  source: 'minimal' | 'typed' | 'custom';
  model: 'transport' | 'inertial';
  wireDelay: number;
  /** Delay overrides by gate id. */
  delays: Record<string, number>;
  stimulus: Stimulus;
  fixed: boolean;
  circuit: Circuit;
}

/** Everything that is saved to a file or a share link. */
export interface LabDoc {
  tab: Tab;
  logic: LogicDoc;
  hazards: HazardDoc;
}

const START = "AB' + BC";

export const defaultDoc = (): LabDoc => ({
  tab: 'logic',
  logic: {
    func: funcFromExpr(parseExpr(START)),
    exprText: START,
    form: 'SOP',
    style: 'basic',
    swapAxes: false,
    choice: 0,
  },
  hazards: {
    source: 'minimal',
    model: 'transport',
    wireDelay: 0,
    delays: {},
    stimulus: { initial: { A: 1, B: 1, C: 1 }, changes: [{ t: 5, net: 'B', v: 0 }] },
    fixed: false,
    circuit: { nodes: [], wires: [] },
  },
});

type Section = Exclude<keyof LabDoc, 'tab'>;

interface LabState {
  doc: LabDoc;
  projector: boolean;
  setTab(tab: Tab): void;
  update<K extends Section>(section: K, patch: Partial<LabDoc[K]>): void;
  load(doc: LabDoc): void;
  toggleProjector(): void;
}

export const useLab = create<LabState>((set) => ({
  doc: defaultDoc(),
  projector: false,
  setTab: (tab) => set((s) => ({ doc: { ...s.doc, tab } })),
  update: (section, patch) =>
    set((s) => ({ doc: { ...s.doc, [section]: { ...s.doc[section], ...patch } } })),
  load: (doc) => set({ doc }),
  toggleProjector: () => set((s) => ({ projector: !s.projector })),
}));

/** Replaces the function and everything that depended on the old one. */
export function setFunction(func: BoolFunc, exprText?: string) {
  const { doc, update } = useLab.getState();
  const text = exprText ?? formatCover(minimize(func, 'SOP').cover, func.vars);
  update('logic', { func, exprText: text, choice: 0 });
  const initial = Object.fromEntries(
    func.vars.map((v) => [v, doc.hazards.stimulus.initial[v] ?? 0]),
  );
  const changes = doc.hazards.stimulus.changes.filter((c) => func.vars.includes(c.net));
  if (doc.hazards.source !== 'custom')
    update('hazards', { fixed: false, stimulus: { initial, changes } });
}

export const chosenCover = (m: Minimization, choice: number) =>
  m.alternatives[Math.min(choice, m.alternatives.length - 1)];
