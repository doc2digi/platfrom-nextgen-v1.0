vi.mock('../aiProtection', () => ({ protectAI: (ai: unknown) => ai }));
import { expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock('../aiRuntime', () => ({ getGeminiApiKey: () => 'test' }));
vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent: state.generate }; } }));
import { gradeAssessmentResponse, gradeAssessmentResponses } from '../assessmentScoring';
import type { CertificationQuestion } from '../../../../domain/src/project/types';

test('multi-select rejects missing, additional and duplicate answers', async () => {
  const question: CertificationQuestion = { id: 'q', type: 'multi-select', question: 'Select two', options: [{ id: 'a', text: 'A', isCorrect: true }, { id: 'b', text: 'B', isCorrect: true }, { id: 'c', text: 'C', isCorrect: false }] };
  expect((await gradeAssessmentResponse(question, ['b', 'a'])).fraction).toBe(1);
  for (const response of [['a'], ['a', 'b', 'c'], ['a', 'a']]) expect((await gradeAssessmentResponse(question, response)).fraction).toBe(0);
});

test('ordering and matching use stable private answer IDs', async () => {
  const order: CertificationQuestion = { id: 'o', type: 'ordering', question: 'Order steps', items: [{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }], correctOrder: ['a', 'b'] };
  expect((await gradeAssessmentResponse(order, ['a', 'b'])).fraction).toBe(1);
  expect((await gradeAssessmentResponse(order, ['b', 'a'])).fraction).toBe(0);
  const match: CertificationQuestion = { id: 'm', type: 'matching', question: 'Match', pairs: [{ id: 'l1', rightId: 'r8', left: 'Concept', right: 'Example' }, { id: 'l2', rightId: 'r9', left: 'Other', right: 'Other example' }] };
  expect((await gradeAssessmentResponse(match, { l1: 'r8' })).fraction).toBe(.5);
});

test('written responses earn rubric partial credit and malformed scores fail safely', async () => {
  const question: CertificationQuestion = { id: 'q', type: 'short-answer', question: 'Explain', modelAnswer: 'Expected reasoning', rubric: [{ id: 'c', description: 'Explain the cause', points: 2 }] };
  state.generate.mockResolvedValueOnce({ text: JSON.stringify({ criteria: [{ id: 'c', earned: 1 }], feedback: 'Explain the cause more clearly.' }) });
  expect((await gradeAssessmentResponse(question, 'My reasoning')).fraction).toBe(.5);
  state.generate.mockResolvedValueOnce({ text: JSON.stringify({ criteria: [{ id: 'c', earned: 10 }] }) });
  await expect(gradeAssessmentResponse(question, 'My reasoning')).rejects.toThrow('SCORING_FAILED');
});

test('multiple written questions share one scoring call', async () => {
  state.generate.mockClear();
  const questions: CertificationQuestion[] = ['a', 'b'].map(id => ({ id, type: 'case-analysis', question: 'Recommend a change', modelAnswer: 'Use feedback', rubric: [{ id: 'reasoning', description: 'Explain the recommendation', points: 2 }] }));
  state.generate.mockResolvedValueOnce({ text: JSON.stringify(questions.map(question => ({ id: question.id, criteria: [{ id: 'reasoning', earned: 1 }], feedback: 'Partial reasoning' }))) });
  const results = await gradeAssessmentResponses(questions, { a: 'First response', b: 'Second response' });
  expect(state.generate).toHaveBeenCalledTimes(1);
  expect(results.a.fraction).toBe(.5);
  expect(results.b.fraction).toBe(.5);
});
