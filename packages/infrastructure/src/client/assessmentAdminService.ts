import { auth } from './firebase';
import { traceLoadStage } from './loadTiming';

export interface AdminAssessmentAttempt {
  attemptId: string; learnerName: string; learnerEmail: string; lessonTitle: string;
  startedAt: number; submittedAt: number; durationSeconds: number | null; score: number;
  passed: boolean; expired: boolean; passingScorePercent: number;
  questionResults: Array<{ questionId: string; question: string; response: unknown; expectedAnswer: unknown; correct: boolean }>;
  certificate: null | { certificateId: string; issuedAt: number; verificationCode: string };
}

export type AssessmentSummary = Omit<AdminAssessmentAttempt, 'questionResults'>;
export type AssessmentPage = { attempts: AssessmentSummary[]; nextCursor: string | null };
const pending = new Map<string, Promise<any>>();
async function assessmentRequest<T>(path: string, scopeKey = ''): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to view assessment records.');
  const key = `${user.uid}:${scopeKey}:${path}`;
  if (pending.has(key)) return pending.get(key)!;
  const request = (async () => {
    const token = await traceLoadStage('assessment token', () => user.getIdToken());
    let response = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) {
      const refreshed = await user.getIdToken(true);
      response = await fetch(path, { headers: { Authorization: `Bearer ${refreshed}` } });
    }
    const data = await traceLoadStage('assessment JSON decode', () => response.json().catch(() => ({})));
    if (auth.currentUser?.uid !== user.uid) throw new Error('Account changed while loading assessment records.');
    if (!response.ok) throw new Error(data.message || data.error || 'Unable to load assessment records.');
    return data as T;
  })().finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

export function fetchAssessmentSummaryPage(cursor?: string, scopeKey = ''): Promise<AssessmentPage> {
  return assessmentRequest(`/api/admin/assessment-summaries${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, scopeKey);
}
export async function fetchAssessmentAttemptDetail(id: string, scopeKey = ''): Promise<AdminAssessmentAttempt> {
  const data = await assessmentRequest<{ attempt: AdminAssessmentAttempt }>(`/api/admin/assessment-attempts/${encodeURIComponent(id)}`, scopeKey);
  return data.attempt;
}

export async function fetchAdminAssessmentAttempts(): Promise<AdminAssessmentAttempt[]> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to view assessment records.');
  const response = await fetch('/api/admin/assessment-attempts', { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => ({})) as { attempts?: AdminAssessmentAttempt[]; error?: string };
  if (!response.ok) throw new Error(data.error || 'Unable to load assessment records.');
  return data.attempts || [];
}
