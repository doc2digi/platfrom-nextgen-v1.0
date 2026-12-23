import { auth } from './firebase';
export type AssignmentLearner = { uid: string; name: string; email: string; scope: 'individual' | 'organization'; role: string; organizationId: string | null; organizationName: string | null; status: string };
export type LessonAssignment = { id: string; learnerEmail: string; notificationStatus: string; assignedAt: number };
async function request<T>(deploymentId: string, email?: string, learnerUid?: string): Promise<T> {
  if (!auth.currentUser) throw new Error('Sign in to assign lessons.');
  const response = await fetch(`/api/deployments/${encodeURIComponent(deploymentId)}/assignments`, {
    method: email ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, 'Content-Type': 'application/json' },
    ...(email ? { body: JSON.stringify({ email, learnerUid }) } : {}),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Unable to assign lesson.');
  return body;
}
export const listLessonAssignments = (id: string) => request<{ assignments: LessonAssignment[] }>(id);
export const assignLesson = (id: string, email: string, learnerUid?: string) => request<{ assigned: boolean; notificationStatus: string; message: string }>(id, email, learnerUid);

export async function lookupAssignmentLearner(id: string, email: string): Promise<AssignmentLearner> {
  if (!auth.currentUser) throw new Error('Sign in to find learners.');
  const response = await fetch(`/api/deployments/${encodeURIComponent(id)}/assignments?email=${encodeURIComponent(email)}`, { headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || 'Unable to find learner.');
  return body.learner;
}
