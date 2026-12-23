import type { AnyInteraction, InteractionType } from './types';

export const DEFAULT_GRADED_TYPES = new Set<InteractionType>([
  'multiple-choice', 'true-false', 'fill-blank', 'matching', 'categorization', 'ordering', 'diagram-labeling',
]);

/** Shared defaults for authoring, publication, and the learner display. */
export function checkpointGrading(interaction: Pick<AnyInteraction, 'type' | 'contributesToScore' | 'points' | 'adaptivePractice'>) {
  const graded = !interaction.adaptivePractice?.enabled &&
    (interaction.contributesToScore ?? DEFAULT_GRADED_TYPES.has(interaction.type));
  const points = graded ? (Number.isFinite(interaction.points) ? Math.max(0, interaction.points!) : 1) : 0;
  return { graded, points };
}
