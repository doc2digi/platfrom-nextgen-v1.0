import { afterEach, expect, test, vi } from 'vitest';
import type { PublishedDeployment } from '../../../../domain/src/deployment';
import { handoffLesson, takeOpenedLesson } from '../lessonOpening';

const deployment = { id: 'lesson' } as PublishedDeployment;
afterEach(() => { vi.useRealTimers(); takeOpenedLesson('', '', ''); });

test('reuses only a matching authorized opening once', () => {
  handoffLesson('learner', 'session', 'lesson', deployment);
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toBe(deployment);
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toBeUndefined();
});

test.each([
  ['another-account', 'session', 'lesson'],
  ['learner', 'another-session', 'lesson'],
  ['learner', 'session', 'another-lesson'],
])('does not reuse a handoff for %s/%s/%s', (uid, session, lesson) => {
  handoffLesson('learner', 'session', 'lesson', deployment);
  expect(takeOpenedLesson(uid, session, lesson)).toBeUndefined();
});

test('later visits must authorize again', () => {
  vi.useFakeTimers();
  handoffLesson('learner', 'session', 'lesson', deployment);
  vi.advanceTimersByTime(30_000);
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toBeUndefined();
});
