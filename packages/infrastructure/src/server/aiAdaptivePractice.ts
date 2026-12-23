import { conceptTags, PRACTICE_LEVELS, supportsAdaptivePractice, validatePracticeSettings } from '../../../domain/src/project/adaptivePractice';
import type { AnyInteraction } from '../../../domain/src/project/types';

export const adaptiveGenerationInstructions = `For every multiple-choice, true-false and fill-blank checkpoint, include conceptTags:[one concise lowercase concept name], difficulty matching the requested starting difficulty, and adaptivePractice:{enabled:true,hint,questions:[...]}. Generate exactly six distinct multiple-choice follow-ups: two beginner (recall with support), two intermediate (application), and two advanced (reasoning), all testing the same concept from this excerpt. Each follow-up has id,concept,difficulty,question,options:[{id,text,isCorrect}],hint,explanation. Use three plausible distinct answers, exactly one correct boolean isCorrect, unique IDs, and a helpful hint that does not reveal the answer. Reuse consistent concept names across the lesson. These are optional ungraded practice, never certification questions.`;

export function generatedPracticeSettings(item: any, enabled: boolean) {
  if (!enabled || !supportsAdaptivePractice({ type: item.type })) return {};
  const tags = conceptTags(item.conceptTags);
  const raw = item.adaptivePractice;
  if (!raw || !Array.isArray(raw.questions) || raw.questions.length !== 6 || tags.length !== 1) throw new Error('AI practice requires one concept and six follow-ups.');
  const text = (value: unknown, limit: number) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
  const questions = raw.questions.map((q: any, index: number) => ({
    id: `practice-${index + 1}`, concept: text(q?.concept, 60).toLowerCase(), difficulty: q?.difficulty,
    question: text(q?.question, 2000), hint: text(q?.hint, 2000), explanation: text(q?.explanation, 2000),
    options: Array.isArray(q?.options) ? q.options.map((o: any, optionIndex: number) => ({ id: `answer-${optionIndex + 1}`, text: text(o?.text, 500), isCorrect: o?.isCorrect === true })) : [],
  }));
  const settings = { conceptTags: tags, difficulty: item.difficulty, adaptivePractice: { enabled: true, hint: text(raw.hint, 2000), questions }, contributesToScore: false, points: 0 };
  validatePracticeSettings({ ...settings, type: item.type } as AnyInteraction);
  if (!PRACTICE_LEVELS.includes(item.difficulty) || PRACTICE_LEVELS.some(level => questions.filter((q: any) => q.difficulty === level).length !== 2) || questions.some((q: any) => !q.hint || !q.explanation || new Set(q.options.map((o: any) => o.text.toLowerCase())).size !== q.options.length) || new Set(questions.map((q: any) => q.question.toLowerCase())).size !== 6) throw new Error('AI practice needs distinct questions, hints and explanations at all three levels.');
  return settings;
}
