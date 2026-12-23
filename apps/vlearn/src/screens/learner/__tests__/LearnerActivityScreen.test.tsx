import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mock = vi.hoisted(() => ({ library: vi.fn(), events: vi.fn(), navigate: vi.fn(), generate: vi.fn(), saved: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ getLearnerLibrary: mock.library, getLearnerInteractionEvents: mock.events, generateLearnerSummary: mock.generate, getSavedLearnerSummary: mock.saved }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'learner' }, accountAccess: { role: 'individual_learner' } }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mock.navigate }) }));
import { LearnerActivityScreen } from '../LearnerActivityScreen';
beforeEach(() => {
  vi.clearAllMocks();
  mock.saved.mockResolvedValue({summary: null});
  mock.library.mockResolvedValue({ enrolled: [], discoverable: [{ deploymentId: 'one', title: 'Oceans', versionLabel: '1' }, { deploymentId: 'two', title: 'Safety', versionLabel: '2' }] });
  mock.events.mockResolvedValue([{ id: 'event', event: 'completed', interactionId: 'q1', interactionType: 'multiple-choice', recordedAt: 1000, mediaTime: 30, correct: true }]);
});
afterEach(cleanup);
test('the AI summary costs one credit and is requested only by clicking Generate', async () => {
  mock.events.mockResolvedValue([{ id: 'answer', interactionId: 'q1', event: 'completed', correct: false, revision: { question: 'Which ocean is largest?' } }]);
  mock.generate.mockResolvedValue({ summary: '## Next practice steps\n\n- Review how the oceans compare by **surface area**.' });
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: /Oceans.*Version 1/ });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  expect(await screen.findByRole('button', { name: 'Summary' })).toHaveAttribute('aria-pressed', 'true');
  expect(mock.generate).not.toHaveBeenCalled();
  const generate = screen.getByRole('button', { name: /Generate AI summary.*1 AI credit/ });
  await waitFor(() => expect(generate).toBeEnabled());
  fireEvent.click(generate);
  expect(await screen.findByRole('heading', {name: 'Next practice steps'})).toBeVisible();
  expect(within(screen.getByRole('region', {name: 'AI learning summary'})).getByRole('listitem')).toHaveTextContent('Review how the oceans compare by surface area.');
  expect(screen.getByText('surface area', {selector: 'strong'})).toBeVisible();
  expect(mock.generate).toHaveBeenCalledExactlyOnceWith('one');
});
test('shows the saved summary for free and replaces it only after successful regeneration', async () => {
  mock.events.mockResolvedValue([{ id: 'answer', interactionId: 'q1', event: 'completed', correct: false, revision: { question: 'Which ocean is largest?' } }]);
  mock.saved.mockResolvedValue({summary: '## Previous practice plan'});
  mock.generate.mockRejectedValueOnce(new Error('AI temporarily unavailable')).mockResolvedValueOnce({summary: '## Updated practice plan'});
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: /Oceans.*Version 1/ });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  expect(await screen.findByRole('heading', {name: 'Previous practice plan'})).toBeVisible();
  expect(mock.generate).not.toHaveBeenCalled();
  const regenerate = screen.getByRole('button', {name: /Regenerate AI summary.*1 AI credit/});
  fireEvent.click(regenerate);
  expect(await screen.findByRole('alert')).toHaveTextContent('AI temporarily unavailable');
  expect(screen.getByRole('heading', {name: 'Previous practice plan'})).toBeVisible();
  fireEvent.click(regenerate);
  expect(await screen.findByRole('heading', {name: 'Updated practice plan'})).toBeVisible();
  expect(screen.queryByRole('heading', {name: 'Previous practice plan'})).not.toBeInTheDocument();
});

test('loads activity on lesson selection without an initial event request', async () => {
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: 'Oceans · Version 1' });
  expect(mock.events).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  await screen.findByRole('button', { name: 'Event log' });
  fireEvent.click(screen.getByRole('button', { name: 'Event log' }));
  expect(await screen.findByRole('cell', { name: 'Correct' })).toBeVisible();
  expect(mock.events).toHaveBeenCalledWith('one');
});

test('selected lessons show progress and checkpoint history counts without exposing raw checkpoint IDs', async () => {
  mock.library.mockResolvedValue({ enrolled: [{ deploymentId: 'one', title: 'Oceans', versionLabel: '1', durationSeconds: 120, watchPercent: 50, timeSpentSeconds: 60, sessionId: 'session', publisherName: 'Science Teacher' }], discoverable: [] });
  mock.events.mockResolvedValue([
    { id: 'a', event: 'completed', interactionId: 'internal-q1', correct: false, recordedAt: 1000 },
    { id: 'b', event: 'completed', interactionId: 'internal-q1', correct: false, recordedAt: 2000 },
  ]);
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: 'Oceans · Version 1' });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  expect(screen.getByText('50%')).toBeVisible();
  expect(screen.getByText('Published by Science Teacher')).toBeVisible();
  await screen.findByRole('region', { name: 'Checkpoint history' });
  expect(screen.getByText('Checkpoints completed').previousElementSibling).toHaveTextContent('1');
  expect(screen.getByText('Incorrect responses').previousElementSibling).toHaveTextContent('2');
  expect(screen.queryByText('internal-q1')).not.toBeInTheDocument();
});
test('changing lessons clears old rows and ignores an older response', async () => {
  let resolve!: (events: any[]) => void;
  mock.events.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: 'Oceans · Version 1' });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'two' } });
  resolve([{ id: 'old', interactionId: 'Old lesson event', event: 'completed', recordedAt: 1 }]);
  await waitFor(() => expect(screen.queryByText('Old lesson event')).not.toBeInTheDocument());
  await screen.findByRole('button', { name: 'Event log' });
  fireEvent.click(screen.getByRole('button', { name: 'Event log' }));
  expect(await screen.findByRole('cell', { name: 'Correct' })).toBeVisible();
  expect(mock.events).toHaveBeenLastCalledWith('two');
});
test('event errors retry only the selected lesson and empty results are explicit', async () => {
  mock.events.mockRejectedValueOnce(new Error('Activity unavailable')).mockResolvedValueOnce([]);
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: 'Oceans · Version 1' });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Activity unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No recorded interaction events for this lesson yet.')).toBeVisible();
  expect(mock.library).toHaveBeenCalledTimes(1);
});

test('revision questions and correct answers are visible without reopening the video', async () => {
  mock.events.mockResolvedValue([{ id: 'answer', interactionId: 'q1', interactionType: 'multiple-choice', event: 'completed', recordedAt: 1000, mediaTime: 30, revision: { title: 'Ocean check', question: 'Which ocean is largest?', completed: true, learnerAnswer: 'Atlantic', correctAnswer: 'Pacific', explanation: 'The Pacific covers the largest area.' } }]);
  const original = (await mock.events())![0];
  mock.events.mockClear();
  mock.events.mockResolvedValue([
    {...original, id: 'third', recordedAt: 3000, attemptNumber: 3, correct: true, answerSeconds: 4, revision: {...original.revision, learnerAnswer: 'Pacific'}},
    {...original, id: 'second', recordedAt: 2000, attemptNumber: 2, correct: false, answerSeconds: 8, revision: {...original.revision, learnerAnswer: 'Indian'}},
    {...original, attemptNumber: 1, correct: false, answerSeconds: 6},
  ]);
  render(<LearnerActivityScreen />);
  await screen.findByRole('option', { name: 'Oceans · Version 1' });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'one' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Revision' }));
  expect(await screen.findByRole('heading', { name: 'Which ocean is largest?' })).toBeVisible();
  expect(screen.getByText('3 recorded attempts ? 2 incorrect')).toBeVisible();
  fireEvent.click(screen.getByText('3 recorded attempts ? 2 incorrect'));
  expect(screen.getByText('Answer: Atlantic')).toBeVisible();
  expect(screen.getByText('Answer: Indian')).toBeVisible();
  expect(screen.getByText(/Attempt 3.*Correct/)).toBeVisible();
  expect(screen.getByText('The Pacific covers the largest area.')).toBeVisible();
  expect(mock.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Revision' })).toHaveAttribute('aria-pressed', 'true');
});
