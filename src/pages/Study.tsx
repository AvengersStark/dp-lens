// Study: the comparison condition of the evaluation. The learner sees the same problems,
// the finished spec card, the code, and the table filled one step at a time with the
// same explanations the full version gives, but is never asked to predict, build or
// write anything and gets no feedback. Only the steps and the time spent are logged.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { DesignNote } from '../components/DesignNote';
import { DPArray, type ArcArrow } from '../components/DPArray';
import { DPTable, type Arrow, type Tone } from '../components/DPTable';
import { EffortRating } from '../components/EffortRating';
import { ItemList, SpecCard } from '../components/SpecCard';
import { Badge, Callout, NextLink, PageHead, Rich } from '../components/ui';
import { SLOT_LABEL, type Slot } from '../lib/codes';
import { FORWARD_QUESTION, PREDICT_ARRAY_FIRST, PREDICT_TABLE_FIRST, SPEC_TEXT } from '../lib/content';
import { type Instance, type Kind, formatItems, maxCount, truthTable } from '../lib/knapsack';
import { logEvent } from '../lib/log';
import { parse } from '../lib/notation';
import { type Run, type Spec, type WriteRec, run } from '../lib/runner';
import { type StepId, markDone, nextStep, useAppState } from '../lib/store';
import { explainCell, formulaCell } from '../lib/tutor';

export type StudyId = 'table' | 'array' | 'complete';

const ONE_ARRAY = parse('max(dp[j], dp[j-w[i]] + v[i])', 1);
const arraySpec = (jDir: 'up' | 'down'): Spec => ({ dims: 1, base: 'zeros', transition: { kind: 'formula', node: ONE_ARRAY }, order: { dims: 1, jDir, jFrom: 'w' } });

/** The complete-knapsack example: item 1 (w = 2) is taken three times at dp[6]. */
export const STUDY_COMPLETE: Instance = { items: [{ w: 2, v: 3 }, { w: 3, v: 4 }, { w: 1, v: 1 }], W: 6 };

export const STUDY_CODE: Record<StudyId, string[]> = {
  table: [
    'dp[0][0..W] = 0',
    'for i = 1 to n:',
    '    for j = 0 to W:',
    '        dp[i][j] = dp[i-1][j]',
    '        if j >= w[i]:',
    '            dp[i][j] = max(dp[i][j], dp[i-1][j-w[i]] + v[i])',
    'print dp[n][W]',
  ],
  array: ['dp[0..W] = 0', 'for i = 1 to n:', '    for j = W down to w[i]:', '        dp[j] = max(dp[j], dp[j - w[i]] + v[i])', 'print dp[W]'],
  complete: ['dp[0..W] = 0', 'for i = 1 to n:', '    for j = w[i] to W:', '        dp[j] = max(dp[j], dp[j - w[i]] + v[i])', 'print dp[W]'],
};

const META: Record<StudyId, { step: StepId; kicker: string; title: string; lede: string }> = {
  table: {
    step: 'v-table',
    kicker: '0/1 knapsack · table · Study',
    title: 'Study the solution',
    lede: 'Here is the finished spec card and the code. Step through a new table to see how each cell is filled.',
  },
  array: {
    step: 'v-array',
    kicker: '0/1 knapsack · one array · Study',
    title: 'Study the one-array version',
    lede: 'The same 0/1 knapsack, stored in one array dp[0..W]. For each item, j runs from W down to w[i]. Step through it, then see what a forward loop would do.',
  },
  complete: {
    step: 'v-complete',
    kicker: 'Complete knapsack · one array · Study',
    title: 'Study the complete knapsack',
    lede: 'Now each item can be packed any number of times. Only one slot of the card changes: the evaluation order.',
  },
};

type SStep =
  | { kind: 'intro' }
  | { kind: 'base' }
  | { kind: 'cell'; i: number; j: number; firstOfRow: boolean }
  | { kind: 'write'; wr: WriteRec; firstOfItem: boolean }
  | { kind: 'answer' };

function slotsOf(s: SStep): Slot[] {
  if (s.kind === 'intro') return ['state'];
  if (s.kind === 'base') return ['base'];
  if (s.kind === 'answer') return ['answer'];
  if (s.kind === 'cell') return s.firstOfRow ? ['transition', 'order'] : ['transition'];
  return s.firstOfItem ? ['transition', 'order'] : ['transition'];
}

/** The one-array state just before write `upto` (exclusive). */
function snapshot(r: Run, upto: number) {
  const W = r.inst.W;
  const val: (number | null)[] = Array(W + 1).fill(null);
  const items: (number[] | null)[] = Array(W + 1).fill(null);
  const pass: number[] = Array(W + 1).fill(-1);
  for (const wr of r.writes.slice(0, upto)) {
    val[wr.j] = wr.value;
    items[wr.j] = wr.items;
    pass[wr.j] = wr.pass;
  }
  return { val, items, pass };
}

/** The plain-sentence explanation of one complete-knapsack write, from the run itself. */
export function explainComplete(r: Run, wr: WriteRec): { text: string; formula: string } {
  const before = snapshot(r, wr.id);
  const { w, v } = r.inst.items[wr.pass - 1];
  const old = before.val[wr.j] ?? 0;
  const src = before.val[wr.j - w] ?? 0;
  const srcItems = before.items[wr.j - w];
  const take = src + v;
  const has = srcItems && srcItems[wr.pass - 1] > 0;
  const verdict = take > old ? 'Taking wins.' : take < old ? 'Keeping wins.' : 'Both give the same value.';
  const text =
    `Keep: the old dp[${wr.j}] = ${old}. Take one more item ${wr.pass}: dp[${wr.j - w}] = ${src}` +
    (has ? ` was already updated for item ${wr.pass} in this pass, so it may already contain item ${wr.pass}; that is allowed here.` : '.') +
    ` ${src} + ${v} = ${take}. ${verdict}`;
  return { text, formula: `dp[${wr.j}] = max(${old}, dp[${wr.j - w}] + ${v}) = max(${old}, ${src} + ${v}) = ${wr.value}` };
}

function buildSteps(id: StudyId, inst: Instance, r: Run | null): SStep[] {
  const out: SStep[] = [{ kind: 'intro' }, { kind: 'base' }];
  if (id === 'table') {
    for (let i = 1; i <= inst.items.length; i++) for (let j = 0; j <= inst.W; j++) out.push({ kind: 'cell', i, j, firstOfRow: j === 0 });
  } else {
    let lastPass = 0;
    for (const wr of r!.writes) {
      if (wr.base) continue;
      out.push({ kind: 'write', wr, firstOfItem: wr.pass !== lastPass });
      lastPass = wr.pass;
    }
  }
  out.push({ kind: 'answer' });
  return out;
}

const SPEEDS = { slow: 3400, normal: 2400, fast: 1300 };

export function Study({ id }: { id: StudyId }) {
  useAppState();
  const meta = META[id];
  const inst = id === 'table' ? PREDICT_TABLE_FIRST : id === 'array' ? PREDICT_ARRAY_FIRST : STUDY_COMPLETE;
  const kind: Kind = id === 'complete' ? 'complete' : 'zeroOne';
  const t = useMemo(() => truthTable(inst, kind, 'atMost'), [id]);
  const r = useMemo(() => (id === 'table' ? null : run(inst, arraySpec(id === 'array' ? 'down' : 'up'), kind, t)), [id]);
  const steps = useMemo(() => buildSteps(id, inst, r), [id]);
  const baseCount = r ? r.writes.filter((wr) => wr.base).length : 0;
  const n = inst.items.length;
  const W = inst.W;

  const [k, setK] = useState(0);
  const [seen, setSeen] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<keyof typeof SPEEDS>('normal');
  const [startedAt] = useState(() => Date.now());
  const [finished, setFinished] = useState(false);
  const step = steps[k];
  const last = k === steps.length - 1;

  const go = (x: number) => {
    const to = Math.max(0, Math.min(steps.length - 1, x));
    setK(to);
    setSeen((s) => Math.max(s, to));
  };

  useEffect(() => {
    if (!playing) return;
    if (last) {
      setPlaying(false);
      return;
    }
    const tid = setTimeout(() => go(k + 1), SPEEDS[speed]);
    return () => clearTimeout(tid);
  }, [playing, k, last, speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') go(k + 1);
      if (e.key === 'ArrowLeft') go(k - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [k]);

  const status: Partial<Record<Slot, 'active'>> = {};
  for (const s of slotsOf(step)) status[s] = 'active';

  const finish = () => {
    setFinished(true);
    markDone(meta.step);
    logEvent('step_done', meta.step, { seconds: Math.round((Date.now() - startedAt) / 1000), viewed: seen + 1, of: steps.length });
  };

  // Table view
  const cellIndex = (i: number, j: number) => steps.findIndex((s) => s.kind === 'cell' && s.i === i && s.j === j);
  const filled = (i: number, j: number) => (i === 0 ? k >= 1 : cellIndex(i, j) <= k);
  const tableTones = (i: number, j: number): Tone[] => {
    if (step.kind === 'base' && i === 0) return ['new'];
    if (step.kind === 'answer' && i === n && j === W) return ['answer'];
    if (step.kind !== 'cell') return [];
    if (i === step.i && j === step.j) return ['target', 'new'];
    const { w } = inst.items[step.i - 1];
    if (i === step.i - 1 && j === step.j) return ['skip'];
    if (i === step.i - 1 && j === step.j - w) return ['take'];
    return [];
  };
  const tableArrows: Arrow[] = [];
  if (step.kind === 'cell') {
    const { w, v } = inst.items[step.i - 1];
    tableArrows.push({ from: [step.i - 1, step.j], to: [step.i, step.j], kind: 'skip', label: 'skip' });
    if (w <= step.j) tableArrows.push({ from: [step.i - 1, step.j - w], to: [step.i, step.j], kind: 'take', label: `take +${v}` });
  }

  // One-array view
  const writeId = step.kind === 'write' ? step.wr.id : step.kind === 'answer' && r ? r.writes.length : step.kind === 'base' ? baseCount : 0;
  const snap = r ? snapshot(r, step.kind === 'write' ? writeId + 1 : writeId) : null;
  const arrayArrows: ArcArrow[] = [];
  if (step.kind === 'write') {
    const { w, v } = inst.items[step.wr.pass - 1];
    arrayArrows.push({ from: step.wr.j, to: step.wr.j, kind: 'skip', label: 'keep' });
    arrayArrows.push({ from: step.wr.j - w, to: step.wr.j, kind: 'take', label: `+${v}` });
  }

  const answerValue = r ? snap!.val[W] : t[n][W];

  return (
    <div class="page">
      <PageHead kicker={meta.kicker} title={meta.title}>
        {meta.lede}
      </PageHead>
      <DesignNote id="study" />
      <div class="mode-grid">
        <aside class="side">
          <SpecCard content={Object.fromEntries(Object.entries(SPEC_TEXT[id]).map(([s, x]) => [s, <Rich text={x} />]))} status={status} title="Spec card (solution)" />
          <section class="card" aria-label="Code">
            <h2 class="card-title">Code</h2>
            <pre class="code">{STUDY_CODE[id].join('\n')}</pre>
          </section>
          <ItemList inst={inst} active={step.kind === 'cell' ? step.i : step.kind === 'write' ? step.wr.pass : null} note={id === 'complete' ? 'Each item may be packed any number of times.' : 'Each item may be packed at most once.'} />
        </aside>
        <section class="main">
          <div class="card">
            {id === 'table' ? (
              <DPTable inst={inst} title="Knapsack table" value={(i, j) => (filled(i, j) ? String(t[i][j]) : null)} tones={tableTones} arrows={tableArrows} activeRow={step.kind === 'cell' ? step.i : null} />
            ) : (
              <DPArray
                W={W}
                title="The one array dp[0..W]"
                value={(j) => (snap!.val[j] === null ? null : String(snap!.val[j]))}
                tones={(j) => {
                  const out: Tone[] = [];
                  if (step.kind === 'write' && j === step.wr.j) out.push('target', 'new');
                  else if (step.kind === 'write' && j === step.wr.j - inst.items[step.wr.pass - 1].w) out.push('take');
                  if (step.kind === 'answer' && j === W) out.push('answer');
                  return out;
                }}
                items={(j) => (snap!.val[j] === null ? null : { text: formatItems(snap!.items[j]), reuse: false })}
                pointer={step.kind === 'write' ? step.wr.j : null}
                arrows={arrayArrows}
              />
            )}
          </div>
          <div class="card panel" aria-live="polite">
            <div class="panel-head">
              <div class="badges">
                {slotsOf(step).map((s) => (
                  <Badge key={s} tone="accent">
                    {SLOT_LABEL[s]}
                  </Badge>
                ))}
              </div>
              <span class="muted small">
                Step {k + 1} of {steps.length}
              </span>
            </div>
            <div class="step-text">
              {step.kind === 'intro' && (
                <>
                  <p>
                    {n} items and a knapsack of capacity W = {W}. {id === 'complete' ? 'Each item can be packed any number of times.' : 'Each item can be packed at most once.'} Goal: the largest total value
                    with total weight at most {W}.
                  </p>
                  <p>
                    <b>State:</b> <Rich text={SPEC_TEXT[id].state} />.
                  </p>
                  <p class="muted small">Use Next (or the → key), or press Play.</p>
                </>
              )}
              {step.kind === 'base' && (
                <p>
                  <b>Base case:</b> <Rich text={SPEC_TEXT[id].base} />. {id === 'table' ? 'Row 0 means “no items”, so its value is 0 for every capacity.' : 'Before any item, every capacity holds value 0.'}
                </p>
              )}
              {step.kind === 'cell' && (
                <>
                  {step.firstOfRow && (
                    <p class="note">
                      New row: item {step.i}. Row {step.i} reads only row {step.i - 1}, which is complete.
                    </p>
                  )}
                  <p>{explainCell({ view: '2d', inst, t, i: step.i, j: step.j })}</p>
                  <p class="formula">{formulaCell({ view: '2d', inst, t, i: step.i, j: step.j })}</p>
                </>
              )}
              {step.kind === 'write' && (
                <>
                  {step.firstOfItem && (
                    <p class="note">
                      Item {step.wr.pass} (w = {inst.items[step.wr.pass - 1].w}, v = {inst.items[step.wr.pass - 1].v}): j runs{' '}
                      {id === 'array' ? `from ${W} down to ${inst.items[step.wr.pass - 1].w}` : `from ${inst.items[step.wr.pass - 1].w} up to ${W}`}. Cells below w[i] keep their values.
                    </p>
                  )}
                  {id === 'array' ? (
                    <>
                      <p>{explainCell({ view: '1d', inst, t, i: step.wr.pass, j: step.wr.j })}</p>
                      <p class="formula">{formulaCell({ view: '1d', inst, t, i: step.wr.pass, j: step.wr.j })}</p>
                    </>
                  ) : (
                    <>
                      <p>{explainComplete(r!, step.wr).text}</p>
                      <p class="formula">{explainComplete(r!, step.wr).formula}</p>
                    </>
                  )}
                  <p class="small muted">The line under each cell lists the items that built its value{id === 'complete' ? '; “1×2” means item 1 twice.' : '.'}</p>
                </>
              )}
              {step.kind === 'answer' && (
                <p>
                  <b>Answer:</b> <Rich text={SPEC_TEXT[id].answer} /> = {answerValue}. It allows every item and the full capacity W = {W}, so it answers the whole problem.
                  {r && maxCount(snap!.items[W]) > 1 && ` It packs ${formatItems(snap!.items[W])}.`}
                </p>
              )}
            </div>
            <div class="controls">
              <button class="btn" onClick={() => go(k - 1)} disabled={k === 0}>
                ← Back
              </button>
              <button class="btn btn-primary" onClick={() => go(k + 1)} disabled={last}>
                Next →
              </button>
              <button class="btn" onClick={() => setPlaying((p) => !p)} disabled={last} aria-pressed={playing}>
                {playing ? 'Pause' : 'Play'}
              </button>
              <label class="inline-field">
                <span>Speed</span>
                <select value={speed} onChange={(e) => setSpeed((e.target as HTMLSelectElement).value as keyof typeof SPEEDS)}>
                  <option value="slow">slow</option>
                  <option value="normal">normal</option>
                  <option value="fast">fast</option>
                </select>
              </label>
            </div>
          </div>
          {id === 'array' && last && <ForwardShown />}
          {last && (
            <div class="card">
              {finished ? (
                <>
                  <EffortRating step={meta.step} />
                  <NextLink next={nextStep(meta.step)} />
                </>
              ) : (
                <button class="btn btn-primary" onClick={finish}>
                  I have studied this step
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** The forward-loop double count, shown rather than predicted. */
function ForwardShown() {
  const inst = PREDICT_ARRAY_FIRST;
  const t = useMemo(() => truthTable(inst, 'zeroOne', 'atMost'), []);
  const fwd = useMemo(() => run(inst, arraySpec('up'), 'zeroOne', t), []);
  const first = fwd.writes.find((wr) => !wr.base && maxCount(wr.items) > 1)!;
  const passOne = fwd.writes.filter((wr) => wr.pass <= 1);
  const snap = snapshot(fwd, passOne.length);
  const { w, v } = inst.items[0];
  const right = FORWARD_QUESTION.options.find((o) => o.correct)!;
  return (
    <section class="card experiment">
      <div class="kicker">Evaluation order</div>
      <h2>What if j runs forward?</h2>
      <p>
        Here is the array after item 1 (w = {w}, v = {v}) when the loop runs <b>j = {w} up to {inst.W}</b> instead.
      </p>
      <DPArray
        W={inst.W}
        title="The array after item 1 with a forward loop"
        value={(j) => (snap.val[j] === null ? null : String(snap.val[j]))}
        tones={(j) => (maxCount(snap.items[j]) > 1 ? ['reuse'] : [])}
        items={(j) => (snap.val[j] === null ? null : { text: formatItems(snap.items[j]), reuse: maxCount(snap.items[j]) > 1 })}
      />
      <Callout tone="info" title={`dp[${first.j}] is the first cell that uses item 1 twice.`}>
        <p>
          dp[{first.j}] = dp[{first.j - w}] + {v}, but dp[{first.j - w}] had already been updated for item 1 in this same pass. So item 1 went in twice (items {'{'}{formatItems(first.items)}{'}'}). The 0/1
          knapsack allows each item once.
        </p>
        <p>
          <b>Why the downward loop is safe:</b> {right.text}
        </p>
      </Callout>
    </section>
  );
}
