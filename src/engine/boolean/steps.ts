import { covers, cubeMinterms, formatCover, formatCube } from './cube';
import { outputName } from './func';
import type { Minimization } from './minimize';
import type { Cube } from './types';

export interface Step {
  title: string;
  text: string;
  /** Groups to draw on the K-map at this step. */
  groups: Cube[];
  /** The group this step introduces, if any. */
  focus?: Cube;
  /** Cells to emphasize. */
  cells: number[];
}

/** One-line explanations that walk from the filled map to the final expression. */
export function minimizationSteps(m: Minimization): Step[] {
  const n = m.vars.length;
  const digit = m.form === 'SOP' ? '1' : '0';
  const out = outputName(m.vars);
  const result = formatCover(m.cover, m.vars);
  const name = (c: Cube) => formatCube(c, m.vars, m.form);
  if (!m.primes.length)
    return [
      {
        title: `No ${digit}s to group`,
        text: `The map has no ${digit}s, so ${out} = ${result}.`,
        groups: [],
        cells: [],
      },
    ];

  const steps: Step[] = [
    {
      title: `Find every prime ${m.form === 'SOP' ? 'implicant' : 'implicate'}`,
      text: `Grow each group of ${digit}s as large as possible, using X cells when they help. There are ${m.primes.length}: ${m.primes.map(name).join(', ')}.`,
      groups: m.primes,
      cells: [],
    },
  ];
  const groups: Cube[] = [];
  for (const { cube, because } of m.essential) {
    groups.push(cube);
    steps.push({
      title: `${name(cube)} is essential`,
      text: `Only ${name(cube)} can cover cell ${because}, so this group must be in the answer.`,
      groups: [...groups],
      focus: cube,
      cells: [because],
    });
  }
  if (!m.uncovered.length) {
    steps.push({
      title: 'Everything is covered',
      text: `The essential groups already cover every ${digit}, so no more are needed.`,
      groups: [...groups],
      cells: [],
    });
  } else {
    const ties = m.alternatives.length > 1 ? ` (${m.alternatives.length} choices tie)` : '';
    steps.push({
      title: 'Find what is left',
      text: `Still uncovered: ${m.uncovered.join(', ')}. Petrick's method finds the cheapest groups for them${ties}.`,
      groups: [...groups],
      cells: m.uncovered,
    });
    for (const cube of m.extra) {
      const gain = cubeMinterms(cube, n).filter(
        (c) => m.uncovered.includes(c) && !groups.some((g) => covers(g, c)),
      );
      groups.push(cube);
      steps.push({
        title: `Add ${name(cube)}`,
        text: `${name(cube)} covers ${gain.length > 1 ? 'cells' : 'cell'} ${gain.join(', ')}.`,
        groups: [...groups],
        focus: cube,
        cells: gain,
      });
    }
  }
  steps.push({
    title: 'Write the expression',
    text:
      m.form === 'SOP'
        ? `Each group becomes a product term, and the terms are ORed: ${out} = ${result}.`
        : `Each group of 0s becomes a sum term, and the sums are ANDed: ${out} = ${result}.`,
    groups: [...groups],
    cells: [],
  });
  return steps;
}
