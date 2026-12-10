# DP Lens

A step-based tutor for knapsack dynamic programming, built as a project for CS6460
(Educational Technology) at Georgia Tech.

**Live version: https://avengersstark.github.io/dp-lens/**

Learners open a URL, type a nickname, and follow a unit path. Every problem is
organized by a five-slot spec card (state, base case, transition, evaluation order,
answer), and support fades across four modes:

| Mode | What the learner does | Where |
|---|---|---|
| Watch | Steps through an animated worked example; answers self-explanation questions at pauses | `src/pages/Watch.tsx` |
| Predict | Types the value of a paused cell and clicks the cells it depends on; feedback is keyed to the error; escalating hints; mastery gate | `src/pages/Predict.tsx` |
| Build | Assembles the spec card from shuffled blocks with distractors (a Parsons problem); the card is run on 66 instances | `src/pages/Build.tsx` |
| Write | Types the transition in a small notation and picks the loop order; it runs on 206 instances and traces the first wrong cell | `src/pages/Write.tsx` |

Plus a test mode (Unit Check, parallel forms A and B, no feedback) and a teacher
page that merges exported logs into an error board.

## Final version (December 2026)

The default release is now stage 4: every step is open. New in this version:

- **The comparison condition of the evaluation.** A view-only version of the unit with the
  same problems, animation and explanations, but no prediction prompts, Build, Write or
  feedback; it shows the finished spec card and code instead (`src/pages/Study.tsx`).
  A study link sets it with `?condition=view`; reviewers can switch on the start page.
  Exported logs carry the version.
- **Rubric scoring on the Teacher view.** Every open Unit Check answer is scored 0, 1 or 2
  next to its anchor; totals are out of 21. Two CSV exports: one row per learner (for the
  ANCOVA) and one row per rated item with the rater's name (for Cohen's kappa).
- **Usability survey.** The ten-item System Usability Scale and two open questions, after
  the posttest, summarized on the Teacher view.
- **Analysis script.** `analysis/analyze.py` (Python standard library only) runs the
  pre-registered ANCOVA, Hedges' g and Cohen's kappa on the exported files.
  `python3 analysis/analyze.py --simulate 36` prints a synthetic file to try it on.
- The lesson plan has a reviewer walk-through and a table of what each version does
  during the study week.

The demo data on the Teacher view is synthetic and has no difference between versions
built in. No learning gains are claimed.

## Run it

Needs Node.js 20 or newer.

```bash
npm install
npm run dev                 # http://localhost:5173
```

Other scripts: `npm test` (Vitest), `npm run typecheck`, `npm run build` (writes `dist/`),
`npm run preview` (serves the build).

For a recording or a review, a fresh browser window works best. Use **Reset my progress** at
the bottom of the start page to start over. Reviewers can turn on the **reviewer pass**
on the start page to open every step without the mastery gates.

## Release stages

The unit is released in stages that follow the project timeline. `STAGE` in
`src/lib/stage.ts` sets which steps this version opens; the others show
"Opens in Milestone N" on the unit path and cannot be entered.

| Stage | Opens |
|---|---|
| 1 (Milestone 1) | Watch, Predict (table) |
| 2 (Milestone 2) | + Predict (one array), Build, Explain, Write (table and one array), Reflect, Lesson plan |
| 3 (Milestone 3) | + Complete knapsack (Build, Write), Unit Check pretest and posttest, Teacher view |
| 4 (final) | + the view-only comparison version, the usability survey, rubric scoring and data export |

`VITE_STAGE=4 npm run dev` opens everything locally without changing the default.

## Deploy to GitHub Pages

The build is static and uses relative paths, so it works under any repository name.
`npm run deploy` runs the tests, builds, and pushes `dist/` to the `gh-pages` branch,
which GitHub Pages serves (Settings → Pages → Deploy from a branch → `gh-pages`, `/`).

## How it is built

- Preact 10, TypeScript, Vite, and hand-drawn SVG. No third-party scripts, no web
  fonts, no accounts: it loads from mainland China and runs offline once loaded.
- `src/lib/notation.ts`: the Write notation. A hand-written parser and tree-walking
  interpreter; nothing goes through `eval`. Every value carries the multiset of items
  that built it, which is how a reused item shows up as `1×2`.
- `src/lib/runner.ts`: runs a spec (base case, transition, loop order) the way a
  program would, records every read and write, finds the first wrong write, traces
  back from a wrong answer, and diagnoses the root cause with a misconception code.
- `src/lib/knapsack.ts`: the answer key. Truth tables come from enumerating packings,
  not from the recurrence being taught.
- `src/lib/check.ts`, `src/lib/build.ts`: Write and Build checking. Cards are judged by
  running them, so valid alternatives (right-to-left rows, column order, an "exactly
  j" state with its matching base case and answer) pass, and each distractor fails
  with feedback on the slot that caused it.
- `src/lib/tutor.ts`: Predict's explanations, hints, and the classifier for wrong
  values and wrong dependency sets.
- `src/lib/codes.ts`: the misconception code book shared by every mode and the error board.
- `src/lib/log.ts`: the event log (browser storage, exported as JSON).

## Status against the proposal

| Proposal item | Status |
|---|---|
| Watch, Predict (0/1, table) | Done; mastery gate and three-level hints |
| Build (0/1, table), Write (0/1, table) | Done |
| One-array 0/1: Predict with item tracking, forward-loop experiment, Write | First version done |
| Complete knapsack: Build and Write | First version done |
| Spec card stated aloud (in class) | In-app version: Explain your spec card, with self-rating against the reference |
| Three-sentence reflection (after class) | In-app version: Reflect, showing the learner's own coded errors by slot |
| Mental effort rating after each mode (evaluation plan) | Done; summarized on the teacher page |
| Unit Check, forms A and B, counterbalanced by nickname | Done; open parts are rubric-scored from the teacher page |
| Error board with labeled synthetic demo data | Done |
| Minute-by-minute lesson plan | First version in the app (Lesson plan page) |
| Reviewer support | Reviewer pass (opens every step), a 15-minute tour, a design note on each page |
| Event log export | Done |
| View-only comparison version for the evaluation | Done (`?condition=view`, or the switch on the start page) |
| Rubric scoring, CSV export, analysis script | Done |
| System Usability Scale for the beta test | Done (in-app survey) |
| Optional Cloudflare Workers log endpoint | Not built (fallback in use: learners export a file) |
| Optional Chinese glosses | On hold; English-only with plain-English hover definitions |
| Instructions and Evaluation documents | Written for the final submission (outside this repository) |
