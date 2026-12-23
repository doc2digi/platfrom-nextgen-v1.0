import { describe, expect, it } from 'vitest';
import { canPublishProject, canStartLearner, launchPlans } from '../plans';

const free = launchPlans[0];

describe('launch entitlements', () => {
  it('counts distinct published projects, so republishing a lesson does not consume another slot', () => {
    const published = new Set(['lesson-a', 'lesson-b']);
    expect(canPublishProject(free, published, 'lesson-a')).toBe(true);
    expect(canPublishProject(free, published, 'lesson-c')).toBe(false);
  });

  it('counts a unique learner only once in the billing period', () => {
    expect(canStartLearner(free, 50, true)).toBe(true);
    expect(canStartLearner(free, 50, false)).toBe(false);
  });
});
