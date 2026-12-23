import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { LessonInteractionSummary } from './LessonInteractionSummary';
import type { InteractionEvent } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
const events:InteractionEvent[] = [
  {id:'first', event:'completed', interactionId:'q1', learnerId:'a', attemptNumber:1, correct:false, recordedAt:1, revision:{question:'Ratio question'}},
  {id:'retry', event:'completed', interactionId:'q1', learnerId:'a', attemptNumber:2, correct:true, recordedAt:2, revision:{question:'Ratio question'}},
  {id:'present', event:'presented', interactionId:'q1', learnerId:'b', recordedAt:1, revision:{question:'Ratio question'}},
  {id:'ungraded', event:'completed', interactionId:'q2', learnerId:'a', recordedAt:1, revision:{question:'Reflection question'}},
];
test('charts show recovery after retries, unanswered learners and the existing table', () => {
  render(<LessonInteractionSummary events={events}/>);
  const chart = screen.getByRole('figure', {name:'Checkpoint accuracy chart'});
  expect(within(chart).getByRole('img', {name:'First try: 0%'})).toBeVisible();
  expect(within(chart).getByRole('img', {name:'Latest answer: 100%'})).toBeVisible();
  expect(within(chart).getByRole('img', {name:'First try: not recorded'})).toBeVisible();
  const outcomes = screen.getByRole('figure', {name:'Checkpoint learner outcomes chart'});
  expect(within(outcomes).getByRole('img', {name:'Ratio question: 1 correct, 0 incorrect, 0 ungraded, 1 unanswered'})).toBeVisible();
  expect(within(outcomes).getByRole('img', {name:'Reflection question: 0 correct, 0 incorrect, 1 ungraded, 0 unanswered'})).toBeVisible();
  expect(screen.getByRole('table')).toBeVisible();
});
test('charts can sort by accuracy and participation', () => {
  render(<LessonInteractionSummary events={[...events, {id:'wrong', event:'completed', interactionId:'q3', learnerId:'c', correct:false, attemptNumber:1, revision:{question:'Hard question'}}]}/>);
  fireEvent.change(screen.getByRole('combobox', {name:'Chart order'}), {target:{value:'accuracy'}});
  const chart = screen.getByRole('figure', {name:'Checkpoint accuracy chart'});
  expect(within(chart).getAllByRole('img')[0]).toHaveAttribute('aria-label','First try: 0%');
  expect(within(chart).getAllByRole('img')[1]).toHaveAttribute('aria-label','Latest answer: 0%');
});
test('no graphs are shown for empty or unavailable data', () => {
  const {rerender} = render(<LessonInteractionSummary events={[]}/>);
  expect(screen.queryByRole('figure')).not.toBeInTheDocument();
  rerender(<LessonInteractionSummary events={events} error="Unable to load"/>);
  expect(screen.getByRole('alert')).toHaveTextContent('Unable to load');
  expect(screen.queryByRole('figure')).not.toBeInTheDocument();
});
