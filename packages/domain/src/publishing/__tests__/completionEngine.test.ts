import { describe, expect, it } from 'vitest';
import type { InteractiveVideoProject } from '../../project/types';
import { buildPublishedVideoManifest } from '../buildPublishedVideoManifest';
import { evaluatePublishedVideoCompletion } from '../completionEngine';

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

it('excludes unselected branch retries from requirements and scoring', () => {
  const manifest=manifestFixture();
  manifest.interactions[0].payload.videoBranching={enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:10,returnTime:21,retryInteractionId:'q2'}]};
  const result=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:{q1:{interactionId:'q1',attempts:1,completed:true,correct:true,response:{booleanAnswer:true}}}});
  expect(result.requirementsSatisfied).toBe(true);
  expect(result.interactions.requiredTotal).toBe(1);
  expect(result.score.availablePoints).toBe(2);
  expect(result.score.percent).toBe(100);
});

it('requires the selected retry and derives the route from the answer rather than claimed correctness', () => {
  const manifest=manifestFixture();
  manifest.completion.requirePassingScore=false;
  manifest.interactions[0].payload.videoBranching={enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:10,returnTime:21,retryInteractionId:'q2'}]};
  const attempts={q1:{interactionId:'q1',attempts:1,completed:true,correct:true,score:1,response:{booleanAnswer:false}}};
  const incomplete=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:attempts});
  expect(incomplete.interactions.missingRequiredInteractionIds).toEqual(['q2']);
  expect(incomplete.score.earnedPoints).toBe(0);
  const complete=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:{...attempts,q2:{interactionId:'q2',attempts:1,completed:true,correct:true}}});
  expect(complete.requirementsSatisfied).toBe(true);
});

it('does not accept a branching checkpoint as complete without an answer', () => {
  const manifest=manifestFixture();
  manifest.interactions[0].payload.videoBranching={enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:10,returnTime:21,retryInteractionId:'q2'}]};
  const result=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:{q1:{interactionId:'q1',attempts:1,completed:true,correct:true}}});
  expect(result.interactions.missingRequiredInteractionIds).toEqual(['q1']);
});

it('a verified successful retry satisfies the original concept without adding another scored question', () => {
  const manifest=manifestFixture();
  manifest.interactions[0].payload.videoBranching={enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:10,returnTime:21,retryInteractionId:'q2'}]};
  const attempts={q1:{interactionId:'q1',attempts:1,completed:true,response:{booleanAnswer:false}},q2:{interactionId:'q2',attempts:1,completed:true,correct:false,score:0,response:{selectedOptionId:'a'}}};
  const result=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:attempts});
  expect(result.requirementsSatisfied).toBe(true);
  expect(result.score.availablePoints).toBe(2);
  expect(result.score.percent).toBe(100);
  const forged=evaluatePublishedVideoCompletion(manifest,{currentTime:100,furthestWatchedTime:100,interactionAttempts:{...attempts,q2:{...attempts.q2,correct:true,score:1,response:{selectedOptionId:'b'}}}});
  expect(forged.score.percent).toBe(0);
  expect(forged.requirementsSatisfied).toBe(false);
});

describe('evaluatePublishedVideoCompletion', () => {
  it('passes when watch, required interaction, and score rules are satisfied', () => {
    const result = evaluatePublishedVideoCompletion(
      manifestFixture(),
      {
        currentTime: 40,
        furthestWatchedTime: 95,
        interactionAttempts: {
          q1: {
            interactionId: 'q1',
            attempts: 1,
            completed: true,
            correct: true,
          },
          q2: {
            interactionId: 'q2',
            attempts: 2,
            completed: true,
            correct: true,
          },
        },
      },
    );

    expect(result.completionStatus).toBe('completed');
    expect(result.successStatus).toBe('passed');
    expect(result.completed).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.watch.percent).toBe(95);
    expect(result.score.percent).toBe(100);
    expect(result.reasons).toEqual([]);
  });

  it('uses furthest watched position rather than last position after rewind', () => {
    const result = evaluatePublishedVideoCompletion(
      manifestFixture(),
      {
        currentTime: 10,
        furthestWatchedTime: 95,
        interactionAttempts: {
          q1: {
            interactionId: 'q1',
            attempts: 1,
            completed: true,
            correct: true,
          },
          q2: {
            interactionId: 'q2',
            attempts: 1,
            completed: true,
            correct: true,
          },
        },
      },
    );

    expect(result.watch.satisfied).toBe(true);
    expect(result.completed).toBe(true);
  });

  it('returns failed when completion requirements are met but score is below passing', () => {
    const result = evaluatePublishedVideoCompletion(
      manifestFixture(),
      {
        currentTime: 95,
        furthestWatchedTime: 95,
        interactionAttempts: {
          q1: {
            interactionId: 'q1',
            attempts: 1,
            completed: true,
            correct: true,
          },
          q2: {
            interactionId: 'q2',
            attempts: 1,
            completed: true,
            correct: false,
          },
        },
      },
    );

    expect(result.score.percent).toBeCloseTo(66.67, 2);
    expect(result.completionStatus).toBe('completed');
    expect(result.successStatus).toBe('failed');
    expect(result.completed).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.requirementsSatisfied).toBe(false);
  });

  it('stays incomplete when required interactions are missing', () => {
    const result = evaluatePublishedVideoCompletion(
      manifestFixture(),
      {
        currentTime: 95,
        furthestWatchedTime: 95,
        interactionAttempts: {
          q1: {
            interactionId: 'q1',
            attempts: 1,
            completed: true,
            correct: true,
          },
        },
      },
    );

    expect(result.completionStatus).toBe('incomplete');
    expect(result.interactions.missingRequiredInteractionIds).toEqual([
      'q2',
    ]);
  });
});


it('does not award a perfect score when there are no graded points', () => {
  const manifest = manifestFixture();
  manifest.interactions.forEach(item => { item.rule.graded = false; });
  const result = evaluatePublishedVideoCompletion(manifest, { currentTime: 0, furthestWatchedTime: 0, interactionAttempts: {} });
  expect(result.score.percent).toBe(0);
  expect(result.completed).toBe(false);
  expect(result.passed).toBe(false);
});

it('scores unanswered graded checkpoints as zero', () => {
  const result = evaluatePublishedVideoCompletion(manifestFixture(), { currentTime: 0, furthestWatchedTime: 0, interactionAttempts: {} });
  expect(result.score.percent).toBe(0);
});
