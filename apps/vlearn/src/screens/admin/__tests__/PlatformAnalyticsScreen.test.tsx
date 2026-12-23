import {fireEvent, render, screen, within} from '@testing-library/react';
import {expect, test, vi} from 'vitest';
import {PlatformAnalyticsScreen, Interactions} from '../PlatformAnalyticsScreen';

vi.mock('../../../../../../packages/infrastructure/src/client/platformAdminService', () => ({
  fetchPlatformOverview: async () => ({
    summary: {}, organizations: [], publishedLessons: [{ deploymentId: 'lesson', title: 'Ocean lesson' }],
    learnerActivity: [
      {sessionId: 'a', deploymentId: 'lesson', learnerId: 'a', learnerName: 'Asha', learnerEmail: 'a@example.com', status: 'Completed', score: 0, timeSpentSeconds: 60, lastActivityAt: Date.now()},
      {sessionId: 'b', deploymentId: 'lesson', learnerId: 'b', learnerName: 'Ben', learnerEmail: 'b@example.com', status: 'In Progress', score: 100, timeSpentSeconds: 60, lastActivityAt: Date.now()},
    ],
  }),
}));
vi.mock('../../../../../../packages/infrastructure/src/client/rbacService', () => ({
  fetchCreatorInteractionEvents: async () => ({events: [{
    id: 'attempt', deploymentId: 'lesson', learnerId: 'a', event: 'completed', interactionId: 'q1', recordedAt: Date.now(),
    correct: false, attemptNumber: 2, answerSeconds: 8,
    revision: {question: 'Which ocean is largest?', learnerAnswer: 'Atlantic', correctAnswer: 'Pacific'},
  }, {
    id: 'attempt-2', deploymentId: 'lesson', learnerId: 'a', event: 'completed', interactionId: 'q2', recordedAt: Date.now(), correct: true,
    revision: { question: 'Second checkpoint' },
  }, {
    id: 'attempt-3', deploymentId: 'lesson', learnerId: 'b', learnerName: 'Ben', event: 'completed', interactionId: 'q1', recordedAt: Date.now(), correct: true,
    revision: { question: 'Ben checkpoint' },
  }]}),
}));
vi.mock('../AssessmentRecordsPanel', () => ({AssessmentRecordsPanel: () => null}));


test('groups lessons, then learners, then recorded attempts with collapsed defaults', async () => {
  render(<PlatformAnalyticsScreen />);
  expect(await screen.findByText(/50% completion rate/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', {name:'Interactions'}));
  expect(screen.queryByRole('textbox', {name:'Search learners'})).not.toBeInTheDocument();
  const lesson = screen.getByRole('heading', {name:'Ocean lesson'}).closest('details')!;
  expect(lesson).not.toHaveAttribute('open');
  expect(lesson).toHaveTextContent('2 learners');
  fireEvent.click(lesson.querySelector('summary')!);
  const learner = screen.getByRole('heading', {name:'Asha'}).closest('details')!;
  expect(learner).not.toHaveAttribute('open');
  expect(learner).toHaveTextContent('2 checkpoints');
  expect(learner).not.toHaveTextContent('Ben checkpoint');
  expect(screen.getByText('Which ocean is largest?')).not.toBeVisible();
  fireEvent.click(learner.querySelector('summary')!);
  expect(screen.getByText('Which ocean is largest?')).toBeVisible();
  expect(screen.getByText('Ben checkpoint')).not.toBeVisible();
  fireEvent.click(screen.getByText('Which ocean is largest?'));
  expect(screen.getByText('Atlantic')).toBeVisible();
  expect(screen.getByText('Pacific')).toBeVisible();
  expect(screen.getByText('8 seconds')).toBeVisible();
  fireEvent.click(lesson.querySelector('summary')!);
  expect(screen.getByText('Atlantic')).not.toBeVisible();
});

test('filters learners and results within lesson groups', async () => {
  render(<PlatformAnalyticsScreen />);
  await screen.findByText(/50% completion rate/);
  fireEvent.click(screen.getByRole('button', {name:'Interactions'}));
  fireEvent.change(screen.getByPlaceholderText('Search learner, email, lesson or interaction'), {target:{value:'a@example.com'}});
  const lesson = screen.getByRole('heading', {name:'Ocean lesson'}).closest('details')!;
  expect(lesson).toHaveTextContent('1 learners');
  expect(lesson).not.toHaveTextContent('Ben checkpoint');
  fireEvent.change(screen.getByRole('combobox', {name:'Filter interaction results'}), {target:{value:'incorrect'}});
  expect(screen.getByText('Which ocean is largest?')).toBeInTheDocument();
  expect(screen.queryByText('Second checkpoint')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', {name:'Filter interaction results'}), {target:{value:'correct'}});
  expect(screen.queryByText('Which ocean is largest?')).not.toBeInTheDocument();
  expect(screen.getByText('Second checkpoint')).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('Search learner, email, lesson or interaction'), {target:{value:'nobody'}});
  expect(screen.getByText(/No analytics data matches/)).toBeVisible();
});

test('paginates 100 learners independently within each lesson', () => {
  const events = Array.from({length:100}, (_, i) => ({ id:`event-${i}`, event:'completed', deploymentId:'course', lessonTitle:'Large course', learnerId:`learner-${i}`, learnerName:`Learner ${String(i).padStart(3,'0')}`, interactionId:'q1', correct:true }));
  render(<Interactions events={[...events, {...events[0], id:'other-event', deploymentId:'other', lessonTitle:'Other course'}]} />);
  const lesson = screen.getByRole('heading', {name:'Large course'}).closest('details')!;
  fireEvent.click(lesson.querySelector('summary')!);
  expect(within(lesson).getAllByRole('heading', {level:4})).toHaveLength(20);
  expect(within(lesson).getByText(/Page 1 of 5/)).toBeVisible();
  expect(within(lesson).getByRole('button', {name:'Previous'})).toBeDisabled();
  fireEvent.click(within(lesson).getByRole('button', {name:'Next'}));
  expect(within(lesson).getByText(/Page 2 of 5/)).toBeVisible();
  expect(within(lesson).getByRole('heading', {name:'Learner 020'})).toBeVisible();
  expect(within(lesson).queryByRole('heading', {name:'Learner 000'})).not.toBeInTheDocument();
  const other = screen.getByRole('heading', {name:'Other course'}).closest('details')!;
  expect(other).not.toHaveAttribute('open');

});


test('groups learner-specific example deployments by shared source project', () => {
  const title = 'Introduction to ratios | Ratios, proportions, units, and rates | Pre-Algebra | Khan Academy';
  render(<Interactions events={[
    {id:'one', event:'completed', interactionId:'q1', projectId:'ratios-source', deploymentId:'example-asha', lessonTitle:title, learnerId:'asha', learnerName:'Asha'},
    {id:'two', event:'completed', interactionId:'q1', projectId:'ratios-source', deploymentId:'example-ben', lessonTitle:title, learnerId:'ben', learnerName:'Ben'},
    {id:'three', event:'completed', interactionId:'q1', projectId:'different-source', deploymentId:'another-lesson', lessonTitle:title, learnerId:'other', learnerName:'Other'},
  ]} />);
  const lessons = screen.getAllByRole('heading', {name:title});
  expect(lessons).toHaveLength(2);
  const source = lessons[0].closest('details')!;
  expect(source).toHaveTextContent('2 learners');
  fireEvent.click(source.querySelector('summary')!);
  expect(within(source).getByRole('heading', {name:'Asha'})).toBeVisible();
  expect(within(source).getByRole('heading', {name:'Ben'})).toBeVisible();
  expect(within(source).queryByRole('heading', {name:'Other'})).not.toBeInTheDocument();
});


test('lessons tab provides aggregate interaction insights across learners', async () => {
  render(<PlatformAnalyticsScreen />);
  await screen.findByText(/50% completion rate/);
  fireEvent.click(screen.getByRole('button', {name:'Lessons'}));
  fireEvent.click(screen.getByText(/Interaction insights/));
  const summary = screen.getByRole('region', {name:'Lesson interaction performance'});
  expect(summary).toBeVisible();
  expect(summary).toHaveTextContent('Participating learners2');
  expect(summary).toHaveTextContent('First-try accuracy');
  expect(summary).toHaveTextContent('Latest-answer accuracy');
  expect(within(summary).getByRole('rowheader', {name:'Which ocean is largest?'})).toBeVisible();
});


test('platform individual learners tab uses the shared learner analytics view', async () => {
  render(<PlatformAnalyticsScreen/>);
  await screen.findByText(/50% completion rate/);
  fireEvent.click(screen.getByRole('button',{name:'Individual learners'}));
  const learners=screen.getByRole('region',{name:'Individual learner analytics'});
  expect(within(learners).getByRole('heading',{name:'Asha'})).toBeVisible();
  expect(within(learners).getByRole('combobox',{name:'Learner status'})).toBeVisible();
});
