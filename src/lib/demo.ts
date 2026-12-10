// Synthetic demo logs for the error board, so reviewers can see it with data in it.
// Every file is marked demo: true and every learner is named "Demo learner N".
// The numbers are invented and are not results.

import type { Code } from './codes';
import { WATCH_QUESTIONS } from './content';
import type { LogEvent, LogFile } from './log';
import { mulberry32, type Rng, randInt } from './rng';

function weighted<T>(rng: Rng, pairs: [T, number][]): T {
  const total = pairs.reduce((a, [, w]) => a + w, 0);
  let x = rng() * total;
  for (const [v, w] of pairs) {
    x -= w;
    if (x <= 0) return v;
  }
  return pairs[pairs.length - 1][0];
}

const PREDICT_ERRORS: [Code, number][] = [
  ['CURRENT_ROW', 9],
  ['MISSING_TAKE', 6],
  ['MISSING_DEP', 5],
  ['NO_WEIGHT_SUBTRACT', 4],
  ['NEG_CAPACITY', 4],
  ['ALWAYS_TAKE', 3],
  ['NEIGHBOR_COPY', 2],
  ['EXTRA_DEP', 2],
  ['OTHER', 3],
];
const BUILD_ERRORS: [Code, number][] = [
  ['BASE_MISFIT', 5],
  ['CURRENT_ROW', 4],
  ['READ_BEFORE_WRITE', 2],
  ['GREEDY_RATIO', 3],
  ['STATE_KIND', 3],
  ['ANSWER_LOCATION', 2],
  ['WRONG_SLOT', 2],
];
const WRITE_ERRORS: [Code, number][] = [
  ['NEG_CAPACITY', 5],
  ['CURRENT_ROW', 4],
  ['LOOP_FORWARD_01', 6],
  ['LOOP_BACKWARD_COMPLETE', 4],
  ['ALWAYS_TAKE', 1],
];

/** Demo answers per form, from best to worst: rubric 2, 1, 0, then blank. */
const ANSWERS = {
  A: {
    explain1: ['the best value with items 1..i and total weight at most j', 'max value for capacity j', 'the answer for j', ''],
    explain2: ['so dp[j-w[i]] is still the old value from before item i, and item i is used once', 'otherwise item i is counted again', 'because that is how the template goes', ''],
    debugFix: ['for j = W down to w[i]:', 'for j = W down to 0:', 'for j = w[i] to W:', ''],
    design: {
      state: ['dp[s] = number of sets of coins 1..i that add up to exactly s', 'dp[s] = ways to make s', 'dp[i][s] = best value for s', ''],
      base: ['dp[0] = 1, the empty set; dp[s] = 0 for s > 0', 'dp[0] = 0', 'all ones', ''],
      transition: ['dp[s] = dp[s] + dp[s - c[i]] when s >= c[i]', 'dp[s] += dp[s - c[i]] (no bound check)', 'dp[s] = max(dp[s], dp[s - c[i]] + 1)', ''],
      order: ['for each coin i: s from S down to c[i]', 's from S down to 0', 's from c[i] up to S', ''],
      answer: ['dp[S]', 'dp[S] - 1', 'max of dp', ''],
    },
  },
  B: {
    explain1: ['the best value with items 1..i, each any number of times, total weight at most j', 'max value for capacity j', 'the answer for j', ''],
    explain2: ['upward, dp[j-w[i]] may already include item i, which allows it again', 'so items can repeat', 'because that is how the template goes', ''],
    debugFix: ['for j = w[i] to W:', 'for j = 0 to W:', 'for j = W down to w[i]:', ''],
    design: {
      state: ['dp[s] = fewest coins that add up to exactly s, or infinity if impossible', 'dp[s] = coins for s', 'dp[s] = number of ways to make s', ''],
      base: ['dp[0] = 0, dp[s] = infinity for s > 0', 'dp[0] = 0, others 0', 'dp[0] = 1', ''],
      transition: ['dp[s] = min(dp[s], dp[s - c[i]] + 1)', 'dp[s] = dp[s - c[i]] + 1', 'dp[s] += dp[s - c[i]]', ''],
      order: ['for each coin i: s from c[i] up to S', 's from 0 up to S (reads below 0)', 's from S down to c[i]', ''],
      answer: ['dp[S], impossible if infinity', 'dp[S]', 'min of dp', ''],
    },
  },
};

/**
 * Demo learners alternate between the two versions in pairs (1, 2 full; 3, 4 view-only; …),
 * so each version gets both pretest forms. The same skill model drives both versions:
 * no difference between them is built in.
 */
export function demoCondition(k: number): 'full' | 'view' {
  return k % 4 === 1 || k % 4 === 2 ? 'full' : 'view';
}

function openAnswers(rng: Rng, skill: number, form: 'A' | 'B') {
  const pick = (xs: string[]) => xs[Math.min(3, Math.max(0, Math.floor((1 - skill) * 2.6 + rng() * 1.4)))];
  const f = ANSWERS[form];
  return {
    explain1: pick(f.explain1),
    explain2: pick(f.explain2),
    debugFix: pick(f.debugFix),
    design: Object.fromEntries(Object.entries(f.design).map(([slot, xs]) => [slot, pick(xs)])),
  };
}

export function demoLogs(count = 10): LogFile[] {
  const files: LogFile[] = [];
  for (let k = 1; k <= count; k++) {
    const rng = mulberry32(9000 + k);
    const skill = rng(); // 0 = struggling, 1 = strong
    const condition = demoCondition(k);
    let t = Date.UTC(2026, 10, 2, 1, 0, 0) + k * 60000;
    const events: LogEvent[] = [];
    const push = (type: LogEvent['type'], step: string, data: Record<string, unknown>, codes: Code[] = []) => {
      t += randInt(rng, 10, 90) * 1000;
      events.push({ t, type, step, codes, data });
    };
    const preForm = k % 2 ? 'A' : 'B';
    const postForm = preForm === 'A' ? 'B' : 'A';
    push('test_submit', 'pre', {
      phase: 'pre',
      form: preForm,
      auto: { trace: Math.min(4, Math.floor(skill * 4.5)), debugLine: rng() < skill },
      answers: openAnswers(rng, skill * 0.7, preForm),
    });
    if (condition === 'view') {
      push('step_done', 'p1-watch', { seconds: randInt(rng, 400, 700) });
      for (const step of ['v-table', 'v-array', 'v-complete']) push('step_done', step, { seconds: randInt(rng, 600, 1200), viewed: 40, of: 40 });
      for (const step of ['p1-watch', 'v-table', 'v-array', 'v-complete']) push('effort', step, { rating: Math.max(1, Math.min(9, 3 + Math.round((0.5 - skill) * 3) + randInt(rng, -1, 1))) });
    } else {
    for (const q of Object.values(WATCH_QUESTIONS)) {
      const right = rng() < 0.45 + 0.5 * skill;
      const wrongs = q.options.map((o, i) => ({ o, i })).filter((x) => !x.o.correct);
      const pick = right ? q.options.findIndex((o) => o.correct) : wrongs[randInt(rng, 0, wrongs.length - 1)].i;
      push('self_explain', 'p1-watch', { qid: q.id, choice: pick, correct: right, firstTry: true }, right ? [] : [q.options[pick].code!]);
    }
    const submits = randInt(rng, 6, 12);
    for (let s = 0; s < submits; s++) {
      const correct = rng() < 0.4 + 0.5 * skill;
      push('predict_submit', 'p1-predict', { view: '2d', cell: [randInt(rng, 1, 4), randInt(rng, 1, 6)], correct, try: 1 }, correct ? [] : [weighted(rng, PREDICT_ERRORS)]);
    }
    push('predict_mastery', 'p1-predict', {});
    for (let r = randInt(rng, 1, 4); r > 0; r--) push('build_run', 'p1-build', { status: 'checked', pass: r === 1 }, r === 1 ? [] : [weighted(rng, BUILD_ERRORS)]);
    for (let r = randInt(rng, 1, 3); r > 0; r--) push('write_run', 'p1-write', { pass: r === 1 }, r === 1 ? [] : [weighted(rng, WRITE_ERRORS)]);
    const guessRight = rng() < 0.3 + 0.4 * skill;
    push('forward_predict', 'p2-predict', { guess: guessRight ? 4 : randInt(rng, 5, 6), answer: 4, correct: guessRight }, guessRight ? [] : ['LOOP_FORWARD_01']);
    for (let r = randInt(rng, 1, 3); r > 0; r--) push('write_run', 'p2-write', { pass: r === 1 }, r === 1 ? [] : [weighted(rng, WRITE_ERRORS)]);
    for (let r = randInt(rng, 1, 3); r > 0; r--) push('write_run', 'p3-write', { pass: r === 1 }, r === 1 ? [] : ['LOOP_BACKWARD_COMPLETE']);
    for (const step of ['p1-watch', 'p1-predict', 'p1-build', 'p1-write']) {
      const base = { 'p1-watch': 3, 'p1-predict': 5, 'p1-build': 6, 'p1-write': 7 }[step]!;
      push('effort', step, { rating: Math.max(1, Math.min(9, base + Math.round((0.5 - skill) * 3) + randInt(rng, -1, 1))) });
    }
    const slots = ['state', 'base', 'transition', 'order', 'answer'];
    push('articulate', 'p1-explain', {
      rating: Object.fromEntries(slots.map((s) => [s, rng() < 0.35 + 0.5 * skill ? 'same' : rng() < 0.6 ? 'partly' : 'missed'])),
    });
    push('reflection', 'reflect', { slot: weighted(rng, [['transition', 5], ['order', 4], ['state', 3], ['base', 1], ['answer', 1]]) });
    }
    push('test_submit', 'post', {
      phase: 'post',
      form: postForm,
      auto: { trace: Math.min(4, Math.floor(1 + skill * 3.6)), debugLine: rng() < 0.4 + 0.5 * skill },
      answers: openAnswers(rng, Math.min(1, skill * 0.7 + 0.25), postForm),
    });
    const items = Array.from({ length: 10 }, (_, q) => {
      const positive = q % 2 === 0;
      const lean = randInt(rng, 3, 5) - (rng() < 0.2 ? 1 : 0);
      return positive ? lean : 6 - lean;
    });
    push('survey', 'survey', {
      sus: 2.5 * items.reduce((a, x, q) => a + (q % 2 === 0 ? x - 1 : 5 - x), 0),
      items,
      role: 'Student learning DP',
      helped: ['', 'Seeing the arrows for skip and take', 'The run on 206 tables', ''][randInt(rng, 0, 3)],
      confusing: ['', 'The notation palette at first', '', 'Too many steps in Watch'][randInt(rng, 0, 3)],
      condition,
    });
    files.push({ app: 'dp-lens', version: 1, nickname: `Demo learner ${k}`, sessionId: `demo-${k}`, exportedAt: new Date(t).toISOString(), condition, demo: true, events });
  }
  return files;
}

/**
 * Rubric scores for the demo learners, as an invented rater would give them: the first
 * answer in each list is the anchor answer (2), the second a flawed one (1), the rest 0.
 */
export function demoScores(count = 10): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of demoLogs(count)) {
    for (const e of f.events) {
      if (e.type !== 'test_submit') continue;
      const phase = e.data.phase as string;
      const key = ANSWERS[e.data.form as 'A' | 'B'];
      const a = e.data.answers as { explain1: string; explain2: string; debugFix: string; design: Record<string, string> };
      const score = (item: string, ans: string, list: string[]) => {
        const idx = list.indexOf(ans);
        if (ans !== '' && idx >= 0) out[`${f.nickname}|${phase}|${item}`] = [2, 1, 0][idx];
      };
      score('explain1', a.explain1, key.explain1);
      score('explain2', a.explain2, key.explain2);
      score('debugFix', a.debugFix, key.debugFix);
      for (const [slot, ans] of Object.entries(a.design)) score(`design.${slot}`, ans, key.design[slot as keyof typeof key.design]);
    }
  }
  return out;
}
