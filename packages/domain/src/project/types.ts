export type VideoAspectRatio = '16:9' | '9:16' | '1:1';
export type UserPersona = 'educator' | 'trainer' | 'student' | 'corporate';
export type UserRole = import('../auth/accountAccess').AccountRole;
export type InteractionType =
  | 'matching' | 'categorization' | 'ordering' | 'diagram-labeling'
  | 'multiple-choice'
  | 'prediction-pause'
  | 'spot-the-mistake'
  | 'confidence-answer'
  | 'fill-blank'
  | 'true-false'
  | 'popup-text'
  | 'hotspot'
  | 'concept-check'
  | 'code'
  | 'sticky-note';

export type DisplayStyle = 'overlay' | 'pause-modal' | 'sidebar' | 'banner' | 'poster';

export interface BaseInteraction {
  id: string;
  type: InteractionType;
  /** When false, the interaction remains in the editor but is skipped for learners. */
  active?: boolean;
  timestamp: number;
  duration?: number;
  pauseVideo: boolean;
  x: number;
  y: number;
  width?: number;
  height?: number;
  title: string;
  displayStyle?: DisplayStyle;
  adaptiveCorrectSeek?: number;
  adaptiveIncorrectSeek?: number;
  videoBranching?: import('./videoBranching').VideoBranchingConfig;
  media?: import('./interactionMedia').InteractionMedia;

  /** Publication/runtime metadata. Defaults are resolved by the manifest builder. */
  required?: boolean;
  contributesToScore?: boolean;
  points?: number;
  conceptTags?: string[];
  difficulty?: import('./adaptivePractice').PracticeDifficulty;
  adaptivePractice?: import('./adaptivePractice').AdaptivePracticeConfig;
}

export interface MultipleChoiceOption {
  id: string;
  text: string;
  isCorrect: boolean;
  feedback?: string;
  media?: import('./interactionMedia').InteractionMedia;
}

export interface MultipleChoiceInteraction extends BaseInteraction {
  type: 'multiple-choice';
  question: string;
  options: MultipleChoiceOption[];
  explanation?: string;
  allowMultiple?: boolean;
}

export interface PredictionPauseInteraction extends BaseInteraction {
  type: 'prediction-pause';
  prompt: string;
  options: Array<{ id: string; text: string; isExpectedOutcome?: boolean; media?: import('./interactionMedia').InteractionMedia }>;
  allowConfidence?: boolean;
  confidenceScale?: { lowLabel?: string; mediumLabel?: string; highLabel?: string };
  revealMode?: 'never' | 'immediate-after-resume' | 'at-reveal-timestamp';
  revealTimestamp?: number;
  revealMessage?: string;
}

export interface MistakeHotspot {
  id: string;
  x: number;
  y: number;
  correct: boolean;
  feedback: string;
  label?: string;
}

export interface SpotTheMistakeInteraction extends BaseInteraction {
  type: 'spot-the-mistake';
  instruction: string;
  hotspots: MistakeHotspot[];
}

export interface ConfidenceAnswerInteraction extends BaseInteraction {
  type: 'confidence-answer';
  question: string;
  options: MultipleChoiceOption[];
  confidencePrompt?: string;
  explanation?: string;
}

export interface FillBlankInteraction extends BaseInteraction {
  type: 'fill-blank';
  prompt?: string;
  question?: string;
  templateText?: string;
  correctAnswer?: string;
  correctAnswers?: string[];
  caseSensitive?: boolean;
  explanation?: string;
}

export interface TrueFalseInteraction extends BaseInteraction {
  type: 'true-false';
  statement?: string;
  question?: string;
  isTrue: boolean;
  explanation?: string;
}

export interface PopupTextInteraction extends BaseInteraction {
  type: 'popup-text';
  body?: string;
  content?: string;
  buttonText?: string;
  linkLabel?: string;
  linkUrl?: string;
  targetUrl?: string;
}

export interface HotspotInteraction extends BaseInteraction {
  type: 'hotspot';
  label: string;
  content: string;
  icon?: string;
}

export interface ConceptCheckInteraction extends BaseInteraction {
  type: 'concept-check';
  question: string;
  promptHint?: string;
  /** Optional author guidance for the evaluator; never treated as a learner answer key. */
  evaluationHint?: string;
  revisitTimestamp?: number;
  revisitEndTimestamp?: number;
}

export interface CodeSandboxInteraction extends BaseInteraction {
  type: 'code';
  codeSnippet: string;
  codeLanguage: import('../coding/types').CodeLanguage;
  workspace?: import('../coding/types').CodingWorkspaceDocument;
  description?: string;
}

export interface StickyNoteInteraction extends BaseInteraction {
  type: 'sticky-note';
  content: string;
  color?: 'yellow' | 'blue' | 'green' | 'purple' | 'pink';
  authorName?: string;
}

export type AnyInteraction =
  | import('./structuredInteractions').StructuredInteraction
  | MultipleChoiceInteraction
  | PredictionPauseInteraction
  | SpotTheMistakeInteraction
  | ConfidenceAnswerInteraction
  | FillBlankInteraction
  | TrueFalseInteraction
  | PopupTextInteraction
  | HotspotInteraction
  | ConceptCheckInteraction
  | CodeSandboxInteraction
  | StickyNoteInteraction;

export interface Bookmark {
  id: string;
  timestamp: number;
  label: string;
}

export interface TranscriptSegment {
  id?: string;
  startTime: number;
  endTime: number;
  text: string;
}

export interface VideoNote {
  id: string;
  timestamp: number;
  text: string;
  color?: 'default' | 'yellow' | 'blue' | 'green' | 'purple' | 'rose';
  tag?: 'concept' | 'question' | 'important' | 'summary' | 'review' | string;
  createdAt: number;
  updatedAt?: number;
}


export interface ProjectCompletionPolicy {
  /** Percentage of the video timeline that must be legitimately watched. */
  requiredWatchPercent?: number;
  /** Require all interactions marked `required` to be completed. */
  requireRequiredInteractions?: boolean;
  /** Aggregate passing score in the range 0..100. */
  passingScorePercent?: number;
  /** When true, completion also requires the passing score. */
  requirePassingScore?: boolean;
}

export interface CertificationAssessmentConfig {
  issueCertificate?: boolean;
  questionCount?: number;
  questionTypes?: AssessmentQuestionType[];
  enabled: boolean;
  questionIds: string[];
  questions?: CertificationQuestion[];
  passingScorePercent: number;
  timeLimitMinutes: number;
  maxAttempts: number;
  cooldownMinutes: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  /** Desired question count by cognitive task. Empty levels are intentionally omitted. */
  blueprint?: Partial<Record<BloomLevel, number>>;
}

export const BLOOM_LEVELS = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] as const;
export type BloomLevel = typeof BLOOM_LEVELS[number];
export type AssessmentDifficulty = 'beginner' | 'intermediate' | 'advanced';
export interface CertificationQuestionMeta {
  /** Cognitive task being assessed; this is independent from difficulty. */
  bloomLevel?: BloomLevel;
  /** Stable lesson objective selected during assessment planning. */
  objectiveId?: string;
  objectiveText?: string;
  difficulty?: AssessmentDifficulty;
  points?: number;
}

export interface LessonSectionSummary {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  summary: string;
  source?: 'creator' | 'ai';
}

interface LessonResourceBase {
  id: string;
  title: string;
  description?: string;
  startTime: number;
  endTime: number;
}

/** File metadata is reserved for a future authenticated upload/download flow. */
export type LessonResource = LessonResourceBase & (
  | { kind: 'link'; url: string }
  | { kind: 'file'; storagePath: string; fileName: string; mimeType?: string; sizeBytes?: number }
);

export interface LessonStudyMaterials {
  lessonSummary?: string;
  lessonSummarySource?: 'creator' | 'ai';
  sectionSummaries?: LessonSectionSummary[];
  resources?: LessonResource[];
}

export interface LearnerExperienceConfig {
  showSummaries?: boolean;
  showResources?: boolean;
  showChapters: boolean;
  showCaptions: boolean;
  showNotes: boolean;
  allowNotes: boolean;
  showAskAI: boolean;
}

export const ASSESSMENT_QUESTION_TYPES = ['multiple-choice', 'short-answer', 'scenario', 'multi-select', 'ordering', 'matching', 'case-analysis', 'true-false', 'fill-blank'] as const;
export type AssessmentQuestionType = typeof ASSESSMENT_QUESTION_TYPES[number];
export interface AssessmentRubricCriterion { id: string; description: string; points: number; }
export interface AdvancedAssessmentQuestion extends CertificationQuestionMeta {
  id: string;
  type: 'short-answer' | 'scenario' | 'multi-select' | 'ordering' | 'matching' | 'case-analysis';
  question: string;
  explanation?: string;
  scenario?: string;
  options?: MultipleChoiceOption[];
  items?: Array<{ id: string; text: string }>;
  correctOrder?: string[];
  pairs?: Array<{ id: string; rightId: string; left: string; right: string }>;
  rubric?: AssessmentRubricCriterion[];
  modelAnswer?: string;
}

export type CertificationQuestion =
  | ({ id: string; type: 'multiple-choice'; question: string; options: MultipleChoiceOption[]; explanation?: string } & CertificationQuestionMeta)
  | ({ id: string; type: 'true-false'; question: string; isTrue: boolean; explanation?: string } & CertificationQuestionMeta)
  | ({ id: string; type: 'fill-blank'; question: string; correctAnswers: string[]; explanation?: string } & CertificationQuestionMeta)
  | AdvancedAssessmentQuestion;

export interface ProjectPublishingConfig {
  /** Tutor presentation and teaching preferences frozen into each publication. */
  aiQA?: Partial<import('./aiQA').AIQASettings>;
  /** Creator-authored, time-linked materials included in published snapshots. */
  studyMaterials?: LessonStudyMaterials;
  /** Human-readable publication version such as `1.0`, `1.1`, or `2026.08`. */
  versionLabel?: string;
  completion?: ProjectCompletionPolicy;
  certification?: CertificationAssessmentConfig;
  /** Learner-facing panels and permissions frozen into each publication. */
  learnerExperience?: LearnerExperienceConfig;
}

export interface PlaybackRestrictions {
  /**
   * When enabled, learners may rewind to already watched content but cannot
   * seek beyond the furthest point reached through normal playback. Playback
   * rate is also locked to 1x. Editor mode is never restricted.
   */
  sequentialViewing?: boolean;
}

export interface ProjectTemplateMeta {
  audience?: 'creator' | 'learner';
  deploymentId?: string;
  isTemplate: true;
  sourceProjectId: string;
  promotedBy: string;
  promotedByEmail?: string;
  visibility: 'platform' | 'organization';
  category?: string;
  promotedAt: number;
}

export interface InteractiveVideoProject {
  id: string;
  creatorId?: string;
  creatorEmail?: string;
  /** Optional creator-defined folder used to organize the lesson library. */
  folderId?: string;
  templateMeta?: ProjectTemplateMeta;
  title: string;
  description: string;
  /** Optional fuller creator-written overview; description remains the short summary. */
  longDescription?: string;
  videoUrl: string;
  videoType: 'direct' | 'youtube';
  thumbnailUrl?: string;
  aspectRatio?: VideoAspectRatio;
  duration: number;
  playbackRestrictions?: PlaybackRestrictions;
  /** Enables the standalone learner AI Tutor entry point. */
  aiTutorEnabled?: boolean;
  publishing?: ProjectPublishingConfig;
  interactions: AnyInteraction[];
  bookmarks: Bookmark[];
  transcript?: TranscriptSegment[];
  notes?: VideoNote[];
  personaTag?: UserPersona;
  createdTimestamp: number;
  updatedTimestamp: number;
}
