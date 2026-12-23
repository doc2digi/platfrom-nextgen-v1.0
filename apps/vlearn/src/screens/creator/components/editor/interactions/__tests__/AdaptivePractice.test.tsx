import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { InteractionRenderer } from '../InteractionRenderer';
import type { MultipleChoiceInteraction } from '../../../../../../../../../packages/domain/src/project/types';
vi.mock('../../../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
const fixture: MultipleChoiceInteraction = { id: 'base', type: 'multiple-choice', timestamp: 3, pauseVideo: true, x: 0, y: 0, title: 'Practice', question: 'Starting question', options: [{ id: 'yes', text: 'Correct choice', isCorrect: true }, { id: 'no', text: 'Wrong choice', isCorrect: false }], conceptTags: ['fractions'], difficulty: 'intermediate', adaptivePractice: { enabled: true, hint: 'Use equal denominators.', questions: [{ id: 'easy', concept: 'fractions', difficulty: 'beginner', question: 'Easier question', options: [{ id: 'a', text: 'Easy right', isCorrect: true }, { id: 'b', text: 'Easy wrong', isCorrect: false }] }] } };
const complete = vi.fn();
beforeEach(() => complete.mockReset());
test('incorrect first answer branches to easier practice and carries both answers in one completion', () => {
  render(<InteractionRenderer interaction={fixture} mode="learner" onComplete={complete} />);
  fireEvent.click(screen.getByLabelText(/Wrong choice/)); fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(complete).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Try beginner practice' }));
  fireEvent.click(screen.getByLabelText(/Easy right/)); fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(complete).toHaveBeenCalledWith(false, expect.objectContaining({ adaptivePractice: { attempts: [{ questionId: 'base', answer: { selectedOptionIds: ['no'] }, hintUsed: false }, { questionId: 'easy', answer: { selectedOptionIds: ['a'] }, hintUsed: false }] } }));
});
test('hints influence branching and follow-ups can be skipped', () => {
  render(<InteractionRenderer interaction={fixture} mode="learner" onComplete={complete} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show hint' })); fireEvent.click(screen.getByLabelText(/Correct choice/)); fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })); fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByRole('button', { name: 'Try beginner practice' })).toBeVisible(); fireEvent.click(screen.getByRole('button', { name: 'Continue lesson' }));
  expect(complete.mock.calls[0][1].adaptivePractice.attempts[0].hintUsed).toBe(true);
});
test('retrying after an incorrect answer preserves the original first answer', () => {
  render(<InteractionRenderer interaction={fixture} mode="learner" onComplete={complete} />);
  fireEvent.click(screen.getByLabelText(/Wrong choice/)); fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })); fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  fireEvent.click(screen.getByLabelText(/Correct choice/)); fireEvent.click(screen.getByRole('button', { name: 'Submit answer' })); fireEvent.click(screen.getByRole('button', { name: 'Continue' })); fireEvent.click(screen.getByRole('button', { name: 'Continue lesson' }));
  expect(complete.mock.calls[0][1].adaptivePractice.attempts[0].answer.selectedOptionIds).toEqual(['no']);
});
