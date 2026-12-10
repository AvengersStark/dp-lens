import { describe, expect, it } from 'vitest';
import { isReleased, pageReleased, STAGE } from '../src/lib/stage';
import { type AppState, type Condition, STEPS, VIEW_STEPS, isUnlocked, nextStep } from '../src/lib/store';

const learner = (done: AppState['done'] = {}, reviewer = false, condition: Condition = 'full'): AppState => ({
  nickname: 'demo',
  sessionId: 'test',
  reviewer,
  theme: 'auto',
  done,
  watchSkipped: false,
  tests: {},
  condition,
});

describe('staged releases', () => {
  it('Milestone 1 opens Watch and Predict only', () => {
    expect(STEPS.filter((s) => isReleased(s.id, 1)).map((s) => s.id)).toEqual(['p1-watch', 'p1-predict']);
  });

  it('defaults to the final version', () => {
    expect(STAGE).toBe(4);
  });

  it('M2 releases its learning experience without M3 assessments', () => {
    expect(STEPS.filter((s) => isReleased(s.id, 2)).map((s) => s.id)).toEqual([
      'p1-watch', 'p1-predict', 'p2-predict', 'p1-build', 'p1-explain', 'p1-write', 'p2-write', 'reflect',
    ]);
    expect(pageReleased('lesson', 2)).toBe(true);
    expect(pageReleased('teacher', 2)).toBe(false);
    expect(isUnlocked(learner({}, true), 'post', 2)).toBe(false);
    expect(isUnlocked(learner({}, true), 'p3-write', 2)).toBe(false);
  });

  it('M3 adds the complete knapsack, the Unit Check and the teacher view', () => {
    expect(STEPS.filter((s) => !isReleased(s.id, 3)).map((s) => s.id)).toEqual(['survey']);
    expect(pageReleased('teacher', 3)).toBe(true);
    expect(isUnlocked(learner({}, true), 'post', 3)).toBe(true);
    expect(nextStep('reflect', 3)?.id).toBe('post');
    expect(nextStep('post', 3)).toBeNull();
  });

  it('an unreleased step never blocks the steps after it', () => {
    // The pretest opens in Milestone 3, so in Milestone 1 Watch is the first open step.
    expect(isUnlocked(learner(), 'p1-watch', 1)).toBe(true);
    expect(isUnlocked(learner(), 'p1-predict', 1)).toBe(false);
    expect(isUnlocked(learner({ 'p1-watch': true }), 'p1-predict', 1)).toBe(true);
  });

  it('the reviewer pass opens released steps but not later ones', () => {
    expect(isUnlocked(learner({}, true), 'p1-predict', 1)).toBe(true);
    expect(isUnlocked(learner({}, true), 'p1-build', 1)).toBe(false);
    expect(isUnlocked(learner({}, true), 'p1-build', 2)).toBe(true);
  });

  it('the next step skips what is not released yet', () => {
    expect(nextStep('p1-predict', 1)).toBeNull();
    expect(nextStep('p1-predict', 2)?.id).toBe('p2-predict');
    expect(nextStep('p2-write', 2)?.id).toBe('reflect');
    expect(nextStep('p2-write', 3)?.id).toBe('p3-build');
  });

  it('the final version opens everything in path order', () => {
    expect(STEPS.every((s) => isReleased(s.id, 4))).toBe(true);
    for (let k = 0; k + 1 < STEPS.length; k++) expect(nextStep(STEPS[k].id, 4)?.id).toBe(STEPS[k + 1].id);
  });

  it('the view-only comparison path shares the tests and the survey, and nothing to construct', () => {
    expect(VIEW_STEPS.map((s) => s.id)).toEqual(['pre', 'p1-watch', 'v-table', 'v-array', 'v-complete', 'post', 'survey']);
    expect(VIEW_STEPS.some((s) => ['Predict', 'Build', 'Write'].includes(s.mode))).toBe(false);
    for (let k = 0; k + 1 < VIEW_STEPS.length; k++) expect(nextStep(VIEW_STEPS[k].id, 4, 'view')?.id).toBe(VIEW_STEPS[k + 1].id);
  });

  it('each version opens only its own steps, even with the reviewer pass', () => {
    expect(isUnlocked(learner({}, true, 'view'), 'v-table', 4)).toBe(true);
    expect(isUnlocked(learner({}, true, 'view'), 'p1-predict', 4)).toBe(false);
    expect(isUnlocked(learner({}, true, 'full'), 'v-table', 4)).toBe(false);
    expect(isUnlocked(learner({ pre: true, 'p1-watch': true }, false, 'view'), 'v-table', 4)).toBe(true);
    expect(isUnlocked(learner({ pre: true }, false, 'view'), 'v-table', 4)).toBe(false);
  });
});
