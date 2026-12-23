import type { LearnerRuntimeEvidence, PublishedVideoManifest } from '../../../domain/src/publishing';

export function normalizeLmsEvidence(manifest: PublishedVideoManifest, input: unknown, previous?: LearnerRuntimeEvidence): LearnerRuntimeEvidence {
  if (!input || typeof input !== 'object') throw new Error('Invalid lesson evidence.');
  const value = input as LearnerRuntimeEvidence;
  const number = (value: unknown, max: number) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;
  const duration = Math.max(0, manifest.media.duration);
  const attempts: LearnerRuntimeEvidence['interactionAttempts'] = { ...(previous?.interactionAttempts || {}) };
  for (const interaction of manifest.interactions) {
    const attempt = value.interactionAttempts?.[interaction.id];
    if (!attempt?.completed) continue;
    const response = attempt.response as { selectedOptionId?: string; selectedOptionIds?: string[]; textAnswer?: string; booleanAnswer?: boolean } | undefined;
    const definition = interaction.payload;
    let correct = false;
    if (definition.type === 'multiple-choice') {
      const ids = response?.selectedOptionIds || (response?.selectedOptionId ? [response.selectedOptionId] : []);
      const expected = definition.options.filter(option => option.isCorrect).map(option => option.id);
      correct = Array.isArray(ids) && ids.length > 0 && new Set(ids).size === ids.length && ids.length === expected.length && ids.every(id => expected.includes(id));
    } else if (definition.type === 'true-false') {
      correct = typeof response?.booleanAnswer === 'boolean' && response.booleanAnswer === definition.isTrue;
    } else if (definition.type === 'fill-blank') {
      const normalize = (text: string) => definition.caseSensitive ? text.trim() : text.trim().toLowerCase();
      const expected = definition.correctAnswers?.length ? definition.correctAnswers : definition.correctAnswer ? [definition.correctAnswer] : [];
      correct = typeof response?.textAnswer === 'string' && expected.some(answer => normalize(answer) === normalize(response.textAnswer!));
    }
    attempts[interaction.id] = {
      interactionId: interaction.id, attempts: Math.max(1, number(attempt.attempts, 10000)), completed: true,
      ...(interaction.rule.graded ? { correct, score: correct ? 1 : 0 } : {}),
      ...(response ? { response: JSON.parse(JSON.stringify(response)) } : {}),
    };
  }
  return {
    currentTime: number(value.currentTime, duration),
    furthestWatchedTime: Math.max(number(value.furthestWatchedTime, duration), number(previous?.furthestWatchedTime, duration)),
    activePlaybackSeconds: Math.max(number(value.activePlaybackSeconds, 86400), number(previous?.activePlaybackSeconds, 86400)),
    interactionAttempts: attempts,
  };
}
