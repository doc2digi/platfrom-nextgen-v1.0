import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ role: 'individual_creator', fetch: vi.fn(), detail: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ accountAccess: { role: mocks.role } }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/assessmentAdminService', () => ({ fetchAssessmentSummaryPage: mocks.fetch, fetchAssessmentAttemptDetail: mocks.detail }));
import { WorkspaceAssessmentsScreen } from '../WorkspaceAssessmentsScreen';

beforeEach(() => {
  vi.clearAllMocks();
  const attempt = { attemptId: 'attempt', learnerName: 'Learner One', learnerEmail: 'learner@example.com', lessonTitle: 'Lesson One', startedAt: 1000, submittedAt: 2000, durationSeconds: 1, score: 100, passed: true, expired: false, passingScorePercent: 70, questionResults: [{ questionId: 'q', question: 'Pick a color', response: 'blue', expectedAnswer: ['blue'], correct: true }], certificate: { certificateId: 'cert_attempt', issuedAt: 2000, verificationCode: 'verification' } };
  const { questionResults, ...summary } = attempt;
  mocks.fetch.mockResolvedValue({ attempts: [summary], nextCursor: null });
  mocks.detail.mockResolvedValue(attempt);
});

test.each(['individual_creator', 'organization_creator', 'organization_admin'])('%s can review learner assessment details', async role => {
  mocks.role = role;
  render(<WorkspaceAssessmentsScreen />);
  expect(screen.getByRole('heading', { name: 'Assessment reporting' })).toBeVisible();
  expect(screen.getByText(role === 'organization_admin' ? 'Learner attempts for lessons in your organization.' : 'Learner attempts for your published lessons in this workspace.')).toBeVisible();
  fireEvent.click(await screen.findByRole('button', { name: /Learner One/ }));
  expect(await screen.findByText('Learner: blue')).toBeVisible();
  expect(mocks.detail).toHaveBeenCalledWith('attempt', `${role}:`);
  expect(screen.getByText('Expected: blue')).toBeVisible();
  expect(screen.getByText('70%').parentElement).toHaveTextContent('Passing score: 70%');
  expect(screen.getByRole('link', { name: 'View' })).toHaveAttribute('href', '/certificates/cert_attempt');
});

test('answers are requested only after expansion, and failed details can retry', async () => {
  mocks.detail.mockRejectedValueOnce(new Error('Temporary error'));
  render(<WorkspaceAssessmentsScreen />);
  const button = await screen.findByRole('button', { name: /Learner One/ });
  expect(mocks.detail).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Temporary error');
  fireEvent.click(screen.getByRole('button', { name: 'Retry answers' }));
  expect(await screen.findByText('Learner: blue')).toBeVisible();
});

test('load more appends records and refresh starts again from the first page', async () => {
  const first = await mocks.fetch();
  mocks.fetch.mockReset().mockResolvedValueOnce({ ...first, nextCursor: 'next' }).mockResolvedValueOnce({ attempts: [{ ...first.attempts[0], attemptId: 'second', learnerName: 'Learner Two' }], nextCursor: null }).mockResolvedValue(first);
  render(<WorkspaceAssessmentsScreen />);
  fireEvent.click(await screen.findByRole('button', { name: 'Load more assessments' }));
  expect(await screen.findByRole('button', { name: /Learner Two/ })).toBeVisible();
  expect(mocks.fetch).toHaveBeenLastCalledWith('next', `${mocks.role}:`);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByRole('button', { name: /Learner One/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Learner Two/ })).not.toBeInTheDocument();
});
