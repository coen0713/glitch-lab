import { useMemo } from 'react';
import { mealy101 } from '../../engine/examples/machines';
import { analyzeCircuit, MAX_ANALYZE } from '../../engine/fsm/analyze';
import { comboCount, comboText, nameOf, type Fsm } from '../../engine/fsm/model';
import { synthesizeFsm } from '../../engine/fsm/synth';
import { checkNetlist, topoGates } from '../../engine/netlist/analyze';
import { circuitToNetlist, type Circuit } from '../../engine/netlist/circuit';
import { useLab } from '../../state/store';
import { CircuitEditor } from '../components/CircuitEditor';
import { Panel } from '../components/Panel';
import { StateDiagram } from '../components/StateDiagram';
import { netlistToCircuit } from '../layout/toCircuit';

const PARTS = [
  'IN',
  'OUT',
  'FF_D',
  'FF_T',
  'FF_JK',
  'FF_SR',
  'NOT',
  'AND',
  'OR',
  'NAND',
  'NOR',
  'XOR',
  'XNOR',
  'CONST1',
] as const;

const exampleCircuit = (): Circuit =>
  netlistToCircuit(synthesizeFsm(mealy101(), 'JK', 'binary').netlist);

export function AnalysisPage() {
  const stored = useLab((s) => s.doc.analysis.circuit);
  const update = useLab((s) => s.update);
  const setSeqTab = useLab((s) => s.setSeqTab);
  const example = useMemo(exampleCircuit, []);
  const circuit = stored.nodes.length ? stored : example;
  const netlist = useMemo(() => {
    const n = circuitToNetlist(circuit);
    // Highest flip-flop first, the way state codes are normally written: Q1Q0.
    const ffs = [...n.ffs].sort((a, b) => b.q.localeCompare(a.q, undefined, { numeric: true }));
    return { ...n, ffs };
  }, [circuit]);

  const problem = useMemo(() => {
    const free = netlist.inputs.length - (netlist.ffs.length ? 1 : 0);
    if (!netlist.ffs.length) return 'Add at least one flip-flop.';
    if (netlist.ffs.length > MAX_ANALYZE.ffs) return `Use at most ${MAX_ANALYZE.ffs} flip-flops.`;
    if (free > MAX_ANALYZE.inputs) return `Use at most ${MAX_ANALYZE.inputs} inputs.`;
    if (topoGates(netlist).loop.length) return 'Feedback must go through a flip-flop.';
    return checkNetlist(netlist)[0] ?? null;
  }, [netlist]);
  const result = useMemo(() => (problem ? null : analyzeCircuit(netlist)), [problem, netlist]);
  const order = netlist.ffs.map((f) => f.q).join('');
  const fits = result && result.fsm.inputs.length <= 2 && result.fsm.outputs.length <= 2;

  return (
    <div className="stack">
      <Panel
        title="Flip-flop circuit"
        actions={
          <button onClick={() => update('analysis', { circuit: { nodes: [], wires: [] } })}>
            Load the example
          </button>
        }
      >
        <CircuitEditor
          circuit={circuit}
          onChange={(c) => update('analysis', { circuit: c })}
          palette={[...PARTS]}
        />
        <p className="hint">All flip-flops share one rising-edge clock, which is not drawn.</p>
      </Panel>
      {problem && <p className="note-box">{problem}</p>}
      {result && (
        <div className="split">
          <Panel title="1. Equations and state table">
            <ul className="equations">
              {result.equations.map((e) => (
                <li key={e.name}>
                  <code>
                    {e.name} = {e.text}
                  </code>
                </li>
              ))}
            </ul>
            <ReadOnlyTable m={result.fsm} head={order} />
          </Panel>
          <Panel
            title="2. State diagram"
            actions={
              <button
                disabled={!fits}
                onClick={() => {
                  update('fsm', { machine: result.fsm, useReduced: false, custom: {}, delays: {} });
                  setSeqTab('machines');
                }}
              >
                Open in the designer
              </button>
            }
          >
            <p>
              This is a <b>{result.fsm.kind === 'moore' ? 'Moore' : 'Mealy'}</b> machine:{' '}
              {result.fsm.kind === 'moore'
                ? 'no output depends directly on an input.'
                : 'an output depends directly on an input.'}
            </p>
            <StateDiagram machine={result.fsm} label="Recovered state diagram" maxWidth={560} />
            <p className="hint">States are named by their flip-flop values ({order}).</p>
          </Panel>
        </div>
      )}
    </div>
  );
}

function ReadOnlyTable({ m, head }: { m: Fsm; head: string }) {
  const n = m.inputs.length;
  const combos = Array.from({ length: comboCount(m) }, (_, k) => k);
  const x = (t: string) => t.replace(/-/g, 'X');
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Derived state table">
      <table>
        <thead>
          <tr>
            <th>{head}</th>
            {combos.map((k) => (
              <th key={k}>{n ? `${m.inputs.join('')}=${comboText(k, n)}` : 'Next'}</th>
            ))}
            {m.kind === 'moore' && m.outputs.length > 0 && <th>{m.outputs.join('')}</th>}
          </tr>
        </thead>
        <tbody>
          {m.states.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.name}</th>
              {combos.map((k) => (
                <td key={k}>
                  {x(nameOf(m, s.next[k].to))}
                  {m.kind === 'mealy' && m.outputs.length > 0 && ` / ${x(s.next[k].out)}`}
                </td>
              ))}
              {m.kind === 'moore' && m.outputs.length > 0 && <td>{x(s.out)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
