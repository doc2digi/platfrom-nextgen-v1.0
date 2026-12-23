import type { InteractiveVideoProject } from '../project/types';
import type { LearnerRuntimeEvidence, PublishedVideoManifest } from '../publishing';

export type PublishTargetPlatform =
  | 'share-link'
  | 'google-classroom'
  | 'moodle'
  | 'docebo'
  | 'lifterlms'
  | 'absorb'
  | 'talentlms'
  | 'canvas'
  | 'cornerstone'
  | 'web';

export type PublicationDeliveryMode =
  | 'scorm12'
  | 'embed'
  | 'share-link';

export type PublishedDeploymentStatus = 'published' | 'archived';

/** Who can discover this immutable lesson from the signed-in learning area. */
export type LearnerLibraryVisibility = 'invite_only' | 'free_platform' | 'organization';

/**
 * Runtime-safe project snapshot stored with a deployment.
 * Creator identity fields are removed before publication.
 */
export type PublishedRuntimeProject = Omit<
  InteractiveVideoProject,
  'uid' | 'creatorId' | 'creatorEmail'
>;

export interface PublishedDeployment {
  id: string;
  /** Public creator display name captured when this lesson is published. */
  creatorName?: string;
  status: PublishedDeploymentStatus;
  targetPlatform: PublishTargetPlatform;
  deliveryMode: PublicationDeliveryMode;
  learnerVisibility: LearnerLibraryVisibility;
  createdAt: number;
  updatedAt: number;
  manifest: PublishedVideoManifest;
  projectSnapshot: PublishedRuntimeProject;
  /** Authenticated learner progress; omitted from public/author responses. */
  learnerEvidence?: LearnerRuntimeEvidence;
  /** Platform-managed anonymous showcase configuration. */
  demo?: { enabled: boolean; featured?: boolean; landingOrder?: number; description?: string; slug?: string; category?: string; useCase?: string; audience?: string; durationLabel?: string; thumbnailUrl?: string; seoTitle?: string; seoDescription?: string };
}

export interface AuthorDeploymentSummary {
  id: string;
  projectId: string;
  projectTitle: string;
  versionLabel: string;
  status: PublishedDeploymentStatus;
  targetPlatform: PublishTargetPlatform;
  deliveryMode: PublicationDeliveryMode;
  learnerVisibility: LearnerLibraryVisibility;
  createdAt: number;
  updatedAt: number;
}

export interface CreateDeploymentInput {
  targetPlatform: PublishTargetPlatform;
  deliveryMode: PublicationDeliveryMode;
  learnerVisibility: LearnerLibraryVisibility;
  manifest: PublishedVideoManifest;
  projectSnapshot: PublishedRuntimeProject;
  /** Authenticated learner progress; omitted from public/author responses. */
  learnerEvidence?: LearnerRuntimeEvidence;
}

export function toPublishedRuntimeProject(
  project: InteractiveVideoProject,
): PublishedRuntimeProject {
  const {
    creatorId: _creatorId,
    creatorEmail: _creatorEmail,
    ...runtimeProject
  } = project;

  return structuredClone(runtimeProject);
}
