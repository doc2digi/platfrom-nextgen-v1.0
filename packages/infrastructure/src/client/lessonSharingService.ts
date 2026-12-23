import { auth } from './firebase';

async function request<T>(id: string, path: string, body: unknown): Promise<T> {
  if (!auth.currentUser) throw new Error('Sign in to share lessons.');
  const response = await fetch(`/api/deployments/${encodeURIComponent(id)}/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to share lesson.');
  if (path === 'sharing') window.dispatchEvent(new Event('vlearn:published-lessons-changed'));
  return data;
}
export const updateLessonSharing = (id: string, visibility: 'free_platform' | 'invite_only') => request<{ visibility: string }>(id, 'sharing', { visibility });
export const inviteLessonRecipients = (id: string, emails: string[], days: number) => request<{ results: Array<{ email: string; status: string }> }>(id, 'invites', { recipients: emails.map(email => ({ email })), expiresAt: Date.now() + days * 86400_000 });
