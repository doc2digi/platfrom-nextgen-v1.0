import { auth } from './firebase';
import type { PublishedDeployment } from '../../../domain/src/deployment';
async function read<T>(response: Response): Promise<T> { const value = await response.json(); if (!response.ok) throw Object.assign(new Error(value.message || 'Unable to open the lesson.'), { status: response.status }); return value as T; }
export const publicGuestKey = (id: string) => `vlearn_guest_session_${id}`;
export type PublicLessonSummary = { id: string; title: string; description: string; thumbnailUrl: string; durationSeconds: number; author: string };
export async function listPublicLessons(after?: string) {
  return read<{ lessons: PublicLessonSummary[]; next: string | null }>(await fetch(
    '/api/public-lessons' + (after ? '?after=' + encodeURIComponent(after) : ''),
  ));
}
type GuestStart = { sessionId: string; deployment: PublishedDeployment; expiresAt: number };
// Serialize first starts so all requests use the HttpOnly cookie set by the
// preceding response, including starts for different lessons in the same page.
let guestStartQueue: Promise<unknown> = Promise.resolve();
const pendingGuestStarts = new Map<string, Promise<GuestStart>>();
export function startPublicGuestLesson(deploymentId: string, humanToken?: string | null) {
  const pending = pendingGuestStarts.get(deploymentId);
  if (pending) return pending;
  const request = guestStartQueue.then(async () => read<GuestStart>(await fetch(`/api/public-lessons/${encodeURIComponent(deploymentId)}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ humanToken }) })));
  pendingGuestStarts.set(deploymentId, request);
  guestStartQueue = request.catch(() => undefined);
  void request.finally(() => { if (pendingGuestStarts.get(deploymentId) === request) pendingGuestStarts.delete(deploymentId); }).catch(() => undefined);
  return request;
}
export async function upgradePublicGuest(sessionId: string) { const user = auth.currentUser; if (!user) throw new Error('Sign in to save your progress.'); return read<{ sessionId: string; deploymentId: string }>(await fetch(`/api/public-learner-sessions/${encodeURIComponent(sessionId)}/upgrade`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: '{}' })); }
