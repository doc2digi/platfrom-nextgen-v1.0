import { aiAppCheckHeaders } from './aiAppCheck';
import { auth } from './firebase';

export interface CreatorPublishedLesson {
  deploymentId: string; projectId: string; title: string; versionLabel: string;
  publisherName: string; organizationId: string | null; visibility: string;
  duration?: number; noSkipEnabled?: boolean; aiHelpEnabled?: boolean;
  publishedAt: number; assessmentEnabled: boolean; canManage: boolean; canShare?: boolean;
}

export async function listCreatorPublishedLessons(): Promise<CreatorPublishedLesson[]> {
  const response = await fetch('/api/creator/published-lessons', { headers: await getAuthHeaders() });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()).lessons || [];
}

export async function deletePublishedLesson(deploymentId: string, reason: string): Promise<void> {
  const response = await fetch(`/api/deployments/${encodeURIComponent(deploymentId)}`, { method: 'DELETE', headers: await getAuthHeaders(), body: JSON.stringify({ reason }) });
  if (!response.ok) throw new Error(await readError(response));
  window.dispatchEvent(new Event('vlearn:published-lessons-changed'));
}
import type { AuthorDeploymentSummary, CreateDeploymentInput, PublishedDeployment } from '../../../domain/src/deployment';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to publish a deployment.');
  }

  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function readError(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return body?.message || body?.error || `Request failed (${response.status}).`;
  } catch {
    return `Request failed (${response.status}).`;
  }
}

export async function createPublishedDeployment(
  input: CreateDeploymentInput,
): Promise<PublishedDeployment> {
  const response = await fetch('/api/deployments', {
    method: 'POST',
    headers: await getAuthHeaders(),
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  window.dispatchEvent(new Event('vlearn:published-lessons-changed'));
  return response.json() as Promise<PublishedDeployment>;
}

export async function getPublishedDeployment(
  deploymentId: string,
  learnerSessionId: string,
): Promise<PublishedDeployment> {
  const current = auth.currentUser;
  if (!current) throw new Error('Sign in to open this lesson.');
  const token = await current.getIdToken();
  const response = await fetch(
    `/api/deployments/${encodeURIComponent(deploymentId)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Learner-Session-Id': learnerSessionId },
    },
  );

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return response.json() as Promise<PublishedDeployment>;
}

export async function listDemoDeployments(): Promise<PublishedDeployment[]> {
  const response = await fetch('/api/demo-deployments', { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(await readError(response));
  return ((await response.json()) as { deployments?: PublishedDeployment[] }).deployments ?? [];
}

export async function startDemoSession(deploymentId: string): Promise<{ sessionId: string; deployment: PublishedDeployment; expiresAt: number }> {
  const response = await fetch(`/api/demo-deployments/${encodeURIComponent(deploymentId)}/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await aiAppCheckHeaders()) }, body: JSON.stringify({ deviceType: /Mobi/i.test(navigator.userAgent) ? 'mobile' : 'desktop' }) });
  if (!response.ok) throw new Error(await readError(response));
  return response.json() as Promise<{ sessionId: string; deployment: PublishedDeployment; expiresAt: number }>;
}

export async function listProjectDeployments(
  projectId: string,
): Promise<AuthorDeploymentSummary[]> {
  const response = await fetch(
    `/api/deployments?projectId=${encodeURIComponent(projectId)}`,
    {
      method: 'GET',
      headers: await getAuthHeaders(),
    },
  );

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const body = (await response.json()) as {
    deployments?: AuthorDeploymentSummary[];
  };

  return body.deployments ?? [];
}

export async function archivePublishedDeployment(
  deploymentId: string,
): Promise<void> {
  const response = await fetch(
    `/api/deployments/${encodeURIComponent(deploymentId)}/archive`,
    {
      method: 'POST',
      headers: await getAuthHeaders(),
    },
  );

  if (!response.ok) {
    throw new Error(await readError(response));
  }
  window.dispatchEvent(new Event('vlearn:published-lessons-changed'));
}

/** Mint a reusable capability scoped to one immutable SCORM publication. */
export async function getScormRuntimeUrl(deploymentId: string): Promise<string> {
  const response = await fetch(`/api/scorm/deployments/${encodeURIComponent(deploymentId)}/access`, { method: 'POST', headers: await getAuthHeaders() });
  if (!response.ok) throw new Error(await readError(response));
  const { token } = await response.json();
  return `${window.location.origin}/embed/${encodeURIComponent(deploymentId)}#scorm=${encodeURIComponent(token)}`;
}
