import type { CompletionEvaluation, InteractionAttemptEvidence, PublishedInteraction, PublishedVideoManifest } from '../../../domain/src/publishing';
import type { Scorm12LessonStatus } from './types';

export function mapEvaluationToScorm12LessonStatus(
  manifest: PublishedVideoManifest,
  evaluation: CompletionEvaluation,
): Scorm12LessonStatus {
  if (!evaluation.completed) {
    return 'incomplete';
  }

  if (!manifest.completion.requirePassingScore || evaluation.successStatus === 'unknown') {
    return 'completed';
  }

  return evaluation.successStatus === 'passed'
    ? 'passed'
    : 'failed';
}

export function mapInteractionTypeToScorm12(
  interaction: PublishedInteraction,
): string | null {
  switch (interaction.type) {
    case 'multiple-choice':
      return interaction.payload?.type === 'multiple-choice' && interaction.payload.options.length > 26 ? 'performance' : 'choice';
    case 'fill-blank':
      return 'fill-in';
    case 'true-false':
      return 'true-false';
    default:
      return null;
  }
}

export function formatScorm12StudentResponse(
  interaction: PublishedInteraction,
  attempt: InteractionAttemptEvidence,
): string {
  let response = attempt.response;
  if (response && typeof response === 'object' && !Array.isArray(response)) {
    const value = response as { selectedOptionIds?: string[]; selectedOptionId?: string; textAnswer?: string; booleanAnswer?: boolean };
    response = interaction.type === 'multiple-choice' ? value.selectedOptionIds || value.selectedOptionId || ''
      : interaction.type === 'true-false' ? value.booleanAnswer ?? ''
      : interaction.type === 'fill-blank' ? value.textAnswer || '' : response;
  }

  if (response === undefined || response === null) {

    return '';
  }

  if (interaction.type === 'multiple-choice' && interaction.payload?.type === 'multiple-choice' && interaction.payload.options.length <= 26) {
    const ids = Array.isArray(response) ? response : [response];
    return ids.map(id => interaction.payload.type === 'multiple-choice' ? interaction.payload.options.findIndex(option => option.id === String(id)) : -1)
      .filter(index => index >= 0).map(index => String.fromCharCode(97 + index)).join(',');
  }

  if (Array.isArray(response)) {
    return response.map(String).join(',');
  }

  if (typeof response === 'object') {
    try {
      return JSON.stringify(response).slice(0, 255);
    } catch {
      return String(response).slice(0, 255);
    }
  }

  return String(response).slice(0, 255);
}

export function formatScorm12InteractionResult(
  attempt: InteractionAttemptEvidence,
): 'correct' | 'wrong' | 'neutral' {
  if (typeof attempt.correct === 'boolean') {
    return attempt.correct ? 'correct' : 'wrong';
  }

  if (typeof attempt.score === 'number') {
    return attempt.score >= 0.999 ? 'correct' : 'wrong';
  }

  return 'neutral';
}
