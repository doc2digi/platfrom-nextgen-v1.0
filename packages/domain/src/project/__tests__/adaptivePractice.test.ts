import { expect, test } from 'vitest';
import { conceptTags, nextPracticeQuestion, verifiedPracticeOutcomes, validatePracticeSettings, type PracticeQuestion } from '../adaptivePractice';
import { summarizeMastery } from '../mastery';
import type { MultipleChoiceInteraction } from '../types';
import { buildPublishedVideoManifest } from '../../publishing/buildPublishedVideoManifest';
import { createTestProject } from '../../../../legacy-shared/src/test/fixtures/projectFixtures';
const question = (id: string, difficulty: PracticeQuestion['difficulty'], concept = 'fractions'): PracticeQuestion => ({ id, concept, difficulty, question: id, options: [{ id: 'right', text: 'Right', isCorrect: true }, { id: 'wrong', text: 'Wrong', isCorrect: false }], hint: 'Think about the denominator.' });
const interaction: MultipleChoiceInteraction = { id: 'root', type: 'multiple-choice', timestamp: 0, pauseVideo: true, x: 0, y: 0, title: 'Fractions', question: 'Base', options: question('base', 'intermediate').options, conceptTags: ['Fractions'], difficulty: 'intermediate', contributesToScore: true, points: 10, adaptivePractice: { enabled: true, hint: 'A hint', questions: [question('easy', 'beginner'), question('medium', 'intermediate'), question('hard', 'advanced'), question('other', 'beginner', 'geometry')] } };
const attempt = (questionId = 'base', correct = true, hintUsed = false) => ({ questionId, hintUsed, answer: { selectedOptionIds: [correct ? 'right' : 'wrong'] } });
test('concept tags normalize, deduplicate and remain bounded', () => expect(conceptTags([' Fractions ', 'fractions', '', ...Array.from({ length: 10 }, (_, i) => `tag-${i}`)])).toEqual(['fractions', 'tag-0', 'tag-1', 'tag-2', 'tag-3']));
test('incorrect answer or an early hint selects an easier matching concept', () => {
  for (const answer of [attempt('base', false), attempt('base', true, true)]) expect(nextPracticeQuestion(interaction, verifiedPracticeOutcomes(interaction, [answer]))?.question.id).toBe('easy');
});
test('two independent correct answers move to a harder question', () => {
  const outcomes = verifiedPracticeOutcomes(interaction, [attempt(), attempt('medium')]);
  expect(outcomes).toHaveLength(2); expect(nextPracticeQuestion(interaction, outcomes)?.question.id).toBe('hard');
});
test('forged correctness and an unauthorized branch do not add mastery', () => {
  const outcomes = verifiedPracticeOutcomes(interaction, [{ ...attempt('base', false), correct: true }, attempt('hard')]);
  expect(outcomes).toHaveLength(1); expect(outcomes[0].correct).toBe(false);
  expect(verifiedPracticeOutcomes(interaction, [attempt('hard')])).toEqual([]);
});
test('branching stops when no authored question exists and is bounded to three follow-ups', () => {
  const bank = { ...interaction, adaptivePractice: { enabled: true, questions: [question('a', 'intermediate'), question('b', 'advanced'), question('c', 'advanced'), question('d', 'advanced')] } };
  const outcomes = verifiedPracticeOutcomes(bank, [attempt(), attempt('a'), attempt('b'), attempt('c'), attempt('d')]);
  expect(outcomes).toHaveLength(4); expect(nextPracticeQuestion(bank, outcomes)).toBeNull();
  expect(nextPracticeQuestion({ ...interaction, adaptivePractice: { enabled: true, questions: [] } }, verifiedPracticeOutcomes(interaction, [attempt()]))).toBeNull();
});
test('publication rejects invalid banks and keeps adaptive practice out of scored interactions', () => {
  const valid = { ...interaction, adaptivePractice: { enabled: true, questions: [question('easy', 'beginner')] } };
  const manifest = buildPublishedVideoManifest(createTestProject({ interactions: [valid] }));
  expect(manifest.scoring.gradedInteractionIds).toEqual([]); expect(manifest.interactions[0].rule.points).toBe(0);
  expect(() => validatePracticeSettings(interaction)).toThrow(/matching/);
  expect(() => validatePracticeSettings({ ...valid, conceptTags: [] })).toThrow();
});
test('mastery requires enough independent evidence and advanced success; hints do not imply mastery', () => {
  const outcomes = Array.from({ length: 5 }, (_, i) => ({ questionId: String(i), concepts: ['fractions'], difficulty: 'advanced' as const, correct: true, hintUsed: false }));
  const record = { source: 'creator', lessonTitle: 'Lesson', recordedAt: 10, outcomes };
  expect(summarizeMastery([record])[0].status).toBe('mastered');
  expect(summarizeMastery([{ ...record, outcomes: outcomes.slice(0, 1) }])[0].status).toBe('developing');
  expect(summarizeMastery([{ ...record, outcomes: outcomes.map(outcome => ({ ...outcome, hintUsed: true })) }])[0].status).toBe('needs-practice');
  expect(summarizeMastery([record, { ...record, source: 'other' }])).toHaveLength(2);
});
