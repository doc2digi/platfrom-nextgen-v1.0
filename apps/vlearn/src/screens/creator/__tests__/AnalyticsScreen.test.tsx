import {fireEvent, render, screen, within} from '@testing-library/react';
import {expect, test, vi} from 'vitest';
import {AnalyticsScreen} from '../AnalyticsScreen';

const fixtures = vi.hoisted(() => ({
  projects: [{id: 'lesson', title: 'Ocean lesson'}],
  events: vi.fn(),
  role: 'individual_creator',
}));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/ProjectProvider', () => ({
  useProjectsOptional: () => ({projectSummaries: fixtures.projects}),
}));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({useRouter: () => ({navigate: vi.fn()})}));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({useAuth: () => ({accountAccess: {role: fixtures.role}})}));
vi.mock('../../admin/AssessmentRecordsPanel', () => ({AssessmentRecordsPanel: () => null}));
vi.mock('../../../../../../packages/infrastructure/src/client/rbacService', () => ({
  fetchCreatorLearnerSessions: async () => ({sessions: [{
    sessionId: 'asha-session', deploymentId: 'first-version', projectId: 'lesson',
    title: 'Ocean lesson', learnerName: 'Asha', status: 'Completed', timeSpentSeconds: 60,
  }]}),
  fetchCreatorInteractionEvents: fixtures.events,
}));

test('selecting a lesson shows completion and keeps incorrect attempts after a correct retry', async () => {
  const answer = {
    projectId: 'lesson', deploymentId: 'first-version', interactionId: 'ocean',
    event: 'completed', recordedAt: Date.now(), mediaTime: 30, learnerName: 'Asha',
  };
  fixtures.events.mockResolvedValue({events: [
    {...answer, id: 'retry', attemptNumber: 2, correct: true, answerSeconds: 6,
      revision: {question: 'Which ocean is largest?', correctAnswer: 'Pacific', learnerAnswer: 'Pacific'}},
    {...answer, id: 'initial', attemptNumber: 1, correct: false, answerSeconds: 10,
      revision: {question: 'Which ocean is largest?', correctAnswer: 'Pacific', learnerAnswer: 'Atlantic'}},
  ]});
  render(<AnalyticsScreen />);
  const lesson = await screen.findByLabelText('Published lesson');
  expect(fixtures.events).not.toHaveBeenCalled();
  fireEvent.change(lesson, {target: {value: 'lesson'}});
  expect(screen.getByRole('region', {name: 'Lesson progress'})).toHaveTextContent('1 complete');
  const review = screen.getByRole('region', {name:'Checkpoint review'});
  const question = await within(review).findByText('Which ocean is largest?');
  expect(screen.getByText(/2 submissions.*1 incorrect.*1 first-try misses/)).toBeVisible();
  fireEvent.click(question);
  expect(within(review).getByText('Atlantic')).toBeVisible();
  expect(screen.getByRole('region', {name:'Lesson interaction performance'})).toHaveTextContent('First-try accuracy');
  fireEvent.click(screen.getByRole('button', {name:'Interactions'}));
  expect(screen.getByRole('heading', {name:'Checkpoint submissions'})).toBeVisible();
  expect(fixtures.events).toHaveBeenCalledWith('lesson', undefined, true);
  fireEvent.click(screen.getByRole('button', {name:'Lessons'}));
  expect(screen.getByText(/Attempt 2.*Correct/)).toBeVisible();
});

test('organization support can check completion without loading private answers', async () => {
  fixtures.role = 'organization_support';
  fixtures.events.mockClear();
  try {
    render(<AnalyticsScreen />);
    const lesson = await screen.findByLabelText('Published lesson');
    fireEvent.change(lesson, {target: {value: 'lesson'}});
    expect(screen.getByRole('region', {name: 'Lesson progress'})).toHaveTextContent('1 complete');
    expect(screen.queryByRole('button', {name: 'Review answers'})).not.toBeInTheDocument();
    expect(fixtures.events).not.toHaveBeenCalled();
  } finally {
    fixtures.role = 'individual_creator';
  }
});


test('creators can open individual learners across their scoped lessons without choosing a lesson', async () => {
  fixtures.events.mockResolvedValue({events:[]});
  render(<AnalyticsScreen/>);
  await screen.findByLabelText('Published lesson');
  fireEvent.click(screen.getByRole('button',{name:'Individual learners'}));
  const learners=await screen.findByRole('region',{name:'Individual learner analytics'});
  expect(within(learners).getByRole('heading',{name:'Asha'})).toBeVisible();
  expect(fixtures.events).toHaveBeenCalledWith(undefined,undefined,true);
});
