import { describe, expect, it } from 'vitest';
import { demoCondition, demoLogs, demoScores } from '../src/lib/demo';
import { truthTable } from '../src/lib/knapsack';
import { parse } from '../src/lib/notation';
import { run } from '../src/lib/runner';
import { MAX, OPEN_ITEMS, type TestData, itemScoresCsv, resultsCsv, scoreKey, summarize, totals } from '../src/lib/scoring';
import { susScore } from '../src/pages/Survey';
import { STUDY_COMPLETE, explainComplete } from '../src/pages/Study';

const test = (phase: 'pre' | 'post', answers: Record<string, unknown>, trace = 2, debugLine = true): TestData => ({ phase, form: 'A', auto: { trace, debugLine }, answers });

describe('Unit Check scoring', () => {
  it('totals 21 points: 4 + 1 + 8 open items × 2', () => {
    expect(OPEN_ITEMS).toHaveLength(8);
    expect(MAX.total).toBe(21);
  });

  it('waits for every non-blank open answer to be scored', () => {
    const t = test('pre', { explain1: 'x', explain2: '', debugFix: 'y', design: { state: 's' } });
    const scores: Record<string, number> = { [scoreKey('a', 'pre', 'explain1')]: 2 };
    expect(totals('a', t, scores).total).toBeNull();
    scores[scoreKey('a', 'pre', 'debugFix')] = 1;
    scores[scoreKey('a', 'pre', 'design.state')] = 0;
    // explain2 and four design slots are blank, so they count as 0.
    expect(totals('a', t, scores)).toEqual({ auto: 3, open: 3, scored: 8, total: 6 });
  });

  it('exports one row per learner and one row per item, quoting commas', () => {
    const rows = [{ who: 'bessie', condition: 'view' as const, pre: test('pre', { explain1: 'a, b' }), sus: 75 }];
    const wide = resultsCsv(rows, {}).trim().split('\n');
    expect(wide[0]).toBe('learner,condition,pre_form,pre_trace,pre_debug_line,pre_open,pre_total,post_form,post_trace,post_debug_line,post_open,post_total,sus');
    expect(wide[1]).toBe('bessie,view,A,2,1,,,,,,,,75');
    const long = itemScoresCsv(rows, { [scoreKey('bessie', 'pre', 'explain1')]: 1 }, 'GZ').trim().split('\n');
    expect(long).toHaveLength(1 + 8);
    expect(long[1]).toBe('GZ,bessie,view,pre,A,explain1,1,"a, b"');
  });
});

describe('System Usability Scale', () => {
  it('scores 0, 50 and 100 at the extremes and the middle', () => {
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
  });
});

describe('Study (view-only) explanations', () => {
  it('the complete-knapsack walk-through ends at the right answer and says when an item repeats', () => {
    const t = truthTable(STUDY_COMPLETE, 'complete', 'atMost');
    const r = run(STUDY_COMPLETE, { dims: 1, base: 'zeros', transition: { kind: 'formula', node: parse('max(dp[j], dp[j-w[i]] + v[i])', 1) }, order: { dims: 1, jDir: 'up', jFrom: 'w' } }, 'complete', t);
    expect(r.rootId).toBeNull();
    const last = r.writes.filter((w) => w.j === STUDY_COMPLETE.W).pop()!;
    expect(last.value).toBe(t[STUDY_COMPLETE.items.length][STUDY_COMPLETE.W]);
    const dp4 = r.writes.find((w) => w.pass === 1 && w.j === 4)!;
    const e = explainComplete(r, dp4);
    expect(e.text).toContain('already updated for item 1');
    expect(e.formula).toBe('dp[4] = max(0, dp[2] + 3) = max(0, 3 + 3) = 6');
  });
});

describe('demo data', () => {
  it('splits learners between versions with both forms in each, and is marked as demo', () => {
    const logs = demoLogs();
    expect(logs.every((l) => l.demo)).toBe(true);
    for (const c of ['full', 'view'] as const) {
      const arm = logs.filter((l) => l.condition === c);
      expect(arm.length).toBeGreaterThanOrEqual(4);
      const forms = new Set(arm.map((l) => l.events.find((e) => e.type === 'test_submit')!.data.form));
      expect(forms).toEqual(new Set(['A', 'B']));
    }
    expect(demoCondition(1)).toBe('full');
    expect(demoCondition(3)).toBe('view');
  });

  it('view-only demo learners never predict, build or write', () => {
    for (const l of demoLogs().filter((x) => x.condition === 'view')) {
      expect(l.events.some((e) => ['predict_submit', 'build_run', 'write_run', 'self_explain'].includes(e.type))).toBe(false);
    }
  });

  it('demo scores make every demo test fully scored', () => {
    const scores = demoScores();
    const rows = demoLogs().map((l) => ({
      who: l.nickname,
      condition: l.condition,
      pre: l.events.find((e) => e.data.phase === 'pre')!.data as unknown as TestData,
      post: l.events.find((e) => e.data.phase === 'post')!.data as unknown as TestData,
    }));
    for (const r of rows) {
      expect(totals(r.who, r.pre, scores).total).not.toBeNull();
      expect(totals(r.who, r.post, scores).total).not.toBeNull();
    }
    const sum = summarize(rows, scores);
    expect(sum.map((a) => a.complete)).toEqual([6, 4]);
  });
});
