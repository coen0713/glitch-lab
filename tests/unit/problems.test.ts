import { describe, expect, it } from 'vitest';
import { formatCover } from '../../src/engine/boolean/cube';
import { funcFromExpr } from '../../src/engine/boolean/func';
import { minimize } from '../../src/engine/boolean/minimize';
import { parseExpr } from '../../src/engine/boolean/parser';
import {
  checkExpression,
  checkHazard,
  checkStates,
  checkTiming,
  checkWaveform,
  excitationProblem,
  hazardProblem,
  hazardTerms,
  minimizeProblem,
  statesProblem,
  timingProblem,
  waveformAnswer,
  waveformProblem,
} from '../../src/engine/problems/problems';
import { analyzeTiming } from '../../src/engine/timing/setupHold';

const SEEDS = Array.from({ length: 150 }, (_, i) => i * 7919 + 1);
const f = funcFromExpr(parseExpr("AB' + BC"));

describe('expression answers', () => {
  it('accepts any equivalent minimal form, not one exact string', () => {
    expect(checkExpression("CB + B'A", f, 'SOP').result).toBe('right');
    expect(checkExpression("F = A B' + C B", f, 'SOP').result).toBe('right');
  });
  it('separates equivalent from minimal', () => {
    const v = checkExpression("AB' + BC + AC", f, 'SOP');
    expect(v.result).toBe('close');
    expect(v.text).toContain('3 terms and 6 literals');
  });
  it('asks for the requested form', () => {
    expect(checkExpression("(A + B)(B' + C)", f, 'SOP').result).toBe('close');
    expect(checkExpression("(A + B)(B' + C)", f, 'POS').result).toBe('right');
  });
  it('names an input where a wrong answer fails', () => {
    const v = checkExpression("AB'", f, 'SOP');
    expect(v.result).toBe('wrong');
    expect(v.text).toContain('A=0, B=1, C=1');
  });
  it('explains bad input instead of failing', () => {
    expect(checkExpression('', f, 'SOP').result).toBe('wrong');
    expect(checkExpression('A + (B', f, 'SOP').result).toBe('wrong');
    expect(checkExpression('A + Q', f, 'SOP').text).toContain('Q');
  });
});

describe('generated problems', () => {
  it('are the same for the same seed', () => {
    expect(minimizeProblem(42)).toEqual(minimizeProblem(42));
    expect(statesProblem(42)).toEqual(statesProblem(42));
    expect(minimizeProblem(42)).not.toEqual(minimizeProblem(43));
  });
  it('accept their own solutions for many seeds', () => {
    for (const s of SEEDS) {
      const m = minimizeProblem(s);
      const best = formatCover(minimize(m.func, m.form).cover, m.func.vars);
      expect(checkExpression(best, m.func, m.form).result).toBe('right');

      const h = hazardProblem(s);
      expect(checkHazard(h, h.hazards[0].variable, hazardTerms(h).join(' + ')).result).toBe(
        'right',
      );

      const w = waveformProblem(s);
      const full = Object.fromEntries(w.unknown.map((n) => [n, waveformAnswer(w, n)]));
      expect(checkWaveform(w, full).result).toBe('right');
      expect(w.result.lastChange).toBeLessThan(w.end);

      const t = statesProblem(s);
      expect(checkStates(t, t.classes.map((c) => c.join(' ')).join(', ')).result).toBe('right');

      const e = excitationProblem(s);
      const eq = formatCover(minimize(e.func, 'SOP').cover, e.func.vars);
      expect(checkExpression(eq, e.func, 'either').result).toBe('right');

      const c = timingProblem(s);
      const r = analyzeTiming(c);
      expect(checkTiming(c, r.fMax.toFixed(1), String(r.holdSlack)).result).toBe('right');
    }
  });
  it('reject a wrong hazard input, term and state group', () => {
    const h = hazardProblem(1);
    expect(checkHazard(h, '', 'A').result).toBe('wrong');
    const t = statesProblem(1);
    const apart = t.classes
      .slice(0, 2)
      .map((c) => c[0])
      .join('');
    expect(checkStates(t, apart).result).toBe('wrong');
    expect(checkStates(t, 'A').result).toBe('close');
    expect(checkStates(t, 'AA').result).toBe('wrong');
  });
});
