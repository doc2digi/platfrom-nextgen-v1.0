import { isStructuredInteraction, gradeStructuredInteraction } from '../project/structuredInteractions';
import { assignedInteractionIds, branchRetryIds, resolveVideoBranch, videoBranchAnswer } from '../project/videoBranching';
import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence, PublishedInteraction, PublishedVideoManifest } from './types';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

function getAttemptScore(
  interaction: PublishedInteraction,
  attempt: InteractionAttemptEvidence | undefined,
): number {
  if (!interaction.rule.graded || !attempt?.completed) {
    return 0;
  }

  if (interaction.payload.videoBranching?.enabled) return videoBranchAnswer(interaction.payload, {response:attempt.response as import('../project/videoBranching').BranchAnswer['response']})?.correct ? 1 : 0;

  if (isStructuredInteraction(interaction.payload)) return gradeStructuredInteraction(interaction.payload, attempt.response) ? 1 : 0;

  if (typeof attempt.score === 'number') {
    return clamp(attempt.score, 0, 1);
  }

  if (typeof attempt.correct === 'boolean') {
    return attempt.correct ? 1 : 0;
  }

  /**
   * A graded interaction without score/correctness evidence earns zero rather
   * than implicitly passing. This is important for SCORM/xAPI reporting.
   */
  return 0;
}

export function evaluatePublishedVideoCompletion(
  manifest: PublishedVideoManifest,
  evidence: LearnerRuntimeEvidence,
): CompletionEvaluation {
  const duration = Math.max(0, manifest.media.duration);

  const furthestWatchedTime = clamp(
    evidence.furthestWatchedTime,
    0,
    duration || 0,
  );

  const watchPercent =
    duration > 0
      ? roundPercent(
          clamp((furthestWatchedTime / duration) * 100, 0, 100),
        )
      : 0;

  const watchSatisfied =
    watchPercent + Number.EPSILON >=
    manifest.completion.requiredWatchPercent;

  const assignedIds = assignedInteractionIds(manifest.interactions.map(item => ({...item.payload,id:item.id})), evidence.interactionAttempts);
  const assignedInteractions = manifest.interactions.filter(item => assignedIds.has(item.id));
  const requiredInteractions = assignedInteractions.filter(
    (interaction) => interaction.rule.required,
  );

  const missingRequiredInteractionIds = requiredInteractions
    .filter((interaction) => {
      const attempt =
        evidence.interactionAttempts[interaction.id];

      return !attempt?.completed || (interaction.payload.videoBranching?.enabled && !videoBranchAnswer(interaction.payload, {response:attempt.response as import('../project/videoBranching').BranchAnswer['response']}));
    })
    .map((interaction) => interaction.id);

  const requiredCompleted =
    requiredInteractions.length -
    missingRequiredInteractionIds.length;

  const requiredInteractionsSatisfied =
    !manifest.completion.requireRequiredInteractions ||
    missingRequiredInteractionIds.length === 0;

  const retries = branchRetryIds(manifest.interactions.map(item => item.payload));
  const gradedInteractions = assignedInteractions.filter(
    (interaction) => interaction.rule.graded && !retries.has(interaction.id),
  );

  let earnedPoints = 0;
  let availablePoints = 0;
  let gradedCompleted = 0;

  for (const interaction of gradedInteractions) {
    const attempt =
      evidence.interactionAttempts[interaction.id];

    availablePoints += interaction.rule.points;

    if (attempt?.completed) {
      gradedCompleted += 1;
    }

    let fraction = getAttemptScore(interaction, attempt);
    const route = attempt?.completed ? resolveVideoBranch(interaction.payload, {response:attempt.response as import('../project/videoBranching').BranchAnswer['response']}) : undefined;
    if (route?.action === 'review' && route.retryInteractionId) {
      const retry = manifest.interactions.find(item => item.id === route.retryInteractionId);
      const retryAttempt = evidence.interactionAttempts[route.retryInteractionId];
      if (retry && retryAttempt?.completed && videoBranchAnswer(retry.payload,{response:retryAttempt.response as import('../project/videoBranching').BranchAnswer['response']})?.correct) fraction = 1;
    }
    earnedPoints += interaction.rule.points * fraction;
  }

  const scorePercent =
    availablePoints > 0
      ? roundPercent(
          clamp(
            (earnedPoints / availablePoints) * 100,
            0,
            100,
          ),
        )
      : 0;

  const scoreSatisfied =
    !manifest.completion.requirePassingScore ||
    availablePoints === 0 ||
    scorePercent + Number.EPSILON >=
      manifest.completion.passingScorePercent;

  const completed =
    watchSatisfied && requiredInteractionsSatisfied;

  const completionStatus: CompletionEvaluation['completionStatus'] =
    completed ? 'completed' : 'incomplete';

  const hasScoredAssessment = availablePoints > 0;

  const successStatus: CompletionEvaluation['successStatus'] =
    !hasScoredAssessment || !manifest.completion.requirePassingScore
      ? 'unknown'
      : scoreSatisfied
        ? 'passed'
        : 'failed';

  const passed = successStatus === 'passed';

  const requirementsSatisfied =
    completed &&
    (!manifest.completion.requirePassingScore || scoreSatisfied);

  const reasons: string[] = [];

  if (!watchSatisfied) {
    reasons.push(
      `Watch requirement not met: ${watchPercent}% of ${manifest.completion.requiredWatchPercent}% required.`,
    );
  }

  if (!requiredInteractionsSatisfied) {
    reasons.push(
      `${missingRequiredInteractionIds.length} required interaction${
        missingRequiredInteractionIds.length === 1 ? '' : 's'
      } incomplete.`,
    );
  }

  if (!scoreSatisfied) {
    reasons.push(
      `Passing score not met: ${scorePercent}% of ${manifest.completion.passingScorePercent}% required.`,
    );
  }

  return {
    completionStatus,
    successStatus,
    completed,
    passed,
    requirementsSatisfied,

    watch: {
      percent: watchPercent,
      requiredPercent:
        manifest.completion.requiredWatchPercent,
      satisfied: watchSatisfied,
      furthestWatchedTime,
      duration,
    },

    interactions: {
      requiredTotal: requiredInteractions.length,
      requiredCompleted,
      satisfied: requiredInteractionsSatisfied,
      missingRequiredInteractionIds,
    },

    score: {
      earnedPoints:
        Math.round(earnedPoints * 100) / 100,
      availablePoints:
        Math.round(availablePoints * 100) / 100,
      percent: scorePercent,
      passingPercent:
        manifest.completion.passingScorePercent,
      satisfied: scoreSatisfied,
      gradedCompleted,
      gradedTotal: gradedInteractions.length,
    },

    reasons,
  };
}
