import { expect, test } from 'vitest';
import { aggregateInteractions, type InteractionEvent } from './interactionAnalytics';
const event = (id:string, learnerId:string, values:Partial<InteractionEvent> = {}):InteractionEvent => ({id, learnerId, event:'completed', interactionId:'q1', recordedAt:1, ...values});

test('aggregates learner outcomes without letting retries inflate accuracy', () => {
  const attempts = [event('wrong','a',{correct:false, attemptNumber:1, answerSeconds:10}), event('retry','a',{correct:true, attemptNumber:2, recordedAt:2, answerSeconds:6}), event('right','b',{correct:true, attemptNumber:1, answerSeconds:8})];
  const summary = aggregateInteractions([...attempts, attempts[0]]);
  expect(summary).toMatchObject({learners:2, submissions:3, firstTryAccuracy:50, latestAccuracy:100, retries:1, averageSeconds:8});
  expect(summary.checkpoints[0]).toMatchObject({learners:2, latestIncorrect:0, firstTryAccuracy:50});
});

test('tracks presented but unanswered learners without treating ungraded work as wrong', () => {
  const summary = aggregateInteractions([event('present','a',{event:'presented'}), event('work','b')]);
  expect(summary).toMatchObject({learners:2, latestAccuracy:null, firstTryAccuracy:null, averageSeconds:null});
  expect(summary.checkpoints[0]).toMatchObject({presented:1, unanswered:1, latestIncorrect:0});
});

test('overall accuracy counts each learner separately for each checkpoint', () => {
  const summary = aggregateInteractions([event('a','same',{correct:true, attemptNumber:1}), event('b','same',{interactionId:'q2', correct:false, attemptNumber:1})]);
  expect(summary).toMatchObject({learners:1, firstTryAccuracy:50, latestAccuracy:50});
  expect(summary.checkpoints[0].id).toBe('q2');
});


test('same-time retries use the later attempt number regardless of event ordering', () => {
  const summary = aggregateInteractions([event('retry','a',{correct:true, attemptNumber:2}), event('initial','a',{correct:false, attemptNumber:1})]);
  expect(summary.latestAccuracy).toBe(100);
  expect(summary.checkpoints[0].latestAccuracy).toBe(100);
});
