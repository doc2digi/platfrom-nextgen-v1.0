import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AssessmentWorkspace } from '../components/editor/AssessmentWorkspace';

const props = () => ({ enabled: false, onEnabled: vi.fn(), onChange: vi.fn(), generating: false, progress: '', error: null, onGenerate: vi.fn(), onPreview: vi.fn() });

test('per-question learner view uses interactive controls without saving preview answers', () => {
  const handlers = props();
  render(<AssessmentWorkspace {...handlers} config={{ enabled: true, questionIds: [], questions: [{ id: 'q', type: 'multi-select', question: 'Choose supported observations', options: [{ id: 'a', text: 'Observation A', isCorrect: true }, { id: 'b', text: 'Observation B', isCorrect: true }, { id: 'c', text: 'Observation C', isCorrect: false }] }], passingScorePercent: 70, timeLimitMinutes: 15, maxAttempts: 2, cooldownMinutes: 0, randomizeQuestions: true, randomizeOptions: true }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Learner view question 1' }));
  expect(screen.getByRole('region', { name: 'Learner view question 1' })).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Observation A' }));
  expect(screen.getByRole('checkbox', { name: 'Observation A' })).toBeChecked();
  expect(handlers.onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Close learner view' }));
  expect(screen.queryByRole('region', { name: 'Learner view question 1' })).not.toBeInTheDocument();
});

test('regeneration keeps original until replacement is explicitly applied', async () => {
  const handlers = props();
  const original = { id: 'q', type: 'true-false' as const, question: 'Original question', isTrue: true, objectiveId: 'o', objectiveText: 'Explain the concept', points: 2 };
  const candidate = { ...original, question: 'New question', isTrue: false };
  const onRegenerate = vi.fn().mockResolvedValue({ original, candidate });
  render(<AssessmentWorkspace {...handlers} onRegenerate={onRegenerate} config={{ enabled: true, questionIds: [], questions: [original], passingScorePercent: 70, timeLimitMinutes: 15, maxAttempts: 2, cooldownMinutes: 0, randomizeQuestions: true, randomizeOptions: true }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Regenerate question 1' }));
  expect(await screen.findByRole('region', { name: 'Review regenerated question' })).toBeVisible();
  expect(handlers.onChange).not.toHaveBeenCalled();
  expect(screen.getByText('Original question')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Apply replacement' }));
  expect(handlers.onChange).toHaveBeenCalledWith({ questions: [candidate] });
});

test('adding a question creates a draft and saves only a valid grounded answer key', () => {
  const handlers = props(); render(<AssessmentWorkspace {...handlers} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
  expect(handlers.onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Save question' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a question and a learning objective.');
  fireEvent.change(screen.getByLabelText('Question'), { target: { value: 'Which action applies the lesson procedure?' } });
  fireEvent.change(screen.getByLabelText('Learning objective'), { target: { value: 'objective-procedure' } });
  fireEvent.change(screen.getByLabelText('Bloom level'), { target: { value: 'apply' } });
  ['Use the procedure', 'Skip the first step', 'Ignore the result', 'Use an unrelated tool'].forEach((text, i) => fireEvent.change(screen.getByLabelText(`Option ${i + 1}`, { exact: true }), { target: { value: text } }));
  fireEvent.change(screen.getByLabelText('Answer explanation'), { target: { value: 'The procedure follows the lesson steps.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save question' }));
  expect(handlers.onChange).toHaveBeenCalledWith({ questions: [expect.objectContaining({ bloomLevel: 'apply', objectiveText: 'objective-procedure', difficulty: 'intermediate', points: 1, options: expect.arrayContaining([expect.objectContaining({ text: 'Use the procedure', isCorrect: true })]) })] });
  expect(screen.queryByLabelText('Question composer')).not.toBeInTheDocument();
});

test('short-answer editing preserves existing identity and accepted answers', () => {
  const handlers = props(); const question = { id: 'cert-existing', type: 'fill-blank' as const, question: 'Name the concept', correctAnswers: ['concept', 'the concept'], bloomLevel: 'remember' as const, objectiveId: 'objective-concept', objectiveText: 'Name the concept', difficulty: 'beginner' as const, points: 2, explanation: 'This is the concept taught.' };
  render(<AssessmentWorkspace {...handlers} config={{ enabled: true, questionIds: [], questions: [question], passingScorePercent: 70, timeLimitMinutes: 15, maxAttempts: 2, cooldownMinutes: 0, randomizeQuestions: true, randomizeOptions: true }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit question 1' }));
  fireEvent.change(screen.getByLabelText('Question'), { target: { value: 'What is this concept called?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save question' }));
  expect(handlers.onChange).toHaveBeenCalledWith({ questions: [{ ...question, question: 'What is this concept called?' }] });
});

test('generation delegates to the existing service and blueprint excludes unused levels', () => {
  const handlers = props(); render(<AssessmentWorkspace {...handlers} />);
  fireEvent.change(screen.getByLabelText('Apply question count'), { target: { value: '3' } });
  expect(handlers.onChange).toHaveBeenCalledWith({ blueprint: { apply: 3 } });
  fireEvent.click(screen.getByRole('button', { name: /Generate with AI/ }));
  expect(handlers.onGenerate).toHaveBeenCalledOnce();
  expect(handlers.onChange).toHaveBeenCalledOnce();
});
