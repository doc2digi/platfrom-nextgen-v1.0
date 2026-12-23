import type { AnyInteraction, MultipleChoiceOption } from './types';

export const PRACTICE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type PracticeDifficulty = typeof PRACTICE_LEVELS[number];
export interface PracticeQuestion { id: string; concept: string; difficulty: PracticeDifficulty; question: string; options: MultipleChoiceOption[]; hint?: string; explanation?: string; }
export interface AdaptivePracticeConfig { enabled: boolean; hint?: string; questions: PracticeQuestion[]; }
export interface PracticeAnswer { selectedOptionIds?: string[]; text?: string; boolean?: boolean; }
export interface PracticeAttempt { questionId: string; answer: PracticeAnswer; hintUsed: boolean; }
export interface PracticeOutcome { questionId: string; concepts: string[]; difficulty: PracticeDifficulty; correct: boolean; hintUsed: boolean; }
export const conceptTags = (tags: unknown): string[] => Array.isArray(tags) ? [...new Set(tags.filter((tag): tag is string => typeof tag === 'string').map(tag => tag.trim().toLowerCase()).filter(tag => tag && tag.length <= 60))].slice(0, 5) : [];
export const supportsAdaptivePractice = (interaction: { type: string }) => ['multiple-choice', 'true-false', 'fill-blank'].includes(interaction.type);
export function practiceQuestionValid(question: PracticeQuestion): boolean {
  return Boolean(question && typeof question.id === 'string' && question.id && PRACTICE_LEVELS.includes(question.difficulty) && conceptTags([question.concept]).length && typeof question.question === 'string' && question.question.trim() && question.options?.length >= 2 && question.options.length <= 6 && question.options.every(option => option.id && option.text?.trim()) && new Set(question.options.map(option => option.id)).size === question.options.length && question.options.filter(option => option.isCorrect).length === 1);
}
export function validatePracticeSettings(interaction: AnyInteraction) {
  if (interaction.difficulty && !PRACTICE_LEVELS.includes(interaction.difficulty)) throw new Error('Choose a valid practice difficulty.');
  if (!interaction.adaptivePractice?.enabled) return;
  const tags = conceptTags(interaction.conceptTags);
  const questions = interaction.adaptivePractice.questions;
  if (!supportsAdaptivePractice(interaction) || !tags.length || !Array.isArray(questions) || questions.length > 12 || !questions.length || new Set(questions.map(q => q.id)).size !== questions.length || questions.some(q => q.id === 'base' || !practiceQuestionValid(q) || !tags.includes(q.concept.trim().toLowerCase()))) throw new Error('Adaptive practice needs concept tags and 1–12 valid follow-up questions matching those concepts.');
}
export function gradePracticeAnswer(interaction: AnyInteraction | PracticeQuestion, answer: PracticeAnswer): boolean | undefined {
  if (!answer || typeof answer !== 'object') return undefined;
  if ('options' in interaction && (!('type' in interaction) || interaction.type === 'multiple-choice')) {
    if (!Array.isArray(answer.selectedOptionIds) || !answer.selectedOptionIds.length || answer.selectedOptionIds.some(id => typeof id !== 'string') || new Set(answer.selectedOptionIds).size !== answer.selectedOptionIds.length) return undefined;
    const expected = interaction.options.filter(option => 'isCorrect' in option && option.isCorrect).map(option => option.id);
    return expected.length === answer.selectedOptionIds.length && expected.every(id => answer.selectedOptionIds!.includes(id));
  }
  if ('type' in interaction && interaction.type === 'true-false') return typeof answer.boolean === 'boolean' ? answer.boolean === interaction.isTrue : undefined;
  if ('type' in interaction && interaction.type === 'fill-blank') {
    if (typeof answer.text !== 'string' || !answer.text.trim() || answer.text.length > 2000) return undefined;
    const normalize = (text: string) => interaction.caseSensitive ? text.trim() : text.trim().toLowerCase();
    const answers = interaction.correctAnswers?.length ? interaction.correctAnswers : interaction.correctAnswer ? [interaction.correctAnswer] : [];
    return answers.length ? answers.some(value => normalize(value) === normalize(answer.text!)) : undefined;
  }
}
export function nextPracticeQuestion(interaction: AnyInteraction, outcomes: PracticeOutcome[]) {
  if (!interaction.adaptivePractice?.enabled || !outcomes.length || outcomes.length >= 4) return null;
  const last = outcomes.at(-1)!;
  const strong = outcomes.slice(-2).length === 2 && outcomes.slice(-2).every(outcome => outcome.correct && !outcome.hintUsed);
  const index = PRACTICE_LEVELS.indexOf(last.difficulty);
  const target = PRACTICE_LEVELS[Math.max(0, Math.min(2, index + (!last.correct || last.hintUsed ? -1 : strong ? 1 : 0)))];
  const candidates = interaction.adaptivePractice.questions.filter(question => practiceQuestionValid(question) && conceptTags(last.concepts).includes(question.concept.trim().toLowerCase()) && !outcomes.some(outcome => outcome.questionId === question.id));
  const question = candidates.find(question => question.difficulty === target);
  return question ? { question, reason: !last.correct || last.hintUsed ? 'Let’s reinforce this concept with more support.' : strong ? 'Two correct answers without hints: try a harder application.' : 'Let’s check this concept with another question.' } : null;
}
// Only accept the authored rule path and independently grade each recorded first answer.
export function verifiedPracticeOutcomes(interaction: AnyInteraction, attempts: unknown): PracticeOutcome[] {
  const tags = conceptTags(interaction.conceptTags);
  if (!supportsAdaptivePractice(interaction) || !tags.length || !Array.isArray(attempts)) return [];
  let current: AnyInteraction | PracticeQuestion = interaction;
  const outcomes: PracticeOutcome[] = [];
  for (const attempt of attempts.slice(0, 4)) {
    const id = outcomes.length ? (current as PracticeQuestion).id : 'base';
    if (!attempt || attempt.questionId !== id) break;
    const correct = gradePracticeAnswer(current, attempt.answer);
    if (correct === undefined) break;
    const hint = outcomes.length ? (current as PracticeQuestion).hint : interaction.adaptivePractice?.hint;
    outcomes.push({ questionId: id, concepts: outcomes.length ? conceptTags([(current as PracticeQuestion).concept]) : tags, difficulty: current.difficulty || 'intermediate', correct, hintUsed: Boolean(hint && attempt.hintUsed) });
    const next = nextPracticeQuestion(interaction, outcomes);
    if (!next) break;
    current = next.question;
  }
  return outcomes;
}
