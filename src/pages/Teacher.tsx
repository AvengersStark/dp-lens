// The teacher's error board: merge exported learner logs and see which misconceptions
// came up, how often, and for how many learners, to plan the in-class debrief.

import { Fragment } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { DesignNote } from '../components/DesignNote';
import { Badge, Callout, PageHead } from '../components/ui';
import { CODES, type Code, SLOTS, SLOT_LABEL, type Slot } from '../lib/codes';
import { WATCH_QUESTIONS, FORWARD_QUESTION } from '../lib/content';
import { demoLogs, demoScores } from '../lib/demo';
import { type LogFile, buildLogFile, parseLogFile } from '../lib/log';
import { ALL_STEPS } from '../lib/store';
import { RUBRIC } from '../lib/unitcheck';
import { SLOT_QUESTION } from '../lib/codes';
import {
  type LearnerRow,
  MAX,
  OPEN_ITEMS,
  type OpenItem,
  type Scores,
  type TestData,
  answerOf,
  download,
  itemScoresCsv,
  loadRater,
  loadScores,
  resultsCsv,
  saveRater,
  saveScores,
  scoreKey,
  summarize,
  totals,
} from '../lib/scoring';

type ModeFilter = 'all' | 'Watch' | 'Predict' | 'Build' | 'Write' | 'Test';

const STEP_MODE = Object.fromEntries(ALL_STEPS.map((s) => [s.id, s.mode]));
const QUESTIONS = Object.fromEntries([...Object.values(WATCH_QUESTIONS), FORWARD_QUESTION].map((q) => [q.id, q]));

interface CodeRow {
  code: Code;
  count: number;
  learners: Set<string>;
}

function aggregate(files: LogFile[], filter: ModeFilter) {
  const codes = new Map<Code, CodeRow>();
  const questions = new Map<string, { n: number; right: number; choices: number[] }>();
  const effort = new Map<string, { sum: number; n: number }>();
  const hardest: Record<Slot, number> = { state: 0, base: 0, transition: 0, order: 0, answer: 0 };
  const missedInExplain: Record<Slot, number> = { state: 0, base: 0, transition: 0, order: 0, answer: 0 };
  let predictN = 0;
  let predictRight = 0;
  let mastered = 0;
  const tests: LearnerRow[] = [];
  const surveys: { who: string; condition: string; sus: number; role: string; helped: string; confusing: string }[] = [];

  for (const f of files) {
    const who = f.nickname;
    const row: LearnerRow = { who, condition: f.condition ?? 'full' };
    let didMaster = false;
    for (const e of f.events) {
      const mode = STEP_MODE[e.step] ?? 'Other';
      if (filter === 'all' || mode === filter) {
        for (const c of e.codes) {
          const r = codes.get(c) ?? { code: c, count: 0, learners: new Set<string>() };
          r.count++;
          r.learners.add(who);
          codes.set(c, r);
        }
      }
      if (e.type === 'self_explain' && typeof e.data.choice === 'number' && e.data.firstTry !== false) {
        const q = QUESTIONS[e.data.qid as string];
        if (q) {
          const s = questions.get(q.id) ?? { n: 0, right: 0, choices: q.options.map(() => 0) };
          s.n++;
          if (e.data.correct) s.right++;
          s.choices[e.data.choice as number]++;
          questions.set(q.id, s);
        }
      }
      if (e.type === 'predict_submit' && e.data.try === 1) {
        predictN++;
        if (e.data.correct) predictRight++;
      }
      if (e.type === 'predict_mastery' && e.step === 'p1-predict') didMaster = true;
      if (e.type === 'effort' && typeof e.data.rating === 'number') {
        const r = effort.get(e.step) ?? { sum: 0, n: 0 };
        r.sum += e.data.rating;
        r.n++;
        effort.set(e.step, r);
      }
      if (e.type === 'reflection' && typeof e.data.slot === 'string') hardest[e.data.slot as Slot]++;
      if (e.type === 'articulate' && e.data.rating) {
        for (const [s, v] of Object.entries(e.data.rating as Record<string, string>)) if (v !== 'same') missedInExplain[s as Slot]++;
      }
      if (e.type === 'test_submit') {
        if (e.data.phase === 'pre') row.pre = e.data as unknown as TestData;
        if (e.data.phase === 'post') row.post = e.data as unknown as TestData;
      }
      if (e.type === 'survey' && typeof e.data.sus === 'number') {
        row.sus = e.data.sus;
        surveys.push({ who, condition: row.condition, sus: e.data.sus, role: String(e.data.role ?? ''), helped: String(e.data.helped ?? ''), confusing: String(e.data.confusing ?? '') });
      }
    }
    if (didMaster) mastered++;
    tests.push(row);
  }
  const ranked = [...codes.values()].sort((a, b) => b.count - a.count || b.learners.size - a.learners.size);
  return { ranked, questions, predictN, predictRight, mastered, tests, effort, hardest, missedInExplain, surveys };
}

function anchor(item: OpenItem, form: 'A' | 'B'): string {
  if (item.startsWith('design.')) {
    const slot = item.slice(7) as keyof (typeof RUBRIC.design)['A'];
    return `2: ${RUBRIC.design[form][slot]} 1: right idea with a flawed detail. 0: otherwise.`;
  }
  return RUBRIC[item as 'explain1' | 'explain2' | 'debugFix'][form];
}

const ITEM_LABEL: Record<OpenItem, string> = {
  explain1: 'Explain a (meaning of dp[j])',
  explain2: 'Explain b (loop direction)',
  debugFix: 'Debug b (fixed line)',
  'design.state': `Design · State (${SLOT_QUESTION.state})`,
  'design.base': `Design · Base case (${SLOT_QUESTION.base})`,
  'design.transition': `Design · Transition (${SLOT_QUESTION.transition})`,
  'design.order': `Design · Evaluation order (${SLOT_QUESTION.order})`,
  'design.answer': `Design · Answer (${SLOT_QUESTION.answer})`,
};

function ScoreTest({ who, t, scores, onScore }: { who: string; t: TestData; scores: Scores; onScore: (key: string, v: number | null) => void }) {
  const tt = totals(who, t, scores);
  return (
    <div class="open-answers">
      <div class="kicker">
        {t.phase === 'pre' ? 'Pretest' : 'Posttest'} · form {t.form} · auto-scored: Trace {t.auto?.trace ?? 0}/4, Debug line {t.auto?.debugLine ? 1 : 0}/1 · open parts {tt.scored}/{OPEN_ITEMS.length} scored
        {tt.total !== null && ` · total ${tt.total}/${MAX.total}`}
      </div>
      <ol class="score-items">
        {OPEN_ITEMS.map((item) => {
          const key = scoreKey(who, t.phase, item);
          const ans = answerOf(t, item);
          const v = scores[key];
          return (
            <li key={item} class="score-item">
              <div class="score-q">
                <b>{ITEM_LABEL[item]}</b>
              </div>
              <div class="score-a">{ans === '' ? <span class="muted">(blank: counts as 0)</span> : item === 'debugFix' ? <code>{ans}</code> : ans}</div>
              <div class="score-anchor small muted">Rubric: {anchor(item, t.form)}</div>
              <div class="seg score-seg" role="group" aria-label={`Score for ${ITEM_LABEL[item]}`}>
                {[0, 1, 2].map((x) => (
                  <button key={x} class={v === x ? 'seg-on' : ''} aria-pressed={v === x} onClick={() => onScore(key, v === x ? null : x)}>
                    {x}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function fmt(x: number | null, d = 1) {
  return x === null ? '—' : x.toFixed(d);
}

function pct(a: number, b: number) {
  return b ? `${Math.round((100 * a) / b)}%` : '—';
}

export function Teacher() {
  const [files, setFiles] = useState<{ name: string; log: LogFile }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [filter, setFilter] = useState<ModeFilter>('all');
  const [openTests, setOpenTests] = useState<string | null>(null);
  const [scores, setScores] = useState<Scores>(loadScores);
  const [rater, setRater] = useState(loadRater);
  const [blind, setBlind] = useState(false);
  const setScore = (key: string, v: number | null) => {
    const next = { ...scores };
    if (v === null) delete next[key];
    else next[key] = v;
    setScores(next);
    saveScores(next);
  };

  const logs = files.map((f) => f.log);
  const board = useMemo(() => aggregate(logs, filter), [files, filter]);
  const learners = new Set(logs.map((l) => l.nickname)).size;
  const events = logs.reduce((a, l) => a + l.events.length, 0);
  const maxCount = board.ranked[0]?.count ?? 1;
  const hasDemo = logs.some((l) => l.demo);

  const load = async (list: FileList | null) => {
    if (!list) return;
    const errs: string[] = [];
    const added: { name: string; log: LogFile }[] = [];
    for (const file of Array.from(list)) {
      try {
        added.push({ name: file.name, log: parseLogFile(await file.text()) });
      } catch (e) {
        errs.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    setFiles((f) => [...f, ...added]);
    setErrors(errs);
  };

  return (
    <div class="page">
      <PageHead kicker="Teacher view" title="Error board">
        Merge the log files your learners export. The board ranks the misconception codes behind their wrong answers, so the debrief can start with the most common one.
      </PageHead>
      <DesignNote id="teacher" />

      <section class="card loaders">
        <label class="btn btn-primary file-btn">
          Load learner logs (.json)
          <input type="file" accept="application/json,.json" multiple onChange={(e) => load((e.target as HTMLInputElement).files)} />
        </label>
        <button
          class="btn"
          onClick={() => {
            setFiles((f) => [...f.filter((x) => !x.log.demo), ...demoLogs().map((log) => ({ name: `${log.nickname} (demo)`, log }))]);
            const next = { ...demoScores(), ...scores };
            setScores(next);
            saveScores(next);
          }}
        >
          Load demo data
        </button>
        <button class="btn" onClick={() => setFiles((f) => [...f, { name: 'This browser', log: buildLogFile() }])}>
          Add this browser’s own log
        </button>
        {files.length > 0 && (
          <button class="btn btn-quiet" onClick={() => setFiles([])}>
            Clear
          </button>
        )}
        {errors.map((e) => (
          <p key={e} class="small bad-text">
            {e}
          </p>
        ))}
      </section>

      {hasDemo && (
        <Callout tone="warn" title="Synthetic demo data">
          <p>The demo learners are invented, to show what the board looks like with a class. These numbers are not results.</p>
        </Callout>
      )}

      {files.length === 0 ? (
        <p class="muted">No logs loaded yet. Try “Load demo data” to see the board.</p>
      ) : (
        <>
          <div class="tiles">
            <div class="tile">
              <div class="tile-n">{learners}</div>
              <div class="tile-l">learners</div>
            </div>
            <div class="tile">
              <div class="tile-n">{events}</div>
              <div class="tile-l">logged events</div>
            </div>
            <div class="tile">
              <div class="tile-n">{pct(board.predictRight, board.predictN)}</div>
              <div class="tile-l">Predict cells right on the first try</div>
            </div>
            <div class="tile">
              <div class="tile-n">
                {board.mastered} / {learners}
              </div>
              <div class="tile-l">reached Predict mastery</div>
            </div>
          </div>

          <section class="card">
            <div class="card-row">
              <h2 class="card-title">Misconceptions, most frequent first</h2>
              <div class="seg" role="group" aria-label="Filter by mode">
                {(['all', 'Watch', 'Predict', 'Build', 'Write', 'Test'] as ModeFilter[]).map((m) => (
                  <button key={m} class={filter === m ? 'seg-on' : ''} aria-pressed={filter === m} onClick={() => setFilter(m)}>
                    {m === 'all' ? 'All modes' : m}
                  </button>
                ))}
              </div>
            </div>
            {board.ranked.length === 0 ? (
              <p class="muted">No coded errors in this mode.</p>
            ) : (
              <ol class="bars">
                {board.ranked.map((r) => (
                  <li key={r.code} class="bar-row" title={`${CODES[r.code].label}: ${r.count} times, ${r.learners.size} learners. ${CODES[r.code].meaning}`}>
                    <div class="bar-label">
                      <span>{CODES[r.code].label}</span>
                      {CODES[r.code].slot && <Badge>{SLOT_LABEL[CODES[r.code].slot!]}</Badge>}
                    </div>
                    <div class="bar-track">
                      <div class="bar-fill" style={{ width: `${(100 * r.count) / maxCount}%` }} />
                    </div>
                    <div class="bar-value">
                      {r.count} <span class="muted small">· {r.learners.size} learner{r.learners.size === 1 ? '' : 's'}</span>
                    </div>
                    <div class="bar-meaning small muted">{CODES[r.code].meaning}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {board.ranked.length > 0 && (
            <section class="card">
              <h2 class="card-title">Debrief plan for the first 10 minutes of class</h2>
              <ol class="debrief">
                {board.ranked.slice(0, 3).map((r) => (
                  <li key={r.code}>
                    <b>{CODES[r.code].label}</b> ({r.learners.size} of {learners} learners). {CODES[r.code].meaning}
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section class="card">
            <h2 class="card-title">Self-explanation questions, most missed first</h2>
            {board.questions.size === 0 && <p class="muted small">No answers yet.</p>}
            <div class="qstats">
              {[...board.questions.entries()]
                .sort((a, b) => a[1].right / a[1].n - b[1].right / b[1].n)
                .map(([id, s]) => {
                  const q = QUESTIONS[id];
                  return (
                    <div key={id} class="qstat">
                      <p>
                        <b>{q.prompt}</b> <span class="muted small">— {pct(s.right, s.n)} right on the first try ({s.n} answers)</span>
                      </p>
                      <ul>
                        {q.options.map((o, k) => (
                          <li key={k} class={o.correct ? 'opt-right' : ''}>
                            <span class="opt-count">{s.choices[k]}</span> {o.correct ? '✓ ' : ''}
                            {o.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
            </div>
          </section>

          <section class="card">
            <h2 class="card-title">Self-reports</h2>
            <div class="two-col">
              <div>
                <div class="kicker">Mental effort, 1–9 (Paas, 1992)</div>
                {board.effort.size === 0 ? (
                  <p class="muted small">No ratings yet.</p>
                ) : (
                  <table class="data">
                    <thead>
                      <tr>
                        <th scope="col">Step</th>
                        <th scope="col">Mean</th>
                        <th scope="col">Ratings</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ALL_STEPS.filter((s) => board.effort.has(s.id)).map((s) => {
                        const r = board.effort.get(s.id)!;
                        return (
                          <tr key={s.id}>
                            <td>
                              {s.mode} · {s.title}
                            </td>
                            <td>{(r.sum / r.n).toFixed(1)}</td>
                            <td>{r.n}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <div>
                <div class="kicker">Slots learners found hard</div>
                <table class="data">
                  <thead>
                    <tr>
                      <th scope="col">Slot</th>
                      <th scope="col">Hardest, in Reflect</th>
                      <th scope="col">Not “same idea”, in Explain</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SLOTS.map((s) => (
                      <tr key={s}>
                        <td>{SLOT_LABEL[s]}</td>
                        <td>{board.hardest[s]}</td>
                        <td>{board.missedInExplain[s]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-row">
              <h2 class="card-title">Unit Check: scores by learner</h2>
              <label class="inline-field">
                <span>Rater</span>
                <input
                  value={rater}
                  placeholder="your initials"
                  maxLength={20}
                  onInput={(e) => {
                    const v = (e.target as HTMLInputElement).value;
                    setRater(v);
                    saveRater(v);
                  }}
                />
              </label>
            </div>
            <label class="switch small">
              <input type="checkbox" checked={blind} onChange={(e) => setBlind((e.target as HTMLInputElement).checked)} />
              <span>Blind scoring: hide each learner’s version and survey, as the second rater should</span>
            </label>
            <p class="small muted">
              Trace and the Debug line are scored automatically. Press <b>Score</b> to rate the open parts 0, 1 or 2 against the rubric anchors; scores are saved in this browser. Total = {MAX.total} points.
            </p>
            <div class="svg-scroll">
              <table class="data">
                <thead>
                  <tr>
                    <th scope="col">Learner</th>
                    {!blind && <th scope="col">Version</th>}
                    <th scope="col">Pretest</th>
                    <th scope="col">Total /{MAX.total}</th>
                    <th scope="col">Posttest</th>
                    <th scope="col">Total /{MAX.total}</th>
                    {!blind && <th scope="col">SUS</th>}
                    <th scope="col">Open answers</th>
                  </tr>
                </thead>
                <tbody>
                  {board.tests.map((r) => {
                    const cell = (t?: TestData) => {
                      if (!t) return '—';
                      const tt = totals(r.who, t, scores);
                      return tt.total !== null ? String(tt.total) : `${tt.auto + tt.open} + ? (${tt.scored}/${OPEN_ITEMS.length})`;
                    };
                    return (
                      <Fragment key={r.who}>
                        <tr>
                          <td>{r.who}</td>
                          {!blind && <td>{r.condition === 'view' ? 'view-only' : 'full'}</td>}
                          <td>{r.pre ? `form ${r.pre.form}` : '—'}</td>
                          <td>{cell(r.pre)}</td>
                          <td>{r.post ? `form ${r.post.form}` : '—'}</td>
                          <td>{cell(r.post)}</td>
                          {!blind && <td>{r.sus ?? '—'}</td>}
                          <td>
                            {(r.pre || r.post) && (
                              <button class="btn btn-quiet" onClick={() => setOpenTests(openTests === r.who ? null : r.who)}>
                                {openTests === r.who ? 'Hide' : 'Score'}
                              </button>
                            )}
                          </td>
                        </tr>
                        {openTests === r.who && (
                          <tr>
                            <td colSpan={blind ? 6 : 8}>
                              {([r.pre, r.post] as (TestData | undefined)[]).map((t, k) => (t ? <ScoreTest key={k} who={r.who} t={t} scores={scores} onScore={setScore} /> : null))}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p class="small muted">{RUBRIC.scale}</p>
          </section>

          {blind && (
            <section class="card">
              <h2 class="card-title">Second rater</h2>
              <p class="small">When every answer is scored, export your item scores and send the file back; the analysis compares the two raters (Cohen’s kappa).</p>
              <button class="btn btn-primary" onClick={() => download(`dplens-item-scores-${(rater || 'rater').replace(/[^A-Za-z0-9_-]+/g, '_')}.csv`, itemScoresCsv(board.tests, scores, rater || 'rater'))}>
                Export item scores (CSV)
              </button>
            </section>
          )}

          {!blind && (
          <section class="card">
            <h2 class="card-title">Evaluation data</h2>
            <p class="small">
              Learners in the <b>full</b> version use every mode; learners in the <b>view-only</b> version study the same problems as finished solutions. The table gives descriptive means for learners whose
              two tests are fully scored. The planned analysis (an ANCOVA of the posttest with the pretest as covariate) runs on the exported file; see the evaluation plan.
            </p>
            <table class="data">
              <thead>
                <tr>
                  <th scope="col">Version</th>
                  <th scope="col">Learners</th>
                  <th scope="col">Fully scored</th>
                  <th scope="col">Pretest mean</th>
                  <th scope="col">Posttest mean</th>
                  <th scope="col">Mean gain</th>
                </tr>
              </thead>
              <tbody>
                {summarize(board.tests, scores).map((a) => (
                  <tr key={a.condition}>
                    <td>{a.condition === 'view' ? 'View-only' : 'Full DP Lens'}</td>
                    <td>{a.n}</td>
                    <td>{a.complete}</td>
                    <td>{fmt(a.pre)}</td>
                    <td>{fmt(a.post)}</td>
                    <td>{fmt(a.gain)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div class="controls">
              <button class="btn btn-primary" onClick={() => download(`dplens-results-${new Date().toISOString().slice(0, 10)}.csv`, resultsCsv(board.tests, scores))}>
                Export results (CSV, one row per learner)
              </button>
              <button class="btn" onClick={() => download(`dplens-item-scores-${(rater || 'rater').replace(/[^A-Za-z0-9_-]+/g, '_')}.csv`, itemScoresCsv(board.tests, scores, rater || 'rater'))}>
                Export item scores (CSV, for a second rater)
              </button>
            </div>
          </section>
          )}

          {!blind && (
          <section class="card">
            <h2 class="card-title">Usability survey (SUS)</h2>
            {board.surveys.length === 0 ? (
              <p class="muted small">No surveys yet.</p>
            ) : (
              <>
                <p>
                  <b>{board.surveys.length}</b> response{board.surveys.length === 1 ? '' : 's'}, mean SUS <b>{fmt(board.surveys.reduce((a, x) => a + x.sus, 0) / board.surveys.length)}</b> of 100 (about 68 is
                  average across published studies).
                </p>
                <table class="data">
                  <thead>
                    <tr>
                      <th scope="col">Learner</th>
                      <th scope="col">Version</th>
                      <th scope="col">SUS</th>
                      <th scope="col">Role</th>
                      <th scope="col">Helped most</th>
                      <th scope="col">Confusing or broken</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.surveys.map((x, k) => (
                      <tr key={k}>
                        <td>{x.who}</td>
                        <td>{x.condition === 'view' ? 'view-only' : 'full'}</td>
                        <td>{x.sus}</td>
                        <td>{x.role || '—'}</td>
                        <td>{x.helped || '—'}</td>
                        <td>{x.confusing || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
          )}
        </>
      )}
    </div>
  );
}
