import { expect, test } from 'vitest';
import type { InteractiveVideoProject } from '../../../../domain/src/project/types';
import { buildPublishedVideoManifest } from '../../../../domain/src/publishing/buildPublishedVideoManifest';
import { platformLearnerProgress } from '../platformLearnerProgress';

function manifestFixture() {
  const project: InteractiveVideoProject = {
    id: 'project-1',
    title: 'Compliance Training',
    description: '',
    videoUrl: 'https://example.com/video.mp4',
    videoType: 'direct',
    duration: 100,
    playbackRestrictions: {
      sequentialViewing: true,
    },
    publishing: {
      completion: {
        requiredWatchPercent: 90,
        passingScorePercent: 70,
        requireRequiredInteractions: true,
        requirePassingScore: true,
      },
    },
    interactions: [
      {
        id: 'q1',
        type: 'true-false',
        timestamp: 20,
        pauseVideo: true,
        x: 50,
        y: 50,
        title: 'Question 1',
        question: 'True?',
        isTrue: true,
        points: 2,
      },
      {
        id: 'q2',
        type: 'multiple-choice',
        timestamp: 60,
        pauseVideo: true,
        x: 50,
        y: 50,
        title: 'Question 2',
        question: 'Choose',
        points: 1,
        options: [
          { id: 'a', text: 'A', isCorrect: true },
          { id: 'b', text: 'B', isCorrect: false },
        ],
      },
    ],
    bookmarks: [],
    createdTimestamp: 1,
    updatedTimestamp: 2,
  };

  return buildPublishedVideoManifest(project, {
    publishedAt: 1000,
  });
}


test('restores checkpoint and graded answer counts from evidence without double counting stored answers', () => {
  const result = platformLearnerProgress({ answers: [{ questionId: 'q1', isCorrect: false }], evidence: { interactionAttempts: {
    q1: { completed: true, correct: true }, q2: { completed: true, correct: false }, note: { completed: true }, pending: { completed: false, correct: true }
  } } }, 'session', 'Lesson');
  expect(result).toMatchObject({ checkpointCount: 3, answerCount: 2, correctAnswerCount: 1, lessonTitle: 'Lesson' });
});

test('recovers completion from saved evidence and marks a fallback completion timestamp as estimated', () => {
  const result = platformLearnerProgress({ status: 'In Progress', score: 100, lastActivityAt: 1234, evidence: { currentTime: 100, furthestWatchedTime: 100, interactionAttempts: {
    q1: { interactionId: 'q1', attempts: 1, completed: true, correct: true }, q2: { interactionId: 'q2', attempts: 1, completed: true, correct: true }
  } } }, 'session', 'Lesson', manifestFixture());
  expect(result).toMatchObject({ status: 'Passed', scoreFinal: true, completedAt: 1234, completedAtEstimated: true, answerCount: 2 });
});

test('a perfect answer score does not complete an unwatched lesson', () => {
  const result = platformLearnerProgress({ score: 100, evidence: { currentTime: 0, furthestWatchedTime: 0, interactionAttempts: { q1: { interactionId: 'q1', attempts: 1, completed: true, correct: true }, q2: { interactionId: 'q2', attempts: 1, completed: true, correct: true } } } }, 'session', 'Lesson', manifestFixture());
  expect(result).toMatchObject({ status: 'In Progress', completedAt: 0, completedAtEstimated: false });
});

test('preserves recorded completion dates and legacy answer counts', () => {
  const result = platformLearnerProgress({ status: 'Completed', completedAt: '2026-11-20T02:00:00Z', answers: [{ questionId: 'q1', isCorrect: true }] }, 'session', 'Lesson');
  expect(result).toMatchObject({ completedAt: Date.parse('2026-11-20T02:00:00Z'), completedAtEstimated: false, checkpointCount: 1, answerCount: 1 });
});


test('ignores a legacy perfect score without recorded answers', () => {
  expect(platformLearnerProgress({ score: 100, answers: [] }, 'session', 'Lesson').score).toBe(0);
});

test('a lesson with no graded checkpoints does not display a perfect score', () => {
  const manifest = manifestFixture();
  manifest.interactions.forEach(item => { item.rule.graded = false; });
  const result = platformLearnerProgress({ score: 100, evidence: { currentTime: 0, furthestWatchedTime: 0, interactionAttempts: {} } }, 'session', 'Lesson', manifest);
  expect(result).toMatchObject({ score: 0, checkpointCount: 0, answerCount: 0, status: 'In Progress' });
});


test('score stays current while a graded checkpoint is unanswered', () => {
  const result = platformLearnerProgress({ evidence: { currentTime: 50, furthestWatchedTime: 50, interactionAttempts: {
    q1: { interactionId: 'q1', attempts: 1, completed: true, correct: true }
  } } }, 'session', 'Lesson', manifestFixture());
  expect(result.scoreFinal).toBe(false);
});


test('learner reports expose progress totals and points without exposing answer keys', () => {
  const result=platformLearnerProgress({evidence:{currentTime:50,furthestWatchedTime:50,interactionAttempts:{q1:{interactionId:'q1',attempts:1,completed:true,correct:true}}}},'session','Lesson',manifestFixture());
  expect(result).toMatchObject({watchPercent:50,earnedPoints:2,availablePoints:3,totalCheckpointCount:2,completedCheckpointCount:1,requiredCheckpointCount:2,requiredCheckpointsCompleted:1});
  expect(result.checkpointProgress?.[0]).toMatchObject({id:'q1',graded:true,points:2,completed:true,correct:true,attempts:1});
  expect(result.checkpointProgress?.[0]).not.toHaveProperty('isTrue');
});
