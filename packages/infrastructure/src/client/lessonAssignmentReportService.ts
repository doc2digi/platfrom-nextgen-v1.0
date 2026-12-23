import { auth } from './firebase';
export type AssignmentRosterEntry = { uid: string; email: string; name: string; assignedBy: string; assignedAt: number; status: 'assigned' | 'invited' };
export type AssignmentReportLesson = { deploymentId: string; projectId: string; title: string; versionLabel: string; status: string; creatorUid: string; creatorName: string; organizationId: string; organizationName?: string; assignedCount: number; invitedCount: number; learners: AssignmentRosterEntry[] };
export type AssignmentReport = { scope: 'creator' | 'organization' | 'platform'; lessons: AssignmentReportLesson[] };
export async function fetchLessonAssignmentReport(): Promise<AssignmentReport> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to view assignments.');
  const response = await fetch('/api/lesson-assignment-report', { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
  const data = await response.json();
  if (auth.currentUser?.uid !== user.uid) throw new Error('Your account changed. Reload the assignments.');
  if (!response.ok) throw new Error(data.message || 'Unable to load assignments.');
  return data;
}
