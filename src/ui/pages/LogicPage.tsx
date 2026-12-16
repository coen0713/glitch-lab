import { useMemo, useRef, useState } from 'react';
import { cubeKey, formatCover, formatCube, literalCount } from '../../engine/boolean/cube';
import {
  canonicalText,
  funcFromExpr,
  funcFromTerms,
  outputName,
  termListText,
} from '../../engine/boolean/func';
import { minimize } from '../../engine/boolean/minimize';
import { parseExpr, parseTermList } from '../../engine/boolean/parser';
import { minimizationSteps } from '../../engine/boolean/steps';
import { MAX_VARS, type BoolFunc, type Cell, type Cube } from '../../engine/boolean/types';
import { settle } from '../../engine/netlist/analyze';
import { synthesize } from '../../engine/netlist/synth';
import { verilogExports } from '../exports';
import { chosenCover, setFunction, useLab } from '../../state/store';
import { Choice, Field } from '../components/Field';
import { KMap, type KMapGroup } from '../components/KMap';
import { ExportMenu, Panel } from '../components/Panel';
import { Schematic } from '../components/Schematic';
import { TruthTable } from '../components/TruthTable';
import { groupColor } from '../palette';

const NEXT: Record<string, Cell> = { '0': 1, '1': 'X', X: 0 };

/** Adds a variable the function ignores, or drops the last one by fixing it at 0. */
function resize(f: BoolFunc, n: number): BoolFunc {
  let { vars, cells } = f;
  while (vars.length < n) {
    const name = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(
      (c) => !vars.includes(c) && c > vars.at(-1)!,
    );
    vars = [...vars, name ?? '?'];
    cells = cells.flatMap((c) => [c, c]);
  }
  while (vars.length > n) {
    vars = vars.slice(0, -1);
    cells = cells.filter((_, m) => m % 2 === 0);
  }
  return { vars, cells };
}

export function LogicPage() {
  const doc = useLab((s) => s.doc.logic);
  const update = useLab((s) => s.update);
  const setTab = useLab((s) => s.setTab);
  const { func, form } = doc;
  const { vars } = func;
  const out = outputName(vars);
  const [step, setStep] = useState<number | null>(null);
  const [inputs, setInputs] = useState<Record<string, 0 | 1>>({});
  const [focus, setFocus] = useState<Cube | null>(null);
  const kmapRef = useRef<SVGSVGElement>(null);
  const schematicRef = useRef<SVGSVGElement>(null);

  const sop = useMemo(() => minimize(func, 'SOP'), [func]);
  const pos = useMemo(() => minimize(func, 'POS'), [func]);
  const min = form === 'SOP' ? sop : pos;
  const cover = chosenCover(min, doc.choice);
  const steps = useMemo(() => minimizationSteps({ ...min, cover }), [min, cover]);
  const netlist = useMemo(
    () => synthesize([{ name: out, vars, cover }], doc.style),
    [out, vars, cover, doc.style],
  );
  const env = Object.fromEntries(vars.map((v) => [v, inputs[v] ?? 0]));
  const values = settle(netlist, env);
  const live = vars.reduce((m, v) => m * 2 + env[v], 0);

  const inCover = new Map(cover.cubes.map((c, i) => [cubeKey(c), i]));
  let spare = cover.cubes.length;
  const colorOf = new Map(min.primes.map((c) => [cubeKey(c), inCover.get(cubeKey(c)) ?? spare++]));
  const essential = new Set(min.essential.map((e) => cubeKey(e.cube)));

  const current = step === null ? null : steps[Math.min(step, steps.length - 1)];
  const isFocus = (c: Cube, f?: Cube | null) => !!f && cubeKey(c) === cubeKey(f);
  const shown =
    current?.groups ??
    (focus && !inCover.has(cubeKey(focus)) ? [...cover.cubes, focus] : cover.cubes);
  const groups: KMapGroup[] = shown.map((cube) => ({
    cube,
    color: colorOf.get(cubeKey(cube)) ?? 0,
    strong: isFocus(cube, current?.focus ?? focus),
    faded: !!(current?.focus ?? focus) && !isFocus(cube, current?.focus ?? focus),
  }));

  const toggleCell = (m: number) => {
    setStep(null);
    setFunction({ vars, cells: func.cells.map((c, i) => (i === m ? NEXT[c] : c)) });
  };
  const setExpr = (text: string) => {
    const f = funcFromExpr(parseExpr(text));
    setStep(null);
    setFunction(f.vars.length ? f : { vars: ['A'], cells: [f.cells[0], f.cells[0]] }, text);
  };
  const setTerms = (text: string) => {
    const f = funcFromTerms(parseTermList(text, vars.length), vars);
    setStep(null);
    setFunction(f);
  };

  return (
    <div className="logic-page">
      <aside className="side">
        <Panel title="Function">
          <Field
            label="Expression"
            value={doc.exprText}
            onCommit={setExpr}
            hint={"NOT is ' or ! or ~, OR is +, XOR is ^. Write AND as AB or A·B."}
          />
          <Field label="Minterms" value={termListText(func, 'minterm')} onCommit={setTerms} />
          <Field label="Maxterms" value={termListText(func, 'maxterm')} onCommit={setTerms} />
          <div className="row">
            <label htmlFor="var-count">Variables</label>
            <select
              id="var-count"
              value={vars.length}
              onChange={(e) => setFunction(resize(func, Number(e.target.value)))}
            >
              {Array.from({ length: MAX_VARS }, (_, i) => i + 1).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <span className="muted">{vars.join(' ')}</span>
          </div>
        </Panel>
        <Panel title="Truth table">
          <TruthTable func={func} out={out} onCell={toggleCell} marked={[live]} />
        </Panel>
      </aside>

      <div className="stack">
        <div className="split">
          <Panel
            title="K-map"
            actions={
              <>
                <button onClick={() => update('logic', { swapAxes: !doc.swapAxes })}>
                  Swap axes
                </button>
                <ExportMenu name="kmap" svg={kmapRef} />
              </>
            }
          >
            <KMap
              svgRef={kmapRef}
              func={func}
              name={out}
              groups={groups}
              marked={current?.cells}
              swapAxes={doc.swapAxes}
              onCell={toggleCell}
            />
            <p className="hint">Click a cell to change it: 0 → 1 → X (don&apos;t-care).</p>
          </Panel>

          <Panel
            title="Minimization"
            actions={
              <Choice
                label="Form"
                value={form}
                options={[
                  ['SOP', 'SOP (1s)'],
                  ['POS', 'POS (0s)'],
                ]}
                onChange={(v) => {
                  update('logic', { form: v, choice: 0 });
                  setStep(null);
                }}
              />
            }
          >
            <div className="steps" aria-live="polite">
              {current ? (
                <>
                  <p>
                    <b>
                      Step {Math.min(step!, steps.length - 1) + 1} of {steps.length}.{' '}
                      {current.title}.
                    </b>{' '}
                    {current.text}
                  </p>
                  <div className="row">
                    <button disabled={step === 0} onClick={() => setStep(step! - 1)}>
                      Back
                    </button>
                    <button
                      className="primary"
                      disabled={step! >= steps.length - 1}
                      onClick={() => setStep(step! + 1)}
                    >
                      Next step
                    </button>
                    <button onClick={() => setStep(null)}>Show result</button>
                  </div>
                </>
              ) : (
                <button className="primary" onClick={() => setStep(0)}>
                  Step through the grouping
                </button>
              )}
            </div>
            <dl className="results">
              <dt>Minimal SOP</dt>
              <dd data-testid="min-sop">
                {out} = {formatCover(form === 'SOP' ? cover : sop.cover, vars)}
              </dd>
              <dt>Minimal POS</dt>
              <dd data-testid="min-pos">
                {out} = {formatCover(form === 'POS' ? cover : pos.cover, vars)}
              </dd>
            </dl>
            <p className="muted">
              {cover.cubes.length} {cover.cubes.length === 1 ? 'term' : 'terms'},{' '}
              {literalCount(cover.cubes)} literals.
              {min.alternatives.length > 1 && (
                <>
                  {' '}
                  {min.alternatives.length} answers are equally minimal.{' '}
                  <button
                    onClick={() =>
                      update('logic', { choice: (doc.choice + 1) % min.alternatives.length })
                    }
                  >
                    Show another
                  </button>
                </>
              )}
            </p>
            <h3>Prime {form === 'SOP' ? 'implicants' : 'implicates'}</h3>
            <ul className="primes">
              {min.primes.map((c) => {
                const key = cubeKey(c);
                return (
                  <li
                    key={key}
                    className={inCover.has(key) ? '' : 'unused'}
                    onMouseEnter={() => setFocus(c)}
                    onMouseLeave={() => setFocus(null)}
                  >
                    <span
                      className="swatch"
                      style={{ background: groupColor(colorOf.get(key)!) }}
                    />
                    <code>{formatCube(c, vars, form)}</code>
                    {essential.has(key) ? (
                      <b className="tag">essential</b>
                    ) : (
                      !inCover.has(key) && <span className="tag">not needed</span>
                    )}
                  </li>
                );
              })}
            </ul>
            <details>
              <summary>Canonical forms</summary>
              <p className="formula">SOP: {canonicalText(func, 'SOP')}</p>
              <p className="formula">POS: {canonicalText(func, 'POS')}</p>
            </details>
          </Panel>
        </div>

        <Panel
          title="Circuit"
          actions={
            <>
              <Choice
                label="Gate style"
                value={doc.style}
                options={[
                  ['basic', form === 'SOP' ? 'AND-OR' : 'OR-AND'],
                  ['uniform', form === 'SOP' ? 'NAND-NAND' : 'NOR-NOR'],
                ]}
                onChange={(style) => update('logic', { style })}
              />
              <button
                onClick={() => {
                  update('hazards', { source: 'minimal', fixed: false });
                  setTab('hazards');
                }}
              >
                Check for hazards
              </button>
              <ExportMenu
                name="circuit"
                svg={schematicRef}
                extra={verilogExports(netlist, 'circuit')}
              />
            </>
          }
        >
          <Schematic
            svgRef={schematicRef}
            netlist={netlist}
            values={values}
            onToggle={(v) => setInputs({ ...env, [v]: env[v] ? 0 : 1 } as Record<string, 0 | 1>)}
            label="Circuit built from the minimized expression"
          />
          <p className="hint">
            Click an input to flip it. Thick green wires carry 1 and thin gray wires carry 0. The
            matching truth table row is highlighted.
          </p>
        </Panel>
      </div>
    </div>
  );
}
