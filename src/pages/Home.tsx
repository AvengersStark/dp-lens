// Start page: type a nickname, then follow the unit path. No account.

import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import { DesignNote } from '../components/DesignNote';
import { Badge, Callout } from '../components/ui';
import { clearLog, logEvent } from '../lib/log';
import { STAGE, isReleased, opensIn, pageReleased, stageLabel } from '../lib/stage';
import { PHASES, SUPPORT, type StepId, isDemo, isUnlocked, pathFor, resetProgress, setState, useAppState } from '../lib/store';

const TOUR: { href: string; label: string; text: string; step?: StepId; page?: 'lesson' | 'teacher' }[] = [
  { href: '#/lesson', label: 'Lesson plan', text: 'how the steps fit around the live class.', page: 'lesson' },
  { href: '#/check/pre', label: 'Pretest', text: 'look at the four parts; submit, even half done.', step: 'pre' },
  { href: '#/watch', label: 'Watch', text: 'press Play; answer one question wrong on purpose.', step: 'p1-watch' },
  { href: '#/study/table', label: 'Study the solution', text: 'the same table as Predict, shown instead of asked.', step: 'v-table' },
  { href: '#/study/array', label: 'Study the one-array version', text: 'step to the end: the forward-loop double count is shown, not predicted.', step: 'v-array' },
  { href: '#/study/complete', label: 'Study the complete knapsack', text: 'the finished card and code.', step: 'v-complete' },
  { href: '#/predict/table', label: 'Predict cells', text: 'make a mistake on purpose, then ask for hints.', step: 'p1-predict' },
  { href: '#/predict/array', label: 'Predict in one array', text: 'scroll down and run the forward-loop experiment.', step: 'p2-predict' },
  { href: '#/build/table', label: 'Build the spec card', text: 'put in a trap block and run the card.', step: 'p1-build' },
  { href: '#/write/array', label: 'Write the one-array version', text: 'try “j from w[i] up to W” first.', step: 'p2-write' },
  { href: '#/reflect', label: 'Reflect', text: 'see your own errors, sorted by slot.', step: 'reflect' },
  { href: '#/check/post', label: 'Posttest', text: 'the other form; no feedback.', step: 'post' },
  { href: '#/survey', label: 'Rate DP Lens', text: 'ten usability questions (SUS).', step: 'survey' },
  { href: '#/teacher', label: 'Teacher view', text: 'load the demo data and your own log; score one answer with the rubric.', page: 'teacher' },
];

const FADING: { mode: 'Watch' | 'Predict' | 'Build' | 'Write'; what: string; engagement: string }[] = [
  { mode: 'Watch', what: 'You study a solved table, step by step.', engagement: 'viewing, self-explaining' },
  { mode: 'Predict', what: 'You fill one paused cell and name what it reads.', engagement: 'responding' },
  { mode: 'Build', what: 'You assemble the whole card from blocks.', engagement: 'constructing, with traps' },
  { mode: 'Write', what: 'You type the rule yourself and it runs.', engagement: 'constructing from scratch' },
];

function SupportDots({ level }: { level: number }) {
  return (
    <span class="support-dots" aria-label={`support level ${level} of 4`} title={`Support: ${level} of 4`}>
      {[1, 2, 3, 4].map((x) => (
        <span key={x} class={x <= level ? 'sd on' : 'sd'} />
      ))}
    </span>
  );
}

function FruitFeast() {
  return (
    <li class="step external">
      <span class="step-n" aria-hidden="true">
        ↗
      </span>
      <div class="step-body">
        <div class="step-top">
          <Badge>Contest problem</Badge>
          <span class="small muted">· about 25 min</span>
        </div>
        <div class="step-title">Solve Fruit Feast on the USACO judge</div>
        <div class="small muted">USACO 2015 December, Gold. A knapsack variant; write your spec card before you code.</div>
      </div>
      <a class="btn" href="https://usaco.org/index.php?page=viewproblem2&cpid=574" target="_blank" rel="noopener">
        Open problem
      </a>
    </li>
  );
}

export function Home() {
  const app = useAppState();
  const [name, setName] = useState(app.nickname || (isDemo() ? 'reviewer' : ''));
  const [confirmReset, setConfirmReset] = useState(false);

  const start = (e: Event) => {
    e.preventDefault();
    const nick = name.trim().slice(0, 40);
    if (!nick) return;
    setState({ nickname: nick });
    logEvent('session_start', 'home', { nickname: nick, userAgent: navigator.userAgent });
  };

  const path = pathFor(app.condition);
  const viewOnly = app.condition === 'view';
  const released = path.filter((s) => isReleased(s.id));
  const doneCount = released.filter((s) => app.done[s.id]).length;
  const tour = TOUR.filter((t) => (t.step ? isReleased(t.step) && path.some((p) => p.id === t.step) : pageReleased(t.page!)));

  return (
    <div class="page">
      <section class="hero">
        <div>
          <div class="kicker">A step-based tutor for knapsack dynamic programming</div>
          <h1 class="hero-title">See every step of the DP.</h1>
          <p class="lede">
            {viewOnly
              ? 'DP Lens breaks a dynamic program into five slots — state, base case, transition, evaluation order, answer — and shows how every cell of the table is filled, one step at a time.'
              : 'DP Lens breaks a dynamic program into five slots — state, base case, transition, evaluation order, answer — and checks your reasoning one cell at a time. Support fades as you go: watch, predict, build, then write.'}
          </p>
        </div>
        <form class="card nick-form" onSubmit={start}>
          <label class="field">
            <span class="field-label">{app.nickname ? 'Your nickname' : 'Type a nickname to start'}</span>
            <input value={name} maxLength={40} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="e.g. bessie" autoComplete="nickname" />
          </label>
          <button class="btn btn-primary" type="submit" disabled={!name.trim() || name.trim() === app.nickname}>
            {app.nickname ? 'Change nickname' : 'Start'}
          </button>
          <p class="small muted">No account and no password. Your progress stays in this browser.</p>
        </form>
      </section>

      {app.nickname && (
        <>
          <div class="path-head">
            <h2>Unit path</h2>
            <span class="muted">
              {doneCount} of {released.length} steps done
              {STAGE < 4 && ` · ${stageLabel()}: ${path.length - released.length} more steps open at later milestones`}
            </span>
          </div>

          <Callout tone="info" title="Reviewing for CS6460?">
            <p>The unit gates each step behind the one before it (for example, Predict opens the next step only after three cells in a row are right on the first try). Turn on the reviewer pass to open every step in this version at once and to show a short design note on each page.</p>
            <label class="switch">
              <input type="checkbox" checked={app.reviewer} onChange={(e) => setState({ reviewer: (e.target as HTMLInputElement).checked })} />
              <span>Reviewer pass: unlock every step</span>
            </label>
            {app.reviewer && STAGE >= 4 && (
              <div class="condition-pick" role="radiogroup" aria-label="Version for the evaluation">
                <div class="kicker">Version (the two arms of the evaluation)</div>
                <label class="switch">
                  <input type="radio" name="condition" checked={!viewOnly} onChange={() => setState({ condition: 'full' })} />
                  <span>
                    <b>Full DP Lens</b> (treatment): Watch with questions, Predict, Build, Explain, Write, Reflect
                  </span>
                </label>
                <label class="switch">
                  <input type="radio" name="condition" checked={viewOnly} onChange={() => setState({ condition: 'view' })} />
                  <span>
                    <b>View-only</b> (comparison): the same problems and explanations, shown as finished solutions; nothing to predict, build or write, and no feedback
                  </span>
                </label>
                <p class="small muted">In a study the link sets the version (…/dp-lens/?condition=view), so learners never choose. Both versions take the same Unit Check.</p>
              </div>
            )}
            {app.reviewer && (
              <div class="tour">
                <div class="kicker">{viewOnly ? 'The view-only version' : tour.length > 3 ? 'A 20-minute tour' : 'A short tour'}</div>
                <ol>
                  {tour.map((t) => (
                    <li key={t.href}>
                      <a href={t.href}>{t.label}</a>: {viewOnly && t.step === 'p1-watch' ? 'press Play; each pause shows the reason instead of asking for it.' : t.text}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </Callout>
          <DesignNote id="home" />

          {!viewOnly && <section class="fading" aria-label="How support fades">
            <div class="kicker">How support fades</div>
            <ol class="fading-strip">
              {FADING.map((f) => (
                <li key={f.mode}>
                  <div class="fading-mode">
                    {f.mode} <SupportDots level={SUPPORT[f.mode]!} />
                  </div>
                  <div class="small">{f.what}</div>
                  <div class="small muted">{f.engagement}</div>
                </li>
              ))}
            </ol>
          </section>}

          {PHASES.map((ph) => (
            <section key={ph.id} class="phase">
              <div class="phase-head">
                <h3>{ph.title}</h3>
                <span class="small muted">{ph.note}</span>
              </div>
              <ol class="path">
                {path.filter((s) => s.phase === ph.id).map((s) => {
                  const k = path.indexOf(s) + 1;
                  const upcoming = !isReleased(s.id);
                  const open = isUnlocked(app, s.id);
                  const done = !!app.done[s.id];
                  const blocker = path.slice(0, k - 1).findIndex((x) => isReleased(x.id) && !app.done[x.id]) + 1;
                  return (
                    <Fragment key={s.id}>
                    {s.id === (viewOnly ? 'post' : 'reflect') && pageReleased('fruitFeast') && <FruitFeast />}
                    <li class={`step${done ? ' done' : ''}${upcoming ? ' upcoming' : open ? '' : ' locked'}`}>
                      <span class="step-n" aria-hidden="true">
                        {done ? '✓' : k}
                      </span>
                      <div class="step-body">
                        <div class="step-top">
                          <Badge tone={s.mode === 'Test' ? 'neutral' : 'accent'}>{s.mode}</Badge>
                          {SUPPORT[s.mode] && <SupportDots level={SUPPORT[s.mode]!} />}
                          <span class="small muted">{s.problem}</span>
                          <span class="small muted">· about {s.minutes} min</span>
                        </div>
                        <div class="step-title">{s.title}</div>
                        <div class="small muted">{s.blurb}</div>
                      </div>
                      {upcoming ? (
                        <span class="badge upcoming-badge">Opens in Milestone {opensIn(s.id)}</span>
                      ) : open ? (
                        <a class={`btn${done ? '' : ' btn-primary'}`} href={s.route}>
                          {done ? 'Review' : 'Start'}
                          <span class="sr-only"> {s.title}</span>
                        </a>
                      ) : (
                        <span class="locked-note small">Locked: finish step {blocker} first</span>
                      )}
                    </li>
                    </Fragment>
                  );
                })}
              </ol>
            </section>
          ))}

          <section class="card about">
            <h2 class="card-title">Your data</h2>
            <p class="small">
              Every answer you give is logged in this browser, tagged with the misconception it shows. Use <b>Export log</b> at the top right to save it as a file for your teacher. Nothing is sent
              anywhere.
            </p>
            {!confirmReset ? (
              <button class="btn btn-quiet" onClick={() => setConfirmReset(true)}>
                Reset my progress…
              </button>
            ) : (
              <span class="confirm">
                <span class="small">This clears your progress and your log in this browser.</span>
                <button
                  class="btn"
                  onClick={() => {
                    resetProgress();
                    clearLog();
                    setConfirmReset(false);
                  }}
                >
                  Yes, reset
                </button>
                <button class="btn btn-quiet" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              </span>
            )}
          </section>
        </>
      )}
    </div>
  );
}
