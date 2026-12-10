// Unit Check scoring on the teacher page: the rubric scores a rater enters for the open
// parts, the totals, and the CSV files the evaluation analysis reads.
//
// Points: Trace 4 (auto) + Debug line 1 (auto) + Explain a 2 + Explain b 2 + Debug fix 2
// + Design 5 slots × 2 = 21.

import { SLOTS, type Slot } from './codes';

export type OpenItem = 'explain1' | 'explain2' | 'debugFix' | `design.${Slot}`;

export const OPEN_ITEMS: OpenItem[] = ['explain1', 'explain2', 'debugFix', ...SLOTS.map((s) => `design.${s}` as OpenItem)];

export const MAX = { trace: 4, debugLine: 1, open: 2 * OPEN_ITEMS.length, total: 4 + 1 + 2 * OPEN_ITEMS.length };

export type Phase = 'pre' | 'post';

/** Rubric scores by key `learner|phase|item`, each 0, 1 or 2. */
export type Scores = Record<string, number>;

export function scoreKey(who: string, phase: Phase, item: OpenItem): string {
  return `${who}|${phase}|${item}`;
}

/** What a test_submit event carries. */
export interface TestData {
  phase: Phase;
  form: 'A' | 'B';
  auto: { trace: number; debugLine: boolean };
  answers?: Record<string, unknown>;
  seconds?: number;
}

/** The learner's answer to one open item, as text. */
export function answerOf(t: TestData, item: OpenItem): string {
  const a = t.answers ?? {};
  if (item.startsWith('design.')) {
    const d = (a.design ?? {}) as Record<string, unknown>;
    return String(d[item.slice(7)] ?? '').trim();
  }
  return String(a[item] ?? '').trim();
}

export interface Totals {
  auto: number;
  open: number;
  /** How many open items have a score. */
  scored: number;
  /** The total out of 21, once every open item is scored; null before. */
  total: number | null;
}

/**
 * Blank open answers count as 0 without a rater, since there is nothing to judge.
 * Everything else waits for a score.
 */
export function totals(who: string, t: TestData, scores: Scores): Totals {
  const auto = (t.auto?.trace ?? 0) + (t.auto?.debugLine ? 1 : 0);
  let open = 0;
  let scored = 0;
  for (const item of OPEN_ITEMS) {
    const s = scores[scoreKey(who, t.phase, item)];
    if (typeof s === 'number') {
      open += s;
      scored++;
    } else if (answerOf(t, item) === '') {
      scored++;
    }
  }
  return { auto, open, scored, total: scored === OPEN_ITEMS.length ? auto + open : null };
}

export interface LearnerRow {
  who: string;
  condition: 'full' | 'view';
  pre?: TestData;
  post?: TestData;
  sus?: number;
}

function csvCell(x: unknown): string {
  const s = x === null || x === undefined ? '' : String(x);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

/** One row per learner: the file the ANCOVA in the evaluation plan reads. */
export function resultsCsv(rows: LearnerRow[], scores: Scores): string {
  const head = ['learner', 'condition', 'pre_form', 'pre_trace', 'pre_debug_line', 'pre_open', 'pre_total', 'post_form', 'post_trace', 'post_debug_line', 'post_open', 'post_total', 'sus'];
  const out: unknown[][] = [head];
  for (const r of rows) {
    const part = (t: TestData | undefined) => {
      if (!t) return ['', '', '', '', ''];
      const tt = totals(r.who, t, scores);
      return [t.form, t.auto?.trace ?? '', t.auto?.debugLine ? 1 : 0, tt.total === null ? '' : tt.open, tt.total ?? ''];
    };
    out.push([r.who, r.condition, ...part(r.pre), ...part(r.post), r.sus ?? '']);
  }
  return toCsv(out);
}

/** One row per rater, learner, test and open item: for a second rater and Cohen's kappa. */
export function itemScoresCsv(rows: LearnerRow[], scores: Scores, rater: string): string {
  const out: unknown[][] = [['rater', 'learner', 'condition', 'phase', 'form', 'item', 'score', 'answer']];
  for (const r of rows) {
    for (const t of [r.pre, r.post]) {
      if (!t) continue;
      for (const item of OPEN_ITEMS) {
        const s = scores[scoreKey(r.who, t.phase, item)];
        const ans = answerOf(t, item);
        out.push([rater, r.who, r.condition, t.phase, t.form, item, typeof s === 'number' ? s : ans === '' ? 0 : '', ans]);
      }
    }
  }
  return toCsv(out);
}

export interface ArmSummary {
  condition: 'full' | 'view';
  /** Learners in this arm. */
  n: number;
  /** Learners with both tests fully scored. */
  complete: number;
  pre: number | null;
  post: number | null;
  gain: number | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Descriptive means per arm, over learners whose two tests are fully scored. */
export function summarize(rows: LearnerRow[], scores: Scores): ArmSummary[] {
  return (['full', 'view'] as const).map((condition) => {
    const arm = rows.filter((r) => r.condition === condition);
    const pairs = arm
      .map((r) => [r.pre && totals(r.who, r.pre, scores).total, r.post && totals(r.who, r.post, scores).total] as const)
      .filter((p): p is [number, number] => typeof p[0] === 'number' && typeof p[1] === 'number');
    return {
      condition,
      n: arm.length,
      complete: pairs.length,
      pre: mean(pairs.map((p) => p[0])),
      post: mean(pairs.map((p) => p[1])),
      gain: mean(pairs.map((p) => p[1] - p[0])),
    };
  });
}

// Browser storage for the scores and the rater's name.

const SCORES_KEY = 'dplens.scores.v1';
const RATER_KEY = 'dplens.rater.v1';

export function loadScores(): Scores {
  try {
    return JSON.parse(localStorage.getItem(SCORES_KEY) ?? '{}') as Scores;
  } catch {
    return {};
  }
}

export function saveScores(s: Scores): void {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(s));
  } catch {
    // Storage blocked: scores last for this visit only.
  }
}

export function loadRater(): string {
  try {
    return localStorage.getItem(RATER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveRater(r: string): void {
  try {
    localStorage.setItem(RATER_KEY, r);
  } catch {
    // See saveScores().
  }
}

export function download(name: string, text: string, type = 'text/csv'): void {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
