// Learner progress, kept in this browser only. No account, no server.

import { useEffect, useState } from 'preact/hooks';
import { hashString } from './rng';
import { STAGE, isReleased } from './stage';

export type StepId =
  | 'pre'
  | 'p1-watch'
  | 'p1-predict'
  | 'p2-predict'
  | 'p1-build'
  | 'p1-explain'
  | 'p1-write'
  | 'p2-write'
  | 'p3-build'
  | 'p3-write'
  | 'reflect'
  | 'post'
  | 'survey'
  | 'v-table'
  | 'v-array'
  | 'v-complete';

export type Mode = 'Test' | 'Watch' | 'Predict' | 'Build' | 'Write' | 'Explain' | 'Reflect' | 'Study' | 'Survey';

/**
 * The two arms of the evaluation. "full" is DP Lens as designed. "view" is the
 * comparison condition: the same problems, animations and explanations, but no
 * prediction prompts, no Build, no Write and no feedback; it shows the finished card
 * and code instead. Both arms take the same Unit Check.
 */
export type Condition = 'full' | 'view';

export interface StepInfo {
  id: StepId;
  phase: 'before' | 'in' | 'after' | 'later';
  mode: Mode;
  problem: string;
  title: string;
  minutes: number;
  route: string;
  blurb: string;
}

export const PROBLEM_NAMES = {
  p1: '0/1 knapsack · table',
  p2: '0/1 knapsack · one array',
  p3: 'Complete knapsack · one array',
};

export const STEPS: StepInfo[] = [
  { id: 'pre', phase: 'before', mode: 'Test', problem: 'Unit Check', title: 'Pretest', minutes: 20, route: '#/check/pre', blurb: 'A short test before the unit. No feedback. A high Trace score lets you skip Watch.' },
  { id: 'p1-watch', phase: 'before', mode: 'Watch', problem: PROBLEM_NAMES.p1, title: 'Watch a worked example', minutes: 10, route: '#/watch', blurb: 'The table fills one cell at a time. Pause and explain each kind of step.' },
  { id: 'p1-predict', phase: 'in', mode: 'Predict', problem: PROBLEM_NAMES.p1, title: 'Predict cells', minutes: 25, route: '#/predict/table', blurb: 'Type the value of a paused cell and click the cells it depends on. In class: in pairs.' },
  { id: 'p2-predict', phase: 'in', mode: 'Predict', problem: PROBLEM_NAMES.p2, title: 'Predict in one array', minutes: 15, route: '#/predict/array', blurb: 'Same problem, one array. Then run the loop forward and catch the double count.' },
  { id: 'p1-build', phase: 'in', mode: 'Build', problem: PROBLEM_NAMES.p1, title: 'Build the spec card', minutes: 25, route: '#/build/table', blurb: 'Assemble the five slots from shuffled blocks. Some blocks are traps.' },
  { id: 'p1-explain', phase: 'in', mode: 'Explain', problem: PROBLEM_NAMES.p1, title: 'Explain your spec card', minutes: 10, route: '#/explain', blurb: 'One sentence per slot, in your own words. Then compare with the reference card.' },
  { id: 'p1-write', phase: 'after', mode: 'Write', problem: PROBLEM_NAMES.p1, title: 'Write the transition', minutes: 10, route: '#/write/table', blurb: 'Type the recurrence and pick the loop order. It runs on 206 tables.' },
  { id: 'p2-write', phase: 'after', mode: 'Write', problem: PROBLEM_NAMES.p2, title: 'Write the one-array version', minutes: 8, route: '#/write/array', blurb: 'Type dp[j] = … and choose the direction of the loop.' },
  { id: 'p3-build', phase: 'after', mode: 'Build', problem: PROBLEM_NAMES.p3, title: 'Build the complete knapsack', minutes: 8, route: '#/build/complete', blurb: 'Now items can repeat. Which slots change?' },
  { id: 'p3-write', phase: 'after', mode: 'Write', problem: PROBLEM_NAMES.p3, title: 'Write the complete knapsack', minutes: 8, route: '#/write/complete', blurb: 'One array, items can repeat. Pick the loop direction.' },
  { id: 'reflect', phase: 'after', mode: 'Reflect', problem: 'Whole unit', title: 'Reflect on your hardest slot', minutes: 5, route: '#/reflect', blurb: 'See your own error record, then write three sentences about the slot you missed most.' },
  { id: 'post', phase: 'later', mode: 'Test', problem: 'Unit Check', title: 'Posttest', minutes: 20, route: '#/check/post', blurb: 'The parallel form of the Unit Check. No feedback.' },
  { id: 'survey', phase: 'later', mode: 'Survey', problem: 'Whole unit', title: 'Rate DP Lens', minutes: 3, route: '#/survey', blurb: 'Ten quick usability questions (the System Usability Scale) and two open questions.' },
];

/** The view-only path of the comparison condition. Pretest, posttest and survey are shared. */
export const VIEW_STEPS: StepInfo[] = [
  STEPS[0],
  { ...STEPS[1], blurb: 'The table fills one cell at a time. Each pause shows the reason for the step.' },
  { id: 'v-table', phase: 'in', mode: 'Study', problem: PROBLEM_NAMES.p1, title: 'Study the solution', minutes: 25, route: '#/study/table', blurb: 'The finished spec card, the code, and a new table filled step by step with explanations.' },
  { id: 'v-array', phase: 'in', mode: 'Study', problem: PROBLEM_NAMES.p2, title: 'Study the one-array version', minutes: 25, route: '#/study/array', blurb: 'The same problem in one array, and what goes wrong when the loop runs forward.' },
  { id: 'v-complete', phase: 'after', mode: 'Study', problem: PROBLEM_NAMES.p3, title: 'Study the complete knapsack', minutes: 20, route: '#/study/complete', blurb: 'Items can repeat: the finished card, the code, and the table filled step by step.' },
  STEPS[STEPS.length - 2],
  STEPS[STEPS.length - 1],
];

export function pathFor(condition: Condition): StepInfo[] {
  return condition === 'view' ? VIEW_STEPS : STEPS;
}

/** Every step of either path, for looking up a step's mode or title by id. */
export const ALL_STEPS: StepInfo[] = [...STEPS, ...VIEW_STEPS.filter((v) => !STEPS.some((s) => s.id === v.id))];

/** How much support each mode gives, for the fading display (4 = most). */
export const SUPPORT: Partial<Record<Mode, number>> = { Watch: 4, Predict: 3, Build: 2, Write: 1 };

export const PHASES: { id: StepInfo['phase']; title: string; note: string }[] = [
  { id: 'before', title: 'Before class', note: 'About 30 minutes at home.' },
  { id: 'in', title: 'In class', note: 'The live 90-minute session. Reviewers: work through these alone; the explanations stand in for your partner.' },
  { id: 'after', title: 'After class', note: 'About 60 minutes of homework.' },
  { id: 'later', title: 'Later', note: 'After the unit, without feedback.' },
];

export interface TestRecord {
  form: 'A' | 'B';
  traceScore: number;
  debugLine: boolean;
  submittedAt: number;
}

export interface AppState {
  nickname: string;
  sessionId: string;
  /** Reviewers (classmates, TAs) can open every step without the mastery gates. */
  reviewer: boolean;
  theme: 'auto' | 'light' | 'dark';
  done: Partial<Record<StepId, boolean>>;
  watchSkipped: boolean;
  tests: { pre?: TestRecord; post?: TestRecord };
  condition: Condition;
}

const KEY = 'dplens.state.v1';

function fresh(): AppState {
  return {
    nickname: '',
    sessionId: Math.random().toString(36).slice(2, 10),
    reviewer: false,
    theme: 'auto',
    done: {},
    watchSkipped: false,
    tests: {},
    condition: conditionFromUrl() ?? 'full',
  };
}

/** `?condition=view` (or `full`) in the link sets the evaluation arm, as a study would assign it. */
export function conditionFromUrl(): Condition | null {
  try {
    const c = new URLSearchParams(location.search).get('condition');
    return c === 'view' || c === 'full' ? c : null;
  } catch {
    return null;
  }
}

/**
 * `?demo=1` in the link pre-fills the inputs that the walkthrough video uses (nickname,
 * the first Predict cell, the Build card, the one-array Write formula), so the demo needs
 * clicks only. Without it nothing is pre-filled.
 */
export function isDemo(): boolean {
  try {
    return new URLSearchParams(location.search).has('demo');
  } catch {
    return false;
  }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = { ...fresh(), ...JSON.parse(raw) } as AppState;
      const fromUrl = conditionFromUrl();
      return fromUrl ? { ...saved, condition: fromUrl } : saved;
    }
  } catch {
    // Private windows can block storage; the app still works for this visit.
  }
  return fresh();
}

let state = load();
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // See load().
  }
  listeners.forEach((l) => l());
}

export function markDone(id: StepId): void {
  if (!state.done[id]) setState({ done: { ...state.done, [id]: true } });
}

/** Clears progress only; the nickname, theme, reviewer pass and condition are settings and stay. */
export function resetProgress(): void {
  setState({ ...fresh(), nickname: state.nickname, theme: state.theme, reviewer: state.reviewer, condition: state.condition });
}

export function useAppState(): AppState {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((x) => x + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return state;
}

/**
 * A step opens when it is released in this version and every released step before it
 * is done. Reviewers skip the second condition, never the first.
 */
export function isUnlocked(s: AppState, id: StepId, stage = STAGE): boolean {
  if (!isReleased(id, stage)) return false;
  const path = pathFor(s.condition ?? 'full');
  const k = path.findIndex((x) => x.id === id);
  if (k < 0) return false;
  if (s.reviewer) return true;
  return path.slice(0, k).every((x) => !isReleased(x.id, stage) || !!s.done[x.id]);
}

/** The next step on the learner's path that is released in this version, if any. */
export function nextStep(id: StepId, stage = STAGE, condition: Condition = state.condition ?? 'full'): StepInfo | null {
  const path = pathFor(condition);
  const k = path.findIndex((x) => x.id === id);
  return path.slice(k + 1).find((x) => isReleased(x.id, stage)) ?? null;
}

/** Pretest and posttest use opposite forms, counterbalanced by nickname. */
export function formFor(s: AppState, phase: 'pre' | 'post'): 'A' | 'B' {
  const preForm = hashString(s.nickname.toLowerCase() || s.sessionId) % 2 === 0 ? 'A' : 'B';
  if (phase === 'pre') return preForm;
  return preForm === 'A' ? 'B' : 'A';
}

/** A stable seed per learner, so the same nickname sees the same generated tables. */
export function learnerSeed(s: AppState, salt: string): number {
  return hashString(`${s.nickname.toLowerCase() || s.sessionId}:${salt}`);
}
