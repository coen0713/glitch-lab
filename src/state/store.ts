import { create } from 'zustand';
import { parseExpr } from '../engine/boolean/parser';
import { funcFromExpr } from '../engine/boolean/func';
import { minimize, type Minimization } from '../engine/boolean/minimize';
import { formatCover } from '../engine/boolean/cube';
import type { BoolFunc, Form } from '../engine/boolean/types';
import type { GateStyle } from '../engine/netlist/synth';
import type { Stimulus } from '../engine/sim/simulate';
import type { Circuit } from '../engine/netlist/circuit';
import { moore101 } from '../engine/examples/machines';
import type { CounterSpec } from '../engine/fsm/counter';
import type { Encoding, EncodingKind } from '../engine/fsm/encode';
import type { Fsm } from '../engine/fsm/model';
import type { FFType } from '../engine/netlist/types';
import type { ProblemKind } from '../engine/problems/problems';
import type { TimingParams } from '../engine/timing/setupHold';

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

export type Bits = (0 | 1)[];

export interface FlipFlopDoc {
  type: FFType;
  edge: 'pos' | 'neg';
  asyncControls: boolean;
  /** One value per clock cycle for every possible pin, so switching type keeps them. */
  sequences: Record<string, Bits>;
}

export interface CounterDoc {
  spec: CounterSpec;
  up: Bits;
}

export interface FsmDoc {
  machine: Fsm;
  /** Continue the design with the minimized machine instead of the drawn one. */
  useReduced: boolean;
  ff: FFType;
  encoding: EncodingKind;
  custom: Encoding;
  /** One input combination per clock cycle. */
  inputs: number[];
  /** Gate and clock-to-Q delay overrides by id. */
  delays: Record<string, number>;
}

export interface TimingDoc {
  params: TimingParams;
  /** Where the numbers came from, when they were loaded from a synthesized circuit. */
  loadedFrom: string | null;
}

export type SeqTab = 'flipflops' | 'counters' | 'machines' | 'timing' | 'analysis';

/** Everything that is saved to a file or a share link. */
export interface LabDoc {
  tab: Tab;
  logic: LogicDoc;
  hazards: HazardDoc;
  seqTab: SeqTab;
  flipflop: FlipFlopDoc;
  counter: CounterDoc;
  fsm: FsmDoc;
  timing: TimingDoc;
  analysis: { circuit: Circuit };
  /** The seed recreates the same problem for everyone. */
  practice: { kind: ProblemKind; seed: number };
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
  seqTab: 'flipflops',
  flipflop: {
    type: 'D',
    edge: 'pos',
    asyncControls: false,
    sequences: {
      D: [1, 1, 0, 1, 0, 0, 1, 0],
      T: [1, 0, 1, 1, 0, 1, 1, 0],
      J: [1, 0, 0, 1, 1, 0, 0, 1],
      K: [0, 0, 1, 1, 1, 0, 1, 0],
      S: [1, 0, 0, 0, 1, 0, 0, 0],
      R: [0, 0, 1, 0, 0, 0, 1, 0],
      "PRE'": [1, 1, 1, 1, 1, 1, 1, 1],
      "CLR'": [1, 1, 1, 1, 1, 0, 1, 1],
    },
  },
  counter: {
    spec: { bits: 3, modulus: 8, direction: 'updown', ff: 'T', style: 'sync' },
    up: [1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1],
  },
  fsm: {
    machine: moore101(),
    useReduced: false,
    ff: 'D',
    encoding: 'binary',
    custom: {},
    inputs: [1, 0, 1, 0, 1, 1, 0, 1, 0],
    delays: {},
  },
  timing: {
    params: {
      tcqMin: 1,
      tcqMax: 2,
      logicMin: 1,
      logicMax: 5,
      setup: 1,
      hold: 1,
      period: 10,
      skew: 0,
    },
    loadedFrom: null,
  },
  analysis: { circuit: { nodes: [], wires: [] } },
  practice: { kind: 'minimize', seed: 1 },
});

type Section = Exclude<keyof LabDoc, 'tab' | 'seqTab'>;

interface LabState {
  doc: LabDoc;
  projector: boolean;
  /** Counts loads, so pages can drop what they remember about the previous document. */
  revision: number;
  setTab(tab: Tab): void;
  setSeqTab(tab: SeqTab): void;
  update<K extends Section>(section: K, patch: Partial<LabDoc[K]>): void;
  load(doc: LabDoc): void;
  toggleProjector(): void;
}

export const useLab = create<LabState>((set) => ({
  doc: defaultDoc(),
  projector: false,
  revision: 0,
  setTab: (tab) => set((s) => ({ doc: { ...s.doc, tab } })),
  setSeqTab: (seqTab) => set((s) => ({ doc: { ...s.doc, tab: 'sequential', seqTab } })),
  update: (section, patch) =>
    set((s) => ({ doc: { ...s.doc, [section]: { ...s.doc[section], ...patch } } })),
  load: (doc) => set((s) => ({ doc, revision: s.revision + 1 })),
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
