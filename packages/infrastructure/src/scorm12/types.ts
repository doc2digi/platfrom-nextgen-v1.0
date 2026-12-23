import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence, PublishedVideoManifest } from '../../../domain/src/publishing';

export interface Scorm12Api {
  LMSInitialize(parameter: ''): string;
  LMSFinish(parameter: ''): string;
  LMSGetValue(element: string): string;
  LMSSetValue(element: string, value: string): string;
  LMSCommit(parameter: ''): string;
  LMSGetLastError(): string;
  LMSGetErrorString(errorCode: string): string;
  LMSGetDiagnostic(errorCode: string): string;
}

export type Scorm12LessonStatus =
  | 'passed'
  | 'completed'
  | 'failed'
  | 'incomplete'
  | 'browsed'
  | 'not attempted';

export interface Scorm12RuntimeError {
  operation: string;
  element?: string;
  errorCode: string;
  errorString: string;
  diagnostic: string;
}

export interface Scorm12SuspendState {
  version: 1;
  currentTime: number;
  furthestWatchedTime: number;
  activePlaybackSeconds?: number;
  attempts: Record<
    string,
    {
      attempts: number;
      completed: boolean;
      correct?: boolean;
      score?: number;
    }
  >;
  reportedInteractionIds: string[];
}

export interface Scorm12RestoredState {
  evidence: LearnerRuntimeEvidence;
  reportedInteractionIds: Set<string>;
}

export interface Scorm12RuntimeOptions {
  manifest: PublishedVideoManifest;
  window?: Window;
  commitIntervalMs?: number;
  onError?: (error: Scorm12RuntimeError) => void;
}

export interface Scorm12Runtime {
  initialized: boolean;
  apiFound: boolean;

  initialize: () => Scorm12RestoredState;
  reportProgress: (evidence: LearnerRuntimeEvidence) => void;
  reportInteraction: (attempt: InteractionAttemptEvidence) => void;
  reportEvaluation: (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => void;
  commit: () => boolean;
  finish: (
    evidence?: LearnerRuntimeEvidence,
    evaluation?: CompletionEvaluation,
  ) => boolean;
  getLastRuntimeError: () => Scorm12RuntimeError | null;
}

export interface BuildScorm12PackageOptions {
  manifest: PublishedVideoManifest;

  /** Fully-qualified hosted player URL, e.g. https://studio.example.com/embed/deploy_123 */
  embedUrl: string;

  /** Expected origin of the hosted player. Derived from embedUrl when omitted. */
  embedOrigin?: string;

  /** Filename without directory. Defaults to a slug based on the project title/version. */
  fileName?: string;

  /** Optional organization identifier written into imsmanifest.xml. */
  organizationIdentifier?: string;

  /** Optional SCO identifier written into imsmanifest.xml. */
  scoIdentifier?: string;
}

export interface BuiltScorm12Package {
  fileName: string;
  mimeType: 'application/zip';
  bytes: Uint8Array;
  blob: Blob;
  files: Record<string, string>;
}
