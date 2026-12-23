import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';

export type InteractionStatus = 'answering' | 'submitting' | 'correct' | 'incorrect' | 'completed';

export interface CompletionResponse {
  adaptivePractice?: { attempts: import('../../../../../../../../packages/domain/src/project/adaptivePractice').PracticeAttempt[] };
  selectedOptionId?: string;
  selectedOptionIds?: string[];
  selectedHotspotIds?: string[];
  assignments?: Record<string,string>;
  orderedItemIds?: string[];
  textAnswer?: string;
  reviewStatus?: 'pending';
  booleanAnswer?: boolean;
  confidence?: 'low' | 'medium' | 'high';
  matchedExpectedOutcome?: boolean;
  mediaTime?: number;
  workspace?: unknown;
}

export interface InteractionContentProps {
  aiProjectId?: string;
  aiDeploymentId?: string;
  preparedAIPreview?: boolean;
  onPracticeAnswer?: (answer: import('../../../../../../../../packages/domain/src/project/adaptivePractice').PracticeAnswer) => void;
  interaction: AnyInteraction;
  mode: 'editor' | 'learner';
  onRetryAnswer?: (response: CompletionResponse) => void;
  onComplete?: (wasCorrect?: boolean, response?: CompletionResponse) => void;
  onResumeVideo?: () => void;
  onSeek?: (seconds: number) => void;
  videoTitle?: string;
  transcript?: unknown[];
  onSaveNote?: (note: { text: string; timestamp: number; tag?: string }) => void | Promise<void>;
}
