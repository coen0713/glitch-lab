import { formatCover, formatCube, literalCount, varBit } from '../boolean/cube';
import { assignment, funcFromCover, funcFromExpr, implementsFunc } from '../boolean/func';
import { fixHazards, staticHazards, type Hazard } from '../boolean/hazards';
import { minimize } from '../boolean/minimize';
import { exprVars, parseExpr, type Expr } from '../boolean/parser';
import type { BoolFunc, Cell, Cover, Cube, Form } from '../boolean/types';
import { partitionRefinement } from '../fsm/minimizeStates';
import { fsmFromTable, reachable, type Fsm } from '../fsm/model';
import { synthesizeFsm, type FsmSynthesis } from '../fsm/synth';
import { synthesize } from '../netlist/synth';
import type { FFType, Netlist } from '../netlist/types';
import { simulate, valueAt, type SimResult, type Stimulus } from '../sim/simulate';
import { analyzeTiming, type TimingParams } from '../timing/setupHold';
import { rng } from './rng';

/** `close` marks an answer that is correct but not finished, such as one that is not minimal. */
export interface Verdict {
  result: 'right' | 'close' | 'wrong';
  text: string;
}
const right = (text: string): Verdict => ({ result: 'right', text });
const close = (text: string): Verdict => ({ result: 'close', text });
const wrong = (text: string): Verdict => ({ result: 'wrong', text });

export const PROBLEM_KINDS = [
  'minimize',
  'hazard',
  'waveform',
  'states',
  'excitation',
  'timing',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

const LETTERS = ['A', 'B', 'C', 'D'];

/** Number of variable appearances in a typed expression. */
export function countLiterals(e: Expr): number {
  if (e.k === 'const') return 0;
  if (e.k === 'var') return 1;
  if (e.k === 'not') return countLiterals(e.a);
  return e.args.reduce((s, x) => s + countLiterals(x), 0);
}

/** Reads a two-level expression as cubes, or returns null when it has another shape. */
export function coverFromExpr(e: Expr, vars: string[], form: Form): Cover | null {
  const [outer, inner] = form === 'SOP' ? (['or', 'and'] as const) : (['and', 'or'] as const);
  const parts = (x: Expr, k: 'and' | 'or'): Expr[] =>
    x.k === k ? x.args.flatMap((y) => parts(y, k)) : [x];
  const cubes: Cube[] = [];
  for (const term of parts(e, outer)) {
    let [mask, value] = [0, 0];
    for (const lit of parts(term, inner)) {
      const negated = lit.k === 'not';
      const v = lit.k === 'not' ? lit.a : lit;
      if (v.k !== 'var' || !vars.includes(v.name)) return null;
      const bit = varBit(vars.indexOf(v.name), vars.length);
      // A product term is 1 where its literals are 1. A sum term is 0 where they are all 0.
      const want = (form === 'SOP') !== negated ? bit : 0;
      if (mask & bit && (value & bit) !== want) return null;
      mask |= bit;
      value |= want;
    }
    cubes.push({ mask, value });
  }
  return { form, cubes };
}

function readExpr(text: string, vars: string[]): { expr: Expr } | Verdict {
  if (!text.trim()) return wrong('Type an answer first.');
  try {
    const expr = parseExpr(text);
    const extra = exprVars(expr).filter((v) => !vars.includes(v));
    return extra.length
      ? wrong(`${extra.join(', ')} is not a variable of this problem.`)
      : { expr };
  } catch (e) {
    return wrong((e as Error).message);
  }
}

/** Shared check: equivalent first, then two-level, then minimal. */
export function checkExpression(text: string, f: BoolFunc, form: Form | 'either'): Verdict {
  const read = readExpr(text, f.vars);
  if (!('expr' in read)) return read;
  const g = funcFromExpr(read.expr, f.vars);
  if (!implementsFunc(g, f)) {
    const m = f.cells.findIndex((c, i) => c !== 'X' && c !== g.cells[i]);
    const at = Object.entries(assignment(f.vars, m)).map(([v, b]) => `${v}=${b}`);
    return wrong(
      `Not equivalent. At ${at.join(', ')} the answer should be ${f.cells[m]}, but yours gives ${g.cells[m]}.`,
    );
  }
  const forms: Form[] = form === 'either' ? ['SOP', 'POS'] : [form];
  const literals = countLiterals(read.expr);
  // Constants have no terms to count, and any constant answer that matches is minimal.
  if (read.expr.k === 'const') return right('Correct, and it cannot be simpler.');
  let note = '';
  for (const fm of forms) {
    const best = minimize(f, fm).cover;
    const cover = coverFromExpr(read.expr, f.vars, fm);
    if (!cover) {
      note ||= `Equivalent, but not written as a ${fm === 'SOP' ? 'sum of products' : 'product of sums'}.`;
      continue;
    }
    const want = literalCount(best.cubes);
    if (cover.cubes.length <= best.cubes.length && literals <= want)
      return right(
        `Correct and minimal: ${count(best.cubes.length, 'term')}, ${count(want, 'literal')}.`,
      );
    note = `Equivalent, but not minimal. Yours has ${count(cover.cubes.length, 'term')} and ${count(literals, 'literal')}. The best has ${best.cubes.length} and ${want}.`;
  }
  return close(note);
}
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/* Minimize a function */

export interface MinimizeProblem {
  func: BoolFunc;
  form: Form;
}

export function minimizeProblem(seed: number): MinimizeProblem {
  const r = rng(seed);
  const vars = LETTERS.slice(0, r.pick([3, 4, 4]));
  const form = r.pick(['SOP', 'SOP', 'POS'] as const);
  for (;;) {
    const dontCares = vars.length === 4 && r.next() < 0.6;
    const cells = Array.from({ length: 1 << vars.length }, (): Cell => {
      const x = r.next();
      return dontCares && x > 0.84 ? 'X' : x < 0.45 ? 1 : 0;
    });
    const func = { vars, cells };
    const best = minimize(func, form).cover.cubes;
    if (best.length >= 2 && best.length <= 4) return { func, form };
  }
}

/* Find the hazard and the term that fixes it */

export interface HazardProblem {
  vars: string[];
  cover: Cover;
  hazards: Hazard[];
  fix: Cube[];
}

export function hazardProblem(seed: number): HazardProblem {
  const r = rng(seed);
  const vars = LETTERS.slice(0, r.pick([3, 4]));
  for (;;) {
    const cells = Array.from({ length: 1 << vars.length }, (): Cell => (r.next() < 0.5 ? 1 : 0));
    const cover = minimize({ vars, cells }, 'SOP').cover;
    if (cover.cubes.length < 2 || cover.cubes.length > 3) continue;
    const hazards = staticHazards(cover, vars);
    const fix = fixHazards(cover, vars).added;
    if (fix.length === 1) return { vars, cover, hazards, fix };
  }
}

/** Accepts any set of extra terms that removes every hazard without changing the function. */
export function checkHazard(p: HazardProblem, variable: string, text: string): Verdict {
  const changing = [...new Set(p.hazards.map((h) => h.variable))];
  if (!changing.includes(variable))
    return wrong(
      variable
        ? `A change in ${variable} never glitches here. Look for two neighboring 1s in different groups.`
        : 'Choose the input whose change causes the glitch.',
    );
  const read = readExpr(text, p.vars);
  if (!('expr' in read)) return wrong(`Right input. Now the term: ${read.text}`);
  const extra = coverFromExpr(read.expr, p.vars, 'SOP');
  if (!extra) return wrong('Write the missing product term, for example AB.');
  const cubes = [...p.cover.cubes, ...extra.cubes];
  const before = funcFromCover(p.cover, p.vars);
  const all: Cover = { form: 'SOP', cubes };
  if (!implementsFunc(funcFromCover(all, p.vars), before))
    return wrong('That term covers a cell that is 0, so it changes the function.');
  const left = staticHazards(all, p.vars);
  if (left.length) return wrong(`Still exposed. ${left[0].text}`);
  return right('Correct. The extra term holds the output at 1 during the change.');
}

/* Complete the timing diagram */

export interface WaveformProblem {
  netlist: Netlist;
  stimulus: Stimulus;
  result: SimResult;
  end: number;
  /** Signals the student fills in, in circuit order. */
  unknown: string[];
  text: string;
}

export function waveformProblem(seed: number): WaveformProblem {
  const r = rng(seed);
  const vars = LETTERS.slice(0, 3);
  for (;;) {
    const cells = Array.from({ length: 8 }, (): Cell => (r.next() < 0.5 ? 1 : 0));
    const cover = minimize({ vars, cells }, 'SOP').cover;
    if (cover.cubes.length !== 2) continue;
    const netlist = synthesize([{ name: 'F', vars, cover }]);
    if (netlist.gates.length < 3 || netlist.gates.length > 5 || netlist.inputs.length < 3) continue;
    const now = Object.fromEntries(vars.map((v) => [v, r.int(0, 1) as 0 | 1]));
    const initial = { ...now };
    const changes = [2, 6].map((t) => {
      const net = r.pick(vars);
      now[net] = now[net] ? 0 : 1;
      return { t, net, v: now[net] };
    });
    const stimulus = { initial, changes };
    const result = simulate(netlist, stimulus);
    if (result.waves.F.length < 2) continue;
    const unknown = netlist.gates.map((g) => g.output);
    return { netlist, stimulus, result, end: 12, unknown, text: formatCover(cover, vars) };
  }
}

export const waveformAnswer = (p: WaveformProblem, net: string): (0 | 1)[] =>
  Array.from({ length: p.end }, (_, t) => valueAt(p.result.waves[net], t) as 0 | 1);

export function checkWaveform(p: WaveformProblem, answer: Record<string, (0 | 1)[]>): Verdict {
  for (const net of p.unknown) {
    const t = waveformAnswer(p, net).findIndex((v, i) => v !== (answer[net]?.[i] ?? 0));
    if (t >= 0)
      return wrong(
        `${net} is wrong from t = ${t} to ${t + 1}. Each gate responds 1 unit after its inputs.`,
      );
  }
  return right('Correct. Every signal matches the simulator.');
}

/* Minimize a state table */

export interface StatesProblem {
  machine: Fsm;
  classes: string[][];
}

export function statesProblem(seed: number): StatesProblem {
  const r = rng(seed);
  for (;;) {
    // Start from a small machine and split some states, so there is always something to merge.
    const core = r.int(3, 4);
    const total = core + r.int(1, 2);
    const origin = r.shuffle([
      ...Array.from({ length: core }, (_, i) => i),
      ...Array.from({ length: total - core }, () => r.int(0, core - 1)),
    ]);
    const base = Array.from({ length: core }, () => ({
      out: String(r.int(0, 1)),
      next: [r.int(0, core - 1), r.int(0, core - 1)],
    }));
    const names = [...'ABCDEF'].slice(0, total);
    const copies = (s: number) => names.filter((_, i) => origin[i] === s);
    const rows = Object.fromEntries(
      names.map((name, i) => {
        const b = base[origin[i]];
        return [name, { out: b.out, next: b.next.map((s) => r.pick(copies(s))) }];
      }),
    );
    const machine = fsmFromTable('moore', ['X'], ['Z'], rows);
    const classes = partitionRefinement(machine).at(-1)!;
    if (reachable(machine).size === total && classes.length === core) return { machine, classes };
  }
}

/** Reads groups such as "A C, B D". States that are not mentioned stand alone. */
export function checkStates(p: StatesProblem, text: string): Verdict {
  const names = p.machine.states.map((s) => s.name);
  const groups = text
    .toUpperCase()
    .split(/[,;()]+/)
    .map((g) => [...g.replace(/[^A-Z0-9]/g, '')])
    .filter((g) => g.length);
  if (!groups.length) return wrong('List the groups of equivalent states, for example: A C, B E.');
  const used = groups.flat();
  const unknown = used.find((s) => !names.includes(s));
  if (unknown) return wrong(`${unknown} is not a state in this table.`);
  if (new Set(used).size !== used.length) return wrong('A state can be in only one group.');
  const classOf = (s: string) => p.classes.find((c) => c.includes(s))!;
  for (const g of groups)
    for (const s of g)
      if (classOf(s) !== classOf(g[0])) return wrong(`${g[0]} and ${s} are not equivalent.`);
  const size = (s: string) => groups.find((g) => g.includes(s))?.length ?? 1;
  const missed = p.classes.find((c) => c.some((s) => size(s) < c.length));
  if (missed) return close('Those states are equivalent, but there are more pairs to merge.');
  return right(`Correct. The machine reduces from ${names.length} states to ${p.classes.length}.`);
}

/* Derive an excitation equation */

export interface ExcitationProblem {
  machine: Fsm;
  synth: FsmSynthesis;
  ff: FFType;
  /** The requested flip-flop input, for example JA, and its function of A, B and X. */
  pin: string;
  func: BoolFunc;
}

/** Textbook names for the two state bits. Single letters can be typed in an expression. */
export const STATE_LETTERS = ['A', 'B'];

export function excitationProblem(seed: number): ExcitationProblem {
  const r = rng(seed);
  for (;;) {
    const n = r.pick([3, 4]);
    const names = Array.from({ length: n }, (_, i) => `S${i}`);
    const rows = Object.fromEntries(
      names.map((s) => [s, { out: String(r.int(0, 1)), next: [r.pick(names), r.pick(names)] }]),
    );
    const machine = fsmFromTable('moore', ['X'], ['Z'], rows);
    const ff = r.pick(['D', 'T', 'JK'] as const);
    const synth = synthesizeFsm(machine, ff, 'binary');
    const choices = synth.equations.filter((e) => e.func && e.cover.cubes.length && e.name !== 'Z');
    const usable = choices.filter((e) => literalCount(e.cover.cubes) >= 2);
    if (reachable(machine).size !== n || !usable.length) continue;
    const eq = r.pick(usable);
    const pin = eq.name.replace('1', STATE_LETTERS[0]).replace('0', STATE_LETTERS[1]);
    return {
      machine,
      synth,
      ff,
      pin,
      func: { vars: [...STATE_LETTERS, 'X'], cells: eq.func!.cells },
    };
  }
}

/* Clock timing */

export function timingProblem(seed: number): TimingParams {
  const r = rng(seed);
  const tcqMin = r.int(1, 2);
  const logicMin = r.int(1, 3);
  const params = {
    tcqMin,
    tcqMax: tcqMin + r.int(0, 2),
    logicMin,
    logicMax: logicMin + r.int(2, 8),
    setup: r.int(1, 2),
    hold: r.int(1, 2),
    skew: r.int(-2, 3),
    period: 0,
  };
  return { ...params, period: analyzeTiming(params).minPeriod + r.int(-1, 3) };
}

export function checkTiming(p: TimingParams, fMax: string, holdSlack: string): Verdict {
  const want = analyzeTiming(p);
  const [f, h] = [parseFloat(fMax), parseFloat(holdSlack.replace('−', '-'))];
  if (!Number.isFinite(f) || !Number.isFinite(h)) return wrong('Fill in both numbers.');
  const okF = Math.abs(f - want.fMax) <= want.fMax * 0.01;
  const okH = Math.abs(h - want.holdSlack) < 0.01;
  if (okF && okH) return right('Both are correct.');
  if (!okF && Math.abs(f - want.minPeriod) < 0.01)
    return wrong('That is the minimum period. The frequency in MHz is 1000 divided by it.');
  if (!okF && !okH) return wrong('Neither number is right yet. Check the sign of the skew.');
  return okF
    ? wrong('The frequency is right. The hold slack is not: use the fastest delays.')
    : wrong('The hold slack is right. The frequency is not: use the slowest delays.');
}

/** Short texts for the solution of a hazard problem. */
export const hazardTerms = (p: HazardProblem) => p.fix.map((c) => formatCube(c, p.vars, 'SOP'));
