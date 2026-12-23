import type { AnyInteraction, InteractionType, VideoAspectRatio } from '../project/types';

export const PUBLISHED_VIDEO_SCHEMA_VERSION = '1.0.0' as const;

export type PublishedVideoSchemaVersion =
  typeof PUBLISHED_VIDEO_SCHEMA_VERSION;

export type PublishedVideoMediaType = 'direct' | 'youtube';

export type PublishedInteractionGradingMode =
  | 'local'
  | 'runtime-api'
  | 'none';

export type CompletionStatus = 'incomplete' | 'completed';
export type SuccessStatus = 'unknown' | 'passed' | 'failed';

export interface PublishedInteractionRule {
  required: boolean;
  graded: boolean;
  points: number;
  gradingMode: PublishedInteractionGradingMode;
}

export interface PublishedInteraction {
  id: string;
  type: InteractionType;
  timestamp: number;
  title: string;
  rule: PublishedInteractionRule;

  /**
   * Immutable interaction payload used by the runtime player.
   * Export adapters should treat this as read-only publication data.
   */
  payload: AnyInteraction;
}

export interface PublishedVideoManifest {
  schemaVersion: PublishedVideoSchemaVersion;
  manifestId: string;
  publishedAt: number;

  project: {
    id: string;
    title: string;
    description: string;
    versionLabel: string;
  };

  media: {
    type: PublishedVideoMediaType;
    url: string;
    thumbnailUrl?: string;
    duration: number;
    aspectRatio: VideoAspectRatio;
  };

  playback: {
    sequentialViewing: boolean;
    allowBackwardSeeking: boolean;
    maxPlaybackRate: number;
  };

  completion: {
    requiredWatchPercent: number;
    requireRequiredInteractions: boolean;
    passingScorePercent: number;
    requirePassingScore: boolean;
  };

  certification?: {
    enabled: boolean;
    questionIds: string[];
    passingScorePercent: number;
    timeLimitSeconds: number;
    maxAttempts: number;
    cooldownSeconds: number;
    randomizeQuestions: boolean;
    randomizeOptions: boolean;
    issueCertificate?: boolean;
    blueprint?: Partial<Record<'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create', number>>;
    questions: Array<{
      id: string;
      type: import('../project/types').AssessmentQuestionType;
      scenario?: string;
      items?: Array<{ id: string; text: string }>;
      correctOrder?: string[];
      pairs?: Array<{ id: string; rightId: string; left: string; right: string }>;
      rubric?: import('../project/types').AssessmentRubricCriterion[];
      modelAnswer?: string;
      question: string;
      options?: Array<{ id: string; text: string }>;
      isTrue?: boolean;
      correctAnswers?: string[];
      explanation?: string;
      bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
      objectiveId?: string;
      objectiveText?: string;
      difficulty?: 'beginner' | 'intermediate' | 'advanced';
      points?: number;
    }>;
  };

  interactions: PublishedInteraction[];

  scoring: {
    gradedInteractionIds: string[];
    requiredInteractionIds: string[];
    totalAvailablePoints: number;
  };
}

export interface InteractionAttemptEvidence {
  interactionId: string;
  attempts: number;
  completed: boolean;

  /**
   * Optional normalized score in the range 0..1. Use this for partial scoring
   * or externally evaluated interactions. When omitted, `correct` is converted
   * to 1 or 0 for graded interactions.
   */
  score?: number;

  correct?: boolean;
  response?: unknown;
  completedAt?: number;
  prediction?: {
    selectedOptionId: string;
    confidence?: 'low' | 'medium' | 'high';
    matchedExpectedOutcome?: boolean;
    mediaTime?: number;
  };
}

export interface PredictionAnalyticsEvent {
  event: 'prediction.presented' | 'prediction.selected' | 'prediction.locked' | 'prediction.revealed';
  interactionId: string;
  timestamp: number;
  mediaTime: number;
  selectedOptionId?: string;
  confidence?: 'low' | 'medium' | 'high';
  expectedOptionId?: string;
  matchedExpectedOutcome?: boolean;
  attemptNumber?: number;
}

export interface LearnerRuntimeEvidence {
  /** Current/last learner position. */
  currentTime: number;

  /**
   * Furthest timeline position legitimately unlocked through playback or an
   * educator-authored system branch. This is preferred over currentTime for
   * completion because a learner may rewind before exiting.
   */
  furthestWatchedTime: number;

  /** Total active playback time recorded by the runtime, if available. */
  activePlaybackSeconds?: number;

  interactionAttempts: Record<string, InteractionAttemptEvidence>;
  predictionEvents?: PredictionAnalyticsEvent[];
}

export interface CompletionEvaluation {
  /** Standards-friendly completion dimension (SCORM 2004 completion_status). */
  completionStatus: CompletionStatus;

  /** Standards-friendly success dimension (SCORM 2004 success_status). */
  successStatus: SuccessStatus;

  completed: boolean;
  passed: boolean;

  /** True when every configured completion/pass requirement is satisfied. */
  requirementsSatisfied: boolean;

  watch: {
    percent: number;
    requiredPercent: number;
    satisfied: boolean;
    furthestWatchedTime: number;
    duration: number;
  };

  interactions: {
    requiredTotal: number;
    requiredCompleted: number;
    satisfied: boolean;
    missingRequiredInteractionIds: string[];
  };

  score: {
    earnedPoints: number;
    availablePoints: number;
    percent: number;
    passingPercent: number;
    satisfied: boolean;
    gradedCompleted: number;
    gradedTotal: number;
  };

  reasons: string[];
}
