// The usability survey: the ten-item System Usability Scale (Brooke, 1996) with
// "DP Lens" in place of "the system", plus two open questions. It serves the beta test
// with classmates and the secondary measures of the evaluation.

import { useState } from 'preact/hooks';
import { DesignNote } from '../components/DesignNote';
import { Callout, PageHead } from '../components/ui';
import { logEvent } from '../lib/log';
import { markDone, useAppState } from '../lib/store';

export const SUS_ITEMS = [
  'I think that I would like to use DP Lens frequently.',
  'I found DP Lens unnecessarily complex.',
  'I thought DP Lens was easy to use.',
  'I think that I would need the support of a technical person to be able to use DP Lens.',
  'I found the various functions in DP Lens were well integrated.',
  'I thought there was too much inconsistency in DP Lens.',
  'I would imagine that most people would learn to use DP Lens very quickly.',
  'I found DP Lens very cumbersome to use.',
  'I felt very confident using DP Lens.',
  'I needed to learn a lot of things before I could get going with DP Lens.',
];

/** SUS score, 0–100: odd items score (x − 1), even items (5 − x), and the sum is × 2.5. */
export function susScore(r: number[]): number {
  return 2.5 * r.reduce((a, x, k) => a + (k % 2 === 0 ? x - 1 : 5 - x), 0);
}

const ROLES = ['CS6460 classmate or TA', 'Student learning DP', 'Teacher', 'Other'];

export function Survey() {
  const app = useAppState();
  const [r, setR] = useState<(number | null)[]>(() => SUS_ITEMS.map(() => null));
  const [role, setRole] = useState('');
  const [helped, setHelped] = useState('');
  const [confusing, setConfusing] = useState('');
  const [score, setScore] = useState<number | null>(null);
  const complete = r.every((x) => x !== null);

  const submit = () => {
    if (!complete) return;
    const s = susScore(r as number[]);
    setScore(s);
    logEvent('survey', 'survey', { sus: s, items: r, role, helped: helped.trim(), confusing: confusing.trim(), condition: app.condition });
    markDone('survey');
    window.scrollTo(0, 0);
  };

  if (score !== null || app.done.survey) {
    return (
      <div class="page narrow">
        <PageHead kicker="Survey" title="Thank you" />
        <Callout tone="good" title={score !== null ? `Your SUS score: ${score} of 100.` : 'Your answers are saved.'}>
          <p>Across many published studies the average SUS score is about 68, so the scale is not a percentage.</p>
          <p>
            <b>Last step:</b> press <b>Export log</b> at the top right and send the file to the teacher (beta testers: to the author). It contains your answers and your coded errors, under your
            nickname only.
          </p>
        </Callout>
        <a class="btn btn-primary" href="#/">
          Back to the unit path
        </a>
      </div>
    );
  }

  return (
    <div class="page narrow">
      <PageHead kicker="Survey · about 3 minutes" title="Rate DP Lens">
        Ten statements about using DP Lens, from 1 (strongly disagree) to 5 (strongly agree). Answer quickly with your first reaction. Then two open questions.
      </PageHead>
      <DesignNote id="survey" />
      <section class="card">
        <ol class="sus">
          {SUS_ITEMS.map((q, k) => (
            <li key={k} class="sus-item">
              <p class="sus-q">{q}</p>
              <div class="sus-scale" role="radiogroup" aria-label={q}>
                <span class="small muted">strongly disagree</span>
                {[1, 2, 3, 4, 5].map((x) => (
                  <button
                    key={x}
                    role="radio"
                    aria-checked={r[k] === x}
                    class={`effort-btn${r[k] === x ? ' on' : ''}`}
                    onClick={() => setR((old) => old.map((y, i) => (i === k ? x : y)))}
                  >
                    {x}
                  </button>
                ))}
                <span class="small muted">strongly agree</span>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section class="card">
        <label class="field">
          <span class="field-label">Which describes you best? (optional)</span>
          <select value={role} onChange={(e) => setRole((e.target as HTMLSelectElement).value)}>
            <option value="">Choose…</option>
            {ROLES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span class="field-label">What helped you most? (optional)</span>
          <textarea rows={2} value={helped} onInput={(e) => setHelped((e.target as HTMLTextAreaElement).value)} />
        </label>
        <label class="field">
          <span class="field-label">What was confusing or broken? (optional)</span>
          <textarea rows={2} value={confusing} onInput={(e) => setConfusing((e.target as HTMLTextAreaElement).value)} />
        </label>
      </section>
      <div class="controls">
        <button class="btn btn-primary" onClick={submit} disabled={!complete}>
          Submit
        </button>
        {!complete && <span class="small muted">{r.filter((x) => x === null).length} statements left.</span>}
      </div>
    </div>
  );
}
