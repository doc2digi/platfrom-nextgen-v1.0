import { expect, test } from 'vitest';
import { normalizeGeneratedInteractions } from '../aiInteractionHelpers';
import { generatedPracticeSettings } from '../aiAdaptivePractice';

const fixture = () => ({ type: 'true-false', timestamp: 10, question: 'One half equals two quarters.', isTrue: true, difficulty: 'intermediate', conceptTags: ['Equivalent Fractions'], adaptivePractice: { hint: 'Compare the same whole.', questions: ['beginner', 'beginner', 'intermediate', 'intermediate', 'advanced', 'advanced'].map((difficulty, i) => ({ concept: 'equivalent fractions', difficulty, question: `Distinct fraction problem ${i}`, hint: 'Use equal parts.', explanation: 'The proportions are equal.', options: [{ text: 'One half', isCorrect: true }, { text: 'One third', isCorrect: false }, { text: 'One quarter', isCorrect: false }] })) } });

test('auto generation preserves validated practice banks through normalization and disables scoring', () => {
  const [result] = normalizeGeneratedInteractions([fixture()], { durationSeconds: 100, pauseVideo: true, adaptivePractice: true });
  expect(result.conceptTags).toEqual(['equivalent fractions']);
  expect(result.difficulty).toBe('intermediate');
  expect(result.adaptivePractice?.questions).toHaveLength(6);
  expect(result.contributesToScore).toBe(false);
  expect(result.points).toBe(0);
});

test('opt-out retains ordinary scored questions and unsupported interactions stay unchanged', () => {
  const [result] = normalizeGeneratedInteractions([fixture()], { durationSeconds: 100, pauseVideo: true });
  expect(result.adaptivePractice).toBeUndefined();
  expect(result.contributesToScore).toBe(true);
  expect(generatedPracticeSettings({ type: 'concept-check' }, true)).toEqual({});
});

test('rejects missing levels, ambiguous answers, mismatched concepts and missing banks', () => {
  expect(() => generatedPracticeSettings({ type: 'true-false' }, true)).toThrow();
  for (const change of [
    (item: ReturnType<typeof fixture>) => { item.adaptivePractice.questions[0].difficulty = 'advanced'; },
    (item: ReturnType<typeof fixture>) => { item.adaptivePractice.questions[0].options[1].isCorrect = true; },
    (item: ReturnType<typeof fixture>) => { item.adaptivePractice.questions[0].concept = 'unrelated'; },
  ]) {
    const item = fixture(); change(item);
    expect(() => generatedPracticeSettings(item, true)).toThrow();
  }
});
