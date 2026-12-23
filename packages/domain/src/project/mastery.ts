import type { PracticeOutcome } from './adaptivePractice';
export interface ConceptMastery { key: string; concept: string; lessonTitle: string; attempts: number; correct: number; independentCorrect: number; hintUses: number; advancedCorrect: number; accuracy: number; status: 'needs-practice' | 'developing' | 'mastered'; lastPracticedAt: number; }
export function summarizeMastery(records: Array<{ source: string; lessonTitle: string; recordedAt: number; outcomes: PracticeOutcome[] }>): ConceptMastery[] {
  const concepts = new Map<string, ConceptMastery>();
  for (const record of records.sort((a, b) => a.recordedAt - b.recordedAt)) for (const outcome of record.outcomes) for (const concept of outcome.concepts) {
    const key = JSON.stringify([record.source, concept]);
    const item = concepts.get(key) || { key, concept, lessonTitle: record.lessonTitle, attempts: 0, correct: 0, independentCorrect: 0, hintUses: 0, advancedCorrect: 0, accuracy: 0, status: 'developing', lastPracticedAt: 0 };
    item.attempts++; item.correct += Number(outcome.correct); item.independentCorrect += Number(outcome.correct && !outcome.hintUsed); item.hintUses += Number(outcome.hintUsed); item.advancedCorrect += Number(outcome.correct && !outcome.hintUsed && outcome.difficulty === 'advanced'); item.lastPracticedAt = Math.max(item.lastPracticedAt, record.recordedAt);
    item.accuracy = Math.round(item.correct / item.attempts * 100);
    const independent = item.independentCorrect / item.attempts;
    item.status = item.attempts >= 5 && independent >= .8 && item.advancedCorrect > 0 ? 'mastered' : independent < .5 ? 'needs-practice' : 'developing';
    concepts.set(key, item);
  }
  return [...concepts.values()].sort((a, b) => a.accuracy - b.accuracy || b.lastPracticedAt - a.lastPracticedAt);
}
