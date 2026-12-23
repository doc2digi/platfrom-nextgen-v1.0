import { checkpointGrading, DEFAULT_GRADED_TYPES } from '../project/checkpointGrading';
import { validateStructuredInteraction } from '../project/structuredInteractions';
import { validateInteractionMedia } from '../project/interactionMedia';
import { branchRetryIds, validateVideoBranches } from '../project/videoBranching';
import { validatePracticeSettings } from '../project/adaptivePractice';
import type { AnyInteraction, InteractiveVideoProject, ProjectCompletionPolicy } from '../project/types';
import { PUBLISHED_VIDEO_SCHEMA_VERSION, type PublishedInteraction, type PublishedInteractionGradingMode, type PublishedVideoManifest } from './types';

const DEFAULT_REQUIRED_WATCH_PERCENT = 90;
const DEFAULT_PASSING_SCORE_PERCENT = 70;


function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizePercent(
  value: number | undefined,
  fallback: number,
): number {
  return clamp(value ?? fallback, 0, 100);
}

function resolveGradingMode(
  interaction: AnyInteraction,
): PublishedInteractionGradingMode {
  if (DEFAULT_GRADED_TYPES.has(interaction.type)) {
    return 'local';
  }

  if (interaction.type === 'concept-check' || interaction.type === 'code') {
    return 'runtime-api';
  }

  return 'none';
}

function resolvePublishedInteraction(
  interaction: AnyInteraction,
): PublishedInteraction {
  validatePracticeSettings(interaction);
  validateInteractionMedia(interaction);
  validateStructuredInteraction(interaction);
  const gradingMode = resolveGradingMode(interaction);

  const { graded, points } = checkpointGrading(interaction);

  // Required by default; authors can make optional content skippable.
  // Route-only retries are further scoped by the completion engine.
  const required = interaction.required !== false;

  return {
    id: interaction.id,
    type: interaction.type,
    timestamp: Math.max(0, interaction.timestamp),
    title: interaction.title,
    rule: {
      required,
      graded,
      points,
      gradingMode: graded ? gradingMode : 'none',
    },
    payload: { ...structuredClone(interaction), contributesToScore: graded, points },
  };
}

function resolveCompletionPolicy(
  project: InteractiveVideoProject,
  override?: ProjectCompletionPolicy,
) {
  const configured = project.publishing?.completion;

  return {
    requiredWatchPercent: normalizePercent(
      override?.requiredWatchPercent ??
        configured?.requiredWatchPercent,
      DEFAULT_REQUIRED_WATCH_PERCENT,
    ),

    requireRequiredInteractions:
      override?.requireRequiredInteractions ??
      configured?.requireRequiredInteractions ??
      true,

    passingScorePercent: normalizePercent(
      override?.passingScorePercent ??
        configured?.passingScorePercent,
      DEFAULT_PASSING_SCORE_PERCENT,
    ),

    requirePassingScore:
      override?.requirePassingScore ??
      configured?.requirePassingScore ??
      true,
  };
}

export interface BuildPublishedVideoManifestOptions {
  publishedAt?: number;
  versionLabel?: string;
  completion?: ProjectCompletionPolicy;
}

export function buildPublishedVideoManifest(
  project: InteractiveVideoProject,
  options: BuildPublishedVideoManifestOptions = {},
): PublishedVideoManifest {
  if (!project.id.trim()) {
    throw new Error('Cannot publish a project without an id.');
  }

  if (!project.title.trim()) {
    throw new Error('Cannot publish a project without a title.');
  }

  if (!project.videoUrl.trim()) {
    throw new Error('Cannot publish a project without a video URL.');
  }

  if (!Number.isFinite(project.duration) || project.duration <= 0) {
    throw new Error(
      'Cannot publish a project before a valid video duration is known.',
    );
  }

  const pathIssues = validateVideoBranches(project.interactions, project.duration);
  if (pathIssues.length) throw new Error(`Invalid video branch: ${pathIssues[0].message}`);

  const publishedAt = options.publishedAt ?? Date.now();

  const versionLabel =
    options.versionLabel?.trim() ||
    project.publishing?.versionLabel?.trim() ||
    '1.0';

  const seenInteractionIds = new Set<string>();

  for (const interaction of project.interactions) {
    if (!interaction.id.trim()) {
      throw new Error('Cannot publish an interaction without an id.');
    }

    if (seenInteractionIds.has(interaction.id)) {
      throw new Error(
        `Cannot publish duplicate interaction id: ${interaction.id}.`,
      );
    }

    seenInteractionIds.add(interaction.id);

    if (
      !Number.isFinite(interaction.timestamp) ||
      interaction.timestamp < 0 ||
      interaction.timestamp > project.duration
    ) {
      throw new Error(
        `Interaction ${interaction.id} has an invalid timestamp (${interaction.timestamp}).`,
      );
    }
  }

  const interactions = [...project.interactions]
    .filter((interaction) => interaction.active !== false)
    .sort((a, b) => {
      if (a.timestamp !== b.timestamp) {
        return a.timestamp - b.timestamp;
      }

      return a.id.localeCompare(b.id);
    })
    .map(resolvePublishedInteraction);

  // A retry verifies the source concept; it does not add a second scoring penalty.
  const retryIds = branchRetryIds(interactions.map(item => item.payload));
  for (const interaction of interactions) {
    if (retryIds.has(interaction.id)) {
      interaction.rule = { ...interaction.rule, graded:false, points:0, gradingMode:'none' };
      interaction.payload = { ...interaction.payload, contributesToScore:false, points:0 };
    }
  }

  const gradedInteractionIds = interactions
    .filter((interaction) => interaction.rule.graded)
    .map((interaction) => interaction.id);

  const requiredInteractionIds = interactions
    .filter((interaction) => interaction.rule.required)
    .map((interaction) => interaction.id);

  const totalAvailablePoints = interactions.reduce(
    (total, interaction) =>
      total +
      (interaction.rule.graded
        ? interaction.rule.points
        : 0),
    0,
  );

  const completion = resolveCompletionPolicy(
    project,
    options.completion,
  );

  /**
   * If a publication has no graded interactions, requiring a passing score
   * would make completion impossible. Normalize it off in the artifact.
   */
  const requirePassingScore =
    totalAvailablePoints > 0 && completion.requirePassingScore;

  const manifestId = `${project.id}:${versionLabel}:${publishedAt}`;
  const certification = project.publishing?.certification;
  const certifiableIds = new Set(interactions
    .filter((interaction) => DEFAULT_GRADED_TYPES.has(interaction.type))
    .map((interaction) => interaction.id));
  const certificationQuestionIds = [...new Set(certification?.questionIds ?? [])]
    .filter((id) => certifiableIds.has(id));
  const certificationQuestions = certification?.questions?.filter((question) => question.question.trim()).map((question) => ({
    ...question,
    question: question.question.trim(),
    // Deployment creation extracts these answer fields into a private key before
    // returning the manifest to learners.
    options: 'options' in question && question.options ? question.options.map(({ id, text, isCorrect }) => ({ id, text, isCorrect })) : undefined,
  })) ?? [];

  return {
    schemaVersion: PUBLISHED_VIDEO_SCHEMA_VERSION,
    manifestId,
    publishedAt,

    project: {
      id: project.id,
      title: project.title.trim(),
      description: project.description?.trim() ?? '',
      versionLabel,
    },

    media: {
      type: project.videoType,
      url: project.videoUrl,
      thumbnailUrl: project.thumbnailUrl,
      duration: project.duration,
      aspectRatio: project.aspectRatio ?? '16:9',
    },

    playback: {
      sequentialViewing:
        project.playbackRestrictions?.sequentialViewing ?? false,
      allowBackwardSeeking: true,
      maxPlaybackRate:
        project.playbackRestrictions?.sequentialViewing
          ? 1
          : 2,
    },

    completion: {
      ...completion,
      requirePassingScore,
    },

    ...(certification?.enabled && (certificationQuestions.length > 0 || certificationQuestionIds.length > 0) ? {
      certification: {
        enabled: true,
        questionIds: certificationQuestionIds,
        passingScorePercent: normalizePercent(certification.passingScorePercent, 70),
        timeLimitSeconds: clamp(Math.round(certification.timeLimitMinutes * 60), 60, 3 * 60 * 60),
        maxAttempts: clamp(Math.round(certification.maxAttempts), 1, 20),
        cooldownSeconds: clamp(Math.round(certification.cooldownMinutes * 60), 0, 7 * 24 * 60 * 60),
        randomizeQuestions: certification.randomizeQuestions !== false,
        randomizeOptions: certification.randomizeOptions !== false,
        issueCertificate: certification.issueCertificate !== false,
        blueprint: certification.blueprint,
        questions: certificationQuestions,
      },
    } : {}),

    interactions,

    scoring: {
      gradedInteractionIds,
      requiredInteractionIds,
      totalAvailablePoints,
    },
  };
}
