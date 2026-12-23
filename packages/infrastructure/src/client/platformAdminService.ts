import type { LearnerSession } from '../../../domain/src/analytics/learnerAnalytics';
import { loadTimingEnabled, traceLoadStage } from './loadTiming';
import { auth } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';

async function getCurrentToken(forceRefresh = false): Promise<string | undefined> {
  if (auth.currentUser) return auth.currentUser.getIdToken(forceRefresh);
  const restoredUser = await new Promise<import('firebase/auth').User | null>((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => { unsubscribe(); resolve(user); });
    window.setTimeout(() => { unsubscribe(); resolve(null); }, 4000);
  });
  return restoredUser?.getIdToken(forceRefresh);
}

type LessonPage = { lessons: PlatformOverview['publishedLessons']; nextCursor: string | null };
const lessonPages = new Map<string, { expires: number; value?: LessonPage; pending?: Promise<LessonPage> }>();
let lessonCacheUid = '';
let lessonCacheRevision = 0;
export function invalidatePlatformLessons() { lessonCacheRevision++; lessonPages.clear(); }
if (typeof window !== 'undefined') window.addEventListener('vlearn:published-lessons-changed', invalidatePlatformLessons);

export async function fetchPlatformLessons(cursor?: string, refresh = false): Promise<LessonPage> {
  const uid = auth.currentUser?.uid;
  if (!uid) { invalidatePlatformLessons(); throw new Error('Sign in to load published lessons.'); }
  if (uid !== lessonCacheUid) { invalidatePlatformLessons(); lessonCacheUid = uid; }
  if (refresh) invalidatePlatformLessons();
  const key = cursor || '';
  const cached = lessonPages.get(key);
  if (cached?.pending) return cached.pending;
  if (cached?.value && cached.expires > Date.now() && !loadTimingEnabled()) return cached.value;
  const revision = lessonCacheRevision;
  const entry: { expires: number; value?: LessonPage; pending?: Promise<LessonPage> } = { expires: 0 };
  entry.pending = (async () => {
    const path = `/api/platform/lessons${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
    const response = await platformFetch(path);
    const data = await traceLoadStage('lesson summaries JSON decode', () => response.json());
    if (!response.ok) throw new Error(data.message || data.error || 'Unable to load published lessons.');
    if (auth.currentUser?.uid !== uid) throw new Error('Account changed while loading lessons.');
    const value: LessonPage = { lessons: Array.isArray(data.lessons) ? data.lessons : [], nextCursor: typeof data.nextCursor === 'string' ? data.nextCursor : null };
    if (revision === lessonCacheRevision) { entry.value = value; entry.expires = Date.now() + 15_000; }
    return value;
  })().finally(() => {
    entry.pending = undefined;
    if (!entry.value && lessonPages.get(key) === entry) lessonPages.delete(key);
  });
  if (lessonPages.size >= 16) lessonPages.delete(lessonPages.keys().next().value!);
  lessonPages.set(key, entry);
  return entry.pending;
}

export async function platformFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const mutation = !['GET', 'HEAD'].includes(init.method || 'GET');
  if (mutation) invalidatePlatformLessons();
  const request = async (forceRefresh = false) => {
    const token = await traceLoadStage(`${path} token${forceRefresh ? ' refresh' : ''}`, () => getCurrentToken(forceRefresh));
    return traceLoadStage(`${path} request${forceRefresh ? ' retry' : ''}`, () => fetch(path, {
      ...init,
      headers: {
        ...init.headers,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }));
  };

  const response = await request();
  const result = response.status === 401 && auth.currentUser ? await request(true) : response;
  if (mutation) invalidatePlatformLessons();
  return result;
}

export interface PaymentSettingsSummary {
  test: { keyId: string; keySecretConfigured: boolean; webhookConfigured: boolean; creatorPlanId: string; academyPlanId: string };
  live: { keyId: string; keySecretConfigured: boolean; webhookConfigured: boolean; creatorPlanId: string; academyPlanId: string };
  liveEnabled: boolean;
  encryptionReady: boolean;
  updatedAt: number | null;
}

async function paymentResponse<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) throw new Error(body.message || body.error || 'Payment request failed.');
  return body as T;
}

export async function fetchPaymentSettings(): Promise<PaymentSettingsSummary> {
  return paymentResponse(await platformFetch('/api/platform/payments/settings'));
}

export async function updatePaymentSettings(mode: 'test' | 'live', input: Record<string, unknown>): Promise<PaymentSettingsSummary> {
  return paymentResponse(await platformFetch(`/api/platform/payments/settings/${mode}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }));
}

export async function createPaymentTestOrder(): Promise<{ orderId: string; keyId: string; amountPaise: number; currency: string }> {
  return paymentResponse(await platformFetch('/api/platform/payments/test-order', { method: 'POST' }));
}

export async function verifyPaymentTest(input: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }): Promise<{ verified: boolean; message: string }> {
  return paymentResponse(await platformFetch('/api/platform/payments/test-verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }));
}

export interface PlatformOrganizationSummary {
  id: string;
  name: string;
  type: 'higher_ed' | 'tutoring_agency' | 'corporate' | 'individual';
  adminEmail: string;
  allowedDomains: string[];
  createdAt: number;
  updatedAt: number;
  integrations: { ltiConfigured: boolean; webhookConfigured: boolean };
  control: {
    status: 'active' | 'suspended' | 'pending_setup';
    seatLimit: number | null;
    creditBalance: number;
    creditsGranted: number;
    creditsConsumed: number;
    updatedAt: number;
  };
}

const organizationRequests = new Map<string, Promise<PlatformOrganizationSummary[]>>();
export function fetchPlatformOrganizations(): Promise<PlatformOrganizationSummary[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.reject(new Error('Sign in to load organizations.'));
  const pending = organizationRequests.get(uid);
  if (pending) return pending;
  const request = (async () => {
    const response = await platformFetch('/api/platform/organizations');
    const data = await traceLoadStage('organization summaries JSON decode', () => response.json());
    if (auth.currentUser?.uid !== uid) throw new Error('Account changed while loading organizations.');
    if (!response.ok) throw new Error(data.message || data.error || 'Unable to load organizations.');
    return Array.isArray(data.organizations) ? data.organizations as PlatformOrganizationSummary[] : [];
  })().finally(() => organizationRequests.delete(uid));
  organizationRequests.set(uid, request);
  return request;
}

export interface PlatformOverview {
  generatedAt: number;
  summary: {
    organizations: number;
    publishedDeployments: number;
    verifiedLearnerSessions: number;
    organizationsWithLti: number;
    organizationsWithWebhooks: number;
    suspendedOrganizations: number;
  };
  organizations: PlatformOrganizationSummary[];
  publishedLessons: Array<{ projectId?: string; duration?: number; assessmentEnabled?: boolean; noSkipEnabled?: boolean; aiHelpEnabled?: boolean; deploymentId: string; title: string; versionLabel: string; publisherName: string; publisherEmail: string; organizationId: string; visibility: string; publishedAt: number; demo?: { enabled: boolean; landingOrder?: number; description?: string } }>;
  learnerActivity: Array<LearnerSession & {
    sessionId: string; deploymentId: string; projectId: string; organizationId: string; learnerId: string;
    lessonTitle: string; learnerName: string; learnerEmail: string; status: string; score: number;
    scoreFinal?: boolean;
    timeSpentSeconds: number; startedAt: number; completedAt: number; completedAtEstimated?: boolean; lastActivityAt: number;
    checkpointCount?: number; answerCount: number; correctAnswerCount: number;
  }>;
  invitations: Array<{ id: string; type: 'organization' | 'lesson'; email: string; name: string; role: string; organizationId: string; organizationName: string; status: string; createdAt: number; deploymentId?: string }>;
  auditEvents: Array<{
    id: string;
    action: string;
    organizationId: string;
    reason: string;
    createdAt: number;
    source?: 'api_request' | 'application_event';
    eventType?: 'read' | 'write';
    actor: { uid?: string; email: string; role?: string };
    request?: {
      requestId?: string;
      method?: string;
      path?: string;
      statusCode?: number;
      success?: boolean;
      durationMs?: number;
      ip?: string;
      userAgent?: string;
    };
    changes?: Record<string, unknown>;
  }>;
}

export interface PlatformUserSummary {
  uid: string; email: string; displayName: string; accountScope: string; accountRole: import('../../../domain/src/auth/accountAccess').AccountRole;
  passwordChangeRequired?: boolean; welcomeEmailStatus?: string | null;
  orgId: string | null; persona: string; credits: number; status: 'active' | 'suspended'; createdAt: string | null;
}

export type PlatformUserDirectory = { users: PlatformUserSummary[]; organizations: Array<Pick<PlatformOrganizationSummary, 'id' | 'name'>> };
const directoryRequests = new Map<string, Promise<unknown>>();
function directoryRequest<T>(path: string): Promise<T> {
  const uid = auth.currentUser?.uid;
  if (!uid) return Promise.reject(new Error('Sign in to view the user directory.'));
  const key = `${uid}:${path}`;
  const pending = directoryRequests.get(key);
  if (pending) return pending as Promise<T>;
  const request = (async () => {
    const response = await platformFetch(path);
    const data = await traceLoadStage(`${path} JSON decode`, () => response.json());
    if (auth.currentUser?.uid !== uid) throw new Error('Account changed while loading the user directory.');
    if (!response.ok) throw new Error(data.message || data.error || 'Unable to load the user directory.');
    return data as T;
  })().finally(() => directoryRequests.delete(key));
  directoryRequests.set(key, request);
  return request;
}
export function fetchPlatformUserDirectory(): Promise<PlatformUserDirectory> {
  return directoryRequest('/api/platform/user-directory');
}
export async function fetchPlatformInvitations(): Promise<PlatformOverview['invitations']> {
  const data = await directoryRequest<{ invitations: PlatformOverview['invitations'] }>('/api/platform/invitations');
  return data.invitations;
}

export async function revokePlatformInvitation(invitation: PlatformOverview['invitations'][number], reason: string) {
  const response = await platformFetch(`/api/platform/invitations/${invitation.type}/${encodeURIComponent(invitation.id)}/revoke`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({organizationId: invitation.organizationId, reason}),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Unable to revoke this invitation.');
  }
}

export interface PlatformTemplateSummary {
  id: string; title: string; description?: string; thumbnailUrl?: string; duration?: number;
  publishing?: import('../../../domain/src/project/types').ProjectPublishingConfig;
  playbackRestrictions?: import('../../../domain/src/project/types').PlaybackRestrictions;
  aiTutorEnabled?: boolean;
  templateMeta?: { audience?: 'creator' | 'learner'; visibility?: 'platform' | 'organization'; category?: string; promotedAt?: number; promotedByEmail?: string };
  updatedTimestamp?: number;
}

export interface PlatformDemoLesson {
  id: string; deploymentId: string; status: 'draft' | 'published' | 'archived'; title: string; slug: string;
  description: string; category: string; useCase: string; audience: string; durationLabel: string;
  thumbnailUrl: string; seoTitle: string; seoDescription: string; featured: boolean; landingOrder: number;
  createdAt: number; updatedAt: number; publishedAt?: number;
}

export async function fetchPlatformDemos(): Promise<PlatformDemoLesson[]> {
  const response = await platformFetch('/api/platform/demos');
  const data = await response.json().catch(() => ({})) as { demos?: PlatformDemoLesson[]; message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to load platform demos.');
  return Array.isArray(data.demos) ? data.demos : [];
}

export async function createPlatformDemo(input: { deploymentId: string; title: string; slug: string; description: string; category: string; useCase: string; audience: string; durationLabel: string; thumbnailUrl: string; featured: boolean; landingOrder: number; seoTitle: string; seoDescription: string }) {
  const response = await platformFetch('/api/platform/demos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({})) as { demo?: PlatformDemoLesson; message?: string; error?: string };
  if (!response.ok || !data.demo) throw new Error(data.message || data.error || 'Unable to create platform demo.');
  return data.demo;
}

export async function archivePlatformDemo(id: string) {
  const response = await platformFetch(`/api/platform/demos/${encodeURIComponent(id)}/archive`, { method: 'POST' });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to archive platform demo.');
}

export async function deletePlatformDemo(id: string, reason: string) {
  const response = await platformFetch(`/api/platform/demos/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to delete platform demo.');
}

async function platformRequest(path: string, method: 'PATCH', body: Record<string, unknown>) {
  const response = await platformFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || `Platform operation failed (${response.status}).`);
}

export function updatePlatformTenantStatus(organizationId: string, status: 'active' | 'suspended' | 'pending_setup', reason: string) {
  return platformRequest(`/api/platform/organizations/${encodeURIComponent(organizationId)}/status`, 'PATCH', { status, reason });
}

export function updatePlatformTenantEntitlements(organizationId: string, input: { seatLimit?: number | null; creditAdjustment?: number; reason: string }) {
  return platformRequest(`/api/platform/organizations/${encodeURIComponent(organizationId)}/entitlements`, 'PATCH', input);
}

/** Compatibility helper; the user directory is the canonical support creation action. */
export async function addPlatformSupportStaff(input: { email: string; name?: string; reason: string }) {
  const email = input.email.trim().toLowerCase();
  const name = input.name?.trim() || email.split('@')[0];
  const result = await createPlatformUser({ displayName: name, email, accountRole: 'platform_support', orgId: null, reason: input.reason });
  return { ...result, id: result.uid, email, name, role: 'platform_support' as const, status: 'active' as const };
}

export async function fetchPlatformAdminAccess(): Promise<boolean> {
  const response = await platformFetch('/api/platform/access');

  if (!response.ok) {
    return false;
  }

  const data = await response.json().catch(() => ({})) as {
    isPlatformAdmin?: boolean;
  };

  return data.isPlatformAdmin === true;
}

export async function fetchVideoProxyAllowedHosts(): Promise<string[]> {
  const response = await platformFetch('/api/platform/settings/video-proxy');
  const data = await response.json().catch(() => ({})) as { allowedHosts?: string[]; message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to load video proxy hosts.');
  return Array.isArray(data.allowedHosts) ? data.allowedHosts.map(String) : [];
}

export async function updateVideoProxyAllowedHosts(allowedHosts: string[], reason: string): Promise<string[]> {
  const response = await platformFetch('/api/platform/settings/video-proxy', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ allowedHosts, reason }),
  });
  const data = await response.json().catch(() => ({})) as { allowedHosts?: string[]; message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update video proxy hosts.');
  return Array.isArray(data.allowedHosts) ? data.allowedHosts.map(String) : [];
}

export async function fetchPlatformOverview(): Promise<PlatformOverview> {
  const response = await platformFetch('/api/platform/overview');
  const data = await traceLoadStage('overview JSON decode', () => response.json()).catch(() => ({})) as PlatformOverview & { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || `Unable to load platform overview (${response.status}).`);

  const summary: Partial<PlatformOverview['summary']> = data.summary && typeof data.summary === 'object' ? data.summary : {};
  return {
    generatedAt: Number(data.generatedAt) || Date.now(),
    summary: {
      organizations: Number(summary.organizations) || 0,
      publishedDeployments: Number(summary.publishedDeployments) || 0,
      verifiedLearnerSessions: Number(summary.verifiedLearnerSessions) || 0,
      organizationsWithLti: Number(summary.organizationsWithLti) || 0,
      organizationsWithWebhooks: Number(summary.organizationsWithWebhooks) || 0,
      suspendedOrganizations: Number(summary.suspendedOrganizations) || 0,
    },
    organizations: Array.isArray(data.organizations) ? data.organizations.map((organization) => ({
      ...organization,
      control: organization.control || { status: 'active', seatLimit: null, creditBalance: 0, creditsGranted: 0, creditsConsumed: 0, updatedAt: 0 },
    })) : [],
    publishedLessons: Array.isArray(data.publishedLessons) ? data.publishedLessons : [],
    learnerActivity: Array.isArray(data.learnerActivity) ? data.learnerActivity : [],
    invitations: Array.isArray(data.invitations) ? data.invitations : [],
    auditEvents: Array.isArray(data.auditEvents) ? data.auditEvents : [],
  };
}

export async function fetchPlatformUsers(): Promise<PlatformUserSummary[]> {
  const response = await platformFetch('/api/platform/users');
  const data = await response.json().catch(() => ({})) as { users?: PlatformUserSummary[]; message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to load platform users.');
  return Array.isArray(data.users) ? data.users : [];
}

export async function updatePlatformUser(uid: string, input: { accessStatus?: 'active' | 'suspended'; accountRole?: import('../../../domain/src/auth/accountAccess').AccountRole; orgId?: string | null; creditAdjustment?: number; reason: string }) {
  const response = await platformFetch(`/api/platform/users/${encodeURIComponent(uid)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update platform user.');
}

export async function fetchPlatformTemplates(): Promise<PlatformTemplateSummary[]> {
  const response = await platformFetch('/api/platform/templates');
  const data = await response.json().catch(() => ({})) as { templates?: PlatformTemplateSummary[]; message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to load example lessons.');
  return Array.isArray(data.templates) ? data.templates : [];
}

export async function updatePlatformTemplate(id: string, input: { audience?: 'creator' | 'learner'; visibility?: 'platform' | 'organization'; category?: string; reason: string }) {
  const response = await platformFetch(`/api/platform/templates/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update example lesson.');
}

export async function deletePlatformTemplate(id: string, reason: string) {
  const response = await platformFetch(`/api/platform/templates/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to remove example lesson.');
}

async function deletePlatformResource(path: string, reason: string) {
  const response = await platformFetch(path, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to delete this resource.');
}

export const deletePlatformUser = (uid: string, reason: string) => deletePlatformResource(`/api/platform/users/${encodeURIComponent(uid)}`, reason);
export const deletePlatformOrganization = (id: string, reason: string) => deletePlatformResource(`/api/platform/organizations/${encodeURIComponent(id)}`, reason);
export const deletePlatformDeployment = (id: string, reason: string) => deletePlatformResource(`/api/platform/deployments/${encodeURIComponent(id)}`, reason);
export async function updatePlatformDeployment(id: string, input: { title?: string; learnerVisibility?: string; reason: string }) {
  const response = await platformFetch(`/api/platform/deployments/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update published lesson.');
}
export async function updatePlatformDemo(id: string, input: { enabled?: boolean; featured?: boolean; landingOrder?: number; description?: string }) {
  const response = await platformFetch(`/api/platform/demos/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update demo lesson.');
}
export const deletePlatformLearnerSession = (id: string, reason: string) => deletePlatformResource(`/api/platform/learner-sessions/${encodeURIComponent(id)}`, reason);
export const deletePlatformAuditEvent = (id: string, reason: string) => deletePlatformResource(`/api/platform/audit-events/${encodeURIComponent(id)}`, reason);

export interface PlatformBillingAdminData {
  plans: Array<{ id: string; name: string; monthlyAmountPaise: number | null; publishedVideos: number | null; monthlyLearners: number | null; monthlyCredits: number | null }>;
  provider: { razorpayConfigured: boolean; webhookConfigured: boolean; creatorPlanConfigured: boolean; academyPlanConfigured: boolean };
  organizations: Array<{ id: string; name: string; adminEmail: string; planId: string; status: string; currentEnd: number | null }>;
}

export async function fetchPlatformBilling(): Promise<PlatformBillingAdminData> {
  const response = await platformFetch('/api/platform/billing');
  const data = await response.json().catch(() => ({})) as PlatformBillingAdminData & { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to load platform billing.');
  return {
    plans: Array.isArray(data.plans) ? data.plans : [],
    organizations: Array.isArray(data.organizations) ? data.organizations : [],
    provider: {
      razorpayConfigured: Boolean(data.provider?.razorpayConfigured),
      webhookConfigured: Boolean(data.provider?.webhookConfigured),
      creatorPlanConfigured: Boolean(data.provider?.creatorPlanConfigured),
      academyPlanConfigured: Boolean(data.provider?.academyPlanConfigured),
    },
  };
}

export async function updatePlatformPlans(plans: Array<{ id: string; publishedVideos: number; monthlyLearners: number; monthlyCredits: number }>, reason: string) {
  const response = await platformFetch('/api/platform/billing/plans', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plans, reason }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update plan configuration.');
}

export async function overrideOrganizationPlan(organizationId: string, planId: string, reason: string) {
  const response = await platformFetch(`/api/platform/billing/organizations/${encodeURIComponent(organizationId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId, reason }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || 'Unable to update organization subscription.');
}

export async function createPlatformUser(input: { displayName: string; email: string; accountRole: import('../../../domain/src/auth/accountAccess').AccountRole; orgId: string | null; reason: string }) {
  const response = await platformFetch('/api/platform/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Unable to create user.');
  return data as { uid: string; emailSent: boolean };
}

export async function resendPlatformUserWelcome(uid: string) {
  const response = await platformFetch(`/api/platform/users/${encodeURIComponent(uid)}/welcome-email`, { method: 'POST' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Unable to resend welcome email.');
}
