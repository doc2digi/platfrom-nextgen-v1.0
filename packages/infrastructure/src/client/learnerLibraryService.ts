import { aiAppCheckHeaders } from './aiAppCheck';
import { auth } from './firebase';
import { handoffLesson } from './lessonOpening';
import { preloadLessonPlayer } from './lessonPlayerPreload';
import { traceLoadStage } from './loadTiming';
import type { PublishedDeployment } from '../../../domain/src/deployment';

export type LearnerLibraryLesson = {
  deploymentId: string; title: string; versionLabel: string; description: string; thumbnailUrl: string; durationSeconds: number;
  exampleLesson?: boolean; assigned?: boolean; invited?: boolean; invitationPending?: boolean; projectId?: string; watchPercent?: number;
  assignedByName?: string; assignedAt?: number;
  publisherName?: string;
  assessmentEnabled?: boolean; noSkipEnabled?: boolean; aiHelpEnabled?: boolean;
  visibility: 'invite_only' | 'free_platform' | 'organization'; sessionId?: string; status?: string; score?: number; timeSpentSeconds?: number; lastActivityAt?: number;
};
export type LearnerLibrary = { enrolled: LearnerLibraryLesson[]; discoverable: LearnerLibraryLesson[] };
export type LearnerInteractionEvent = {
  revision?: import('../../../domain/src/project/checkpointRevision').CheckpointRevision;
  id: string; event: 'presented' | 'completed'; interactionId: string; interactionType?: string; mediaTime?: number;
  recordedAt: number; attemptNumber?: number; answerSeconds?: number; correct?: boolean; score?: number; projectId?: string;
};

async function headers() {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to access your learning library.');
  return { Authorization: `Bearer ${await user.getIdToken()}`, Accept: 'application/json' };
}

async function responseJson<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) throw new Error(body.message || body.error || `Request failed (${response.status}).`);
  return body as T;
}

const libraryRequests = new Map<string, Promise<LearnerLibrary>>();
export function getLearnerLibrary({ personalOnly = false, catalog = false }: { personalOnly?: boolean; catalog?: boolean } = {}): Promise<LearnerLibrary> {
  const user = auth.currentUser;
  if (!user) return Promise.reject(new Error('Sign in to access your learning library.'));
  const view = catalog ? '?view=catalog' : personalOnly ? '?view=personal' : '';
  const key = JSON.stringify([user.uid, view]);
  const pending = libraryRequests.get(key);
  if (pending) return pending;
  const request = (async () => {
    const result = await traceLoadStage('learner_library', async () => responseJson<LearnerLibrary>(await fetch(`/api/learner/library${view}`, { headers: await headers() })));
    if (auth.currentUser?.uid !== user.uid) throw new Error('Your account changed. Reload your lessons.');
    return result;
  })();
  libraryRequests.set(key, request);
  void request.finally(() => { if (libraryRequests.get(key) === request) libraryRequests.delete(key); }).catch(() => {});
  return request;
}

const openingRequests = new Map<string, Promise<{ sessionId: string; deploymentId: string }>>();
export function startLibraryLesson(deploymentId: string): Promise<{ sessionId: string; deploymentId: string }> {
  const user = auth.currentUser;
  if (!user) return Promise.reject(new Error('Sign in to open this lesson.'));
  const key = JSON.stringify([user.uid, deploymentId]);
  const pending = openingRequests.get(key);
  if (pending) return pending;
  void preloadLessonPlayer();
  const opening = (async () => {
    const token = await traceLoadStage('lesson_open_token', () => user.getIdToken());
    if (auth.currentUser?.uid !== user.uid) throw new Error('Your account changed. Open the lesson again.');
    const response = await traceLoadStage('lesson_open_request', () => fetch(`/api/learner/library/${encodeURIComponent(deploymentId)}/start`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }));
    const result = await traceLoadStage('lesson_open_decode', () => responseJson<{ sessionId: string; deploymentId: string; deployment?: PublishedDeployment }>(response));
    if (auth.currentUser?.uid !== user.uid) throw new Error('Your account changed. Open the lesson again.');
    if (result.deploymentId !== deploymentId || !result.sessionId || result.deployment && result.deployment.id !== deploymentId) throw new Error('Unable to confirm this lesson. Please try again.');
    if (result.deployment) handoffLesson(user.uid, result.sessionId, deploymentId, result.deployment);
    return { sessionId: result.sessionId, deploymentId: result.deploymentId };
  })();
  openingRequests.set(key, opening);
  void opening.finally(() => { if (openingRequests.get(key) === opening) openingRequests.delete(key); }).catch(() => {});
  return opening;
}

export async function getLearnerInteractionEvents(deploymentId: string): Promise<LearnerInteractionEvent[]> {
  if (!deploymentId.trim()) throw new Error('Select a lesson before loading activity.');
  const uid = auth.currentUser?.uid;
  const result = await responseJson<{ events: LearnerInteractionEvent[] }>(await fetch(`/api/learner/interaction-events?deploymentId=${encodeURIComponent(deploymentId)}`, { headers: await headers() }));
  if (auth.currentUser?.uid !== uid) throw new Error('Your account changed. Reload your activity.');
  return Array.isArray(result.events) ? result.events : [];
}


export async function generateLearnerSummary(deploymentId: string) {
  const response = await fetch('/api/learner/ai-summary', {
    method: 'POST',
    headers: {...(await headers()), ...(await aiAppCheckHeaders()), 'Content-Type': 'application/json'},
    body: JSON.stringify({deploymentId}),
  });
  return responseJson<{summary: string}>(response);
}

export async function getSavedLearnerSummary(deploymentId: string) {
  const response = await fetch(`/api/learner/ai-summary?deploymentId=${encodeURIComponent(deploymentId)}`, { headers: await headers() });
  return responseJson<{summary: string | null}>(response);
}
