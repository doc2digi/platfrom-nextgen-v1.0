vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ userProfile: { fullName: 'Test Learner', fullNameConfirmed: true } }) }));
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, afterEach, test, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: { currentUser: { getIdToken: async () => 'token' } } }));
vi.mock('../CertificateDocument', () => ({ EarnedCertificate: () => <div>Saved certificate</div> }));
import { CertificationAssessment } from '../CertificationAssessment';
const ok = (data: unknown) => ({ ok: true, json: async () => data });
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => vi.unstubAllGlobals());
test('reopening shows saved grade and cannot start an exhausted assessment', async () => {
  mocks.fetch.mockResolvedValue(ok({ result: { score: 80, passed: true, certificateId: 'cert' }, canRetake: false, availableAt: 0 }));
  render(<CertificationAssessment deploymentId="lesson" />);
  expect(await screen.findByText(/Overall score: 80%/)).toBeVisible();
  expect(screen.getByText('Saved certificate')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Start assessment|Retake assessment/ })).not.toBeInTheDocument();
  expect(mocks.fetch).toHaveBeenCalledWith('/api/certification/lesson/status', expect.objectContaining({ method: 'GET' }));
});
test('only an allowed explicit retake starts another attempt', async () => {
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/status') ? ok({ result: { score: 40, passed: false }, canRetake: true, availableAt: 0 }) : ok({ attemptId: 'second', expiresAt: Date.now() + 60000, questions: [] }));
  render(<CertificationAssessment deploymentId="lesson" />);
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Retake assessment' }));
  expect(await screen.findByText('Answer every question')).toBeVisible();
  expect(mocks.fetch.mock.calls.filter(call => call[0].endsWith('/start'))).toHaveLength(1);
});
test('failed record loading offers retry and does not offer a new attempt', async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Unable to load record' }) }).mockResolvedValue(ok({ result: null, canRetake: true, availableAt: 0, eligibility: { eligible: true, requirements: { watchTime: { complete: true, watchedSeconds: 60, requiredSeconds: 60 }, checkpoints: { complete: true, completed: 2, required: 2 } } } }));
  render(<CertificationAssessment deploymentId="lesson" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load record');
  expect(screen.queryByRole('button', { name: 'Start assessment' })).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start assessment' })).toBeVisible());
});

test('disabled certification explains that a learner profile is needed', async () => {
  mocks.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'CERTIFICATION_NOT_ENABLED' }) });
  render(<CertificationAssessment deploymentId="preview-lesson" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Only learners can view this assessment. Please log in with a learner profile.');
  expect(screen.queryByText('CERTIFICATION_NOT_ENABLED')).not.toBeInTheDocument();
});

test('returning resumes existing attempt without starting another timer', async () => {
  mocks.fetch.mockResolvedValue(ok({ attempt: { attemptId: 'existing', expiresAt: Date.now() + 45000, questions: [{ id: 'q', question: 'Existing question', type: 'fill-blank' }] }, result: null, canRetake: false, availableAt: 0 }));
  render(<CertificationAssessment deploymentId="lesson" lessonLease="active-lease" />);
  expect(await screen.findByRole('heading', { name: 'Existing question' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Start assessment' })).not.toBeInTheDocument();
  expect(mocks.fetch.mock.calls.some(call => call[0].endsWith('/start'))).toBe(false);
});

test('a transferred lock blocks submission and notifies the player gate', async () => {
  const onLost = vi.fn();
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/status') ? ok({ attempt: { attemptId: 'existing', expiresAt: Date.now() + 60000, questions: [{ id: 'q', question: 'Choose', type: 'true-false' }] }, result: null, canRetake: false }) : { ok: false, json: async () => ({ error: 'LESSON_OPEN_ELSEWHERE' }) });
  render(<CertificationAssessment deploymentId="lesson" lessonLease="old-lease" onLeaseLost={onLost} />);
  const user = userEvent.setup();
  await user.click((await screen.findAllByRole('button', { name: 'Review answers' }))[0]);
  await user.click(screen.getByRole('button', { name: 'Submit assessment' }));
  expect(onLost).toHaveBeenCalled();
  expect(mocks.fetch).toHaveBeenCalledWith('/api/certification/attempts/existing/submit', expect.objectContaining({ headers: expect.objectContaining({ 'X-Lesson-Lease': 'old-lease' }) }));
});

test('refresh restores saved answers into the resumed question', async () => {
  mocks.fetch.mockResolvedValue(ok({ attempt: { attemptId: 'existing', expiresAt: Date.now() + 45000, draftResponses: { q: 'Saved response' }, draftRevision: 4, questions: [{ id: 'q', question: 'Existing question', type: 'fill-blank' }] } }));
  render(<CertificationAssessment deploymentId="lesson" lessonLease="active-lease" />);
  await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue('Saved response'));
  expect(mocks.fetch.mock.calls.some(call => call[0].endsWith('/start'))).toBe(false);
});

test('an expired resumed attempt submits automatically instead of resetting the timer', async () => {
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/status') ? ok({ attempt: { attemptId: 'expired', expiresAt: Date.now() - 1000, questions: [{ id: 'q', question: 'Existing question', type: 'fill-blank' }] } }) : ok({ score: 0, passed: false }));
  render(<CertificationAssessment deploymentId="lesson" lessonLease="active-lease" />);
  await waitFor(() => expect(mocks.fetch).toHaveBeenCalledWith('/api/certification/attempts/expired/submit', expect.objectContaining({ method: 'POST' })));
  expect(mocks.fetch.mock.calls.some(call => call[0].endsWith('/start'))).toBe(false);
});


test('missing server eligibility fails closed', async () => {
  mocks.fetch.mockResolvedValue(ok({ result: null }));
  render(<CertificationAssessment deploymentId="lesson" />);
  expect(await screen.findByText('Locked assessment')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Start assessment' })).toBeDisabled();
});

test('shows watch, checkpoint and pass-mark requirements then unlocks after saved progress', async () => {
  const requirements = { watchTime: { complete: false, watchedSeconds: 30, requiredSeconds: 60 }, checkpoints: { complete: false, completed: 1, required: 2 }, score: { complete: false, required: true, percent: 50, requiredPercent: 70 } };
  mocks.fetch.mockResolvedValue(ok({ eligibility: { eligible: false, requirements } }));
  const view = render(<CertificationAssessment deploymentId="lesson" />);
  expect(await screen.findByText(/Checkpoint pass mark: 50% \/ 70%/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Start assessment' })).toBeDisabled();
  mocks.fetch.mockResolvedValue(ok({ eligibility: { eligible: true, requirements } }));
  view.rerender(<CertificationAssessment deploymentId="lesson" progressRevision={1} />);
  expect(await screen.findByText('Unlocked assessment')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Start assessment' })).toBeEnabled();
});
