import { ensureProductIdentity } from './productIdentity';
import type { PublishedVideoManifest } from '../../../domain/src/publishing';
import { platformLearnerProgress } from './platformLearnerProgress';
import { decodeLessonCursor, platformLessonSummaries, PLATFORM_LESSON_FIELDS } from './platformLessonSummaries';
import { timeStage } from './requestTiming';
import { platformOrganizationSummaries } from './platformOrganizationSummaries';
import { platformUserDirectory, platformActiveInvitations, platformUserSummaries } from './platformUserDirectory';
import type { Express, Response } from 'express';
import { deleteWhere } from './publishedLessonDeletion';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { sendCreatedUserWelcome } from './accountWelcome';
import { adjustCredits } from './credits';
import { configuredPlans } from './entitlements';
import { paymentConfig, paymentSettingsSummary, savePaymentSettings } from './paymentCredentials';
import { consumeSharedRateLimit } from './aiSharedStore';
import { publishedExampleForProject } from './exampleLessons';

const ORGANIZATIONS = 'organizations';
const DEPLOYMENTS = 'publishedVideoDeployments';
const DEMO_LESSONS = 'platformDemoLessons';
const LEARNER_SESSIONS = 'publishedVideoLearnerSessions';
const TENANT_CONTROLS = 'platformTenantControls';
const CREDIT_LEDGER = 'platformTenantCreditLedger';
const AUDIT_EVENTS = 'platformAuditEvents';
const INVITES = 'publishedVideoInvites';
const INVITE_ACTIVITIES = 'publishedVideoInviteActivities';
const LEARNER_ATTEMPTS = 'publishedVideoLearnerAttempts';
const ASSESSMENT_ATTEMPTS = 'certificationAssessmentAttempts';
const CERTIFICATES = 'issuedCertificates';
type TenantStatus = 'active' | 'suspended' | 'pending_setup';

interface TenantControl {
  organizationId: string;
  status: TenantStatus;
  seatLimit: number | null;
  creditBalance: number;
  creditsGranted: number;
  creditsConsumed: number;
  updatedAt: number;
  updatedBy: { uid: string; email: string };
}

function hasPlatformAccess(email?: string): boolean {
  const allowed = String(process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && allowed.includes(email.toLowerCase()));
}

async function isProtectedPlatformAdmin(uid: string, profile: Record<string, unknown>): Promise<boolean> {
  if (profile.accountRole === 'platform_admin' || hasPlatformAccess(String(profile.email || ''))) return true;
  try {
    const authUser = await adminAuth.getUser(uid);
    return authUser.customClaims?.role === 'platform_admin' || hasPlatformAccess(authUser.email);
  } catch (error: any) {
    if (error?.code === 'auth/user-not-found') return false;
    throw error;
  }
}

function requirePlatformAccess(req: AuthenticatedRequest, res: Response): boolean {
  if (req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)) return true;
  res.status(403).json({ error: 'PLATFORM_ACCESS_DENIED', message: 'This account is not configured as a platform administrator.' });
  return false;
}

const USER_ROLES = ['platform_admin', 'platform_support', 'organization_admin', 'organization_creator', 'organization_support', 'organization_learner', 'individual_creator', 'individual_learner'];

async function assignUserAccess(uid: string, profile: Record<string, any>, role: string, orgId: string | null, accessStatus: string) {
  if (!USER_ROLES.includes(role) || (role.startsWith('organization_') ? !orgId : Boolean(orgId))) throw new Error('Choose an organization for organization roles only.');
  const authUser = await adminAuth.getUser(uid);
  const persona = role.endsWith('_learner') ? 'student' : 'educator';
  const claims = { ...authUser.customClaims, role, persona };
  await adminAuth.setCustomUserClaims(uid, claims);
  try {
    await adminFirestore.runTransaction(async transaction => {
      const organizationIds = [...new Set([profile.orgId, orgId].filter(Boolean))] as string[];
      const memberships = [];
      for (const id of organizationIds) {
        const organizationRef = adminFirestore.collection(ORGANIZATIONS).doc(id);
        const organization = await transaction.get(organizationRef);
        const members = await transaction.get(organizationRef.collection('members'));
        const control = await transaction.get(adminFirestore.collection(TENANT_CONTROLS).doc(id));
        const matches = members.docs.filter(doc => String(doc.data().email || '').toLowerCase() === String(authUser.email || profile.email).toLowerCase());
        if (id === orgId) {
          if (!organization.exists || organization.data()?.archivedAt) throw new Error('Organization was not found.');
          if (control.data()?.status === 'suspended') throw new Error('This organization is suspended.');
          const occupied = members.docs.filter(doc => !matches.some(match => match.id === doc.id) && ['active', 'invited'].includes(doc.data().status)).length;
          const limit = control.data()?.seatLimit;
          if (accessStatus === 'active' && typeof limit === 'number' && occupied >= limit) throw new Error('This organization has reached its seat limit.');
        }
        memberships.push({ id, organizationRef, matches });
      }
      for (const { id, organizationRef, matches } of memberships) {
        for (const member of matches) transaction.delete(member.ref);
        if (id !== orgId) transaction.delete(organizationRef.collection('memberAccess').doc(uid));
        else {
          const memberId = matches[0]?.id || `member-${uid}`;
          transaction.set(organizationRef.collection('members').doc(memberId), { id: memberId, orgId, email: authUser.email || profile.email, name: authUser.displayName || profile.displayName, role, status: accessStatus, joinedAt: matches[0]?.data().joinedAt || Date.now() });
          transaction.set(organizationRef.collection('memberAccess').doc(uid), { uid, orgId, status: accessStatus, updatedAt: Date.now() });
        }
      }
      transaction.set(adminFirestore.collection('users').doc(uid), { ...profile, accountRole: role, accountScope: role.split('_')[0], orgId, persona, accessStatus }, { merge: true });
    });
  } catch (error) {
    await adminAuth.setCustomUserClaims(uid, authUser.customClaims || {});
    throw error;
  }
}

function safeStatus(value: unknown): TenantStatus | null {
  return ['active', 'suspended', 'pending_setup'].includes(String(value)) ? value as TenantStatus : null;
}

function safeReason(value: unknown): string {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 500);
}

function safeSlug(value: unknown): string {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
}

function demoMetadata(body: Record<string, unknown>) {
  const title = String(body.title || '').trim().replace(/\s+/g, ' ').slice(0, 160);
  const slug = safeSlug(body.slug || title);
  if (!title || !slug) return null;
  return {
    title, slug,
    description: String(body.description || '').trim().slice(0, 500),
    category: String(body.category || '').trim().slice(0, 80),
    useCase: String(body.useCase || '').trim().slice(0, 100),
    audience: String(body.audience || '').trim().slice(0, 120),
    durationLabel: String(body.durationLabel || '').trim().slice(0, 40),
    thumbnailUrl: String(body.thumbnailUrl || '').trim().slice(0, 500),
    seoTitle: String(body.seoTitle || '').trim().slice(0, 160),
    seoDescription: String(body.seoDescription || '').trim().slice(0, 320),
    featured: Boolean(body.featured),
    landingOrder: Math.max(0, Math.min(9999, Number(body.landingOrder) || 999)),
  };
}

function normalizeVideoProxyHosts(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const hosts = value.map((host) => String(host).trim().toLowerCase()).filter(Boolean);
  const valid = /^(?:\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (hosts.some((host) => !valid.test(host))) return null;
  return [...new Set(hosts)];
}

function auditEvent(input: {
  action: string;
  organizationId: string;
  actor: { uid: string; email: string };
  reason: string;
  changes: Record<string, unknown>;
  createdAt: number;
}) {
  return {
    id: `aud_${randomUUID().replaceAll('-', '')}`,
    source: 'application_event' as const,
    eventType: 'write' as const,
    ...input,
  };
}

async function recordDeletion(req: AuthenticatedRequest, action: string, organizationId: string, reason: string, changes: Record<string, unknown>) {
  const event = auditEvent({ action, organizationId, actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes, createdAt: Date.now() });
  await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
}

export function registerPlatformRoutes(app: Express) {
  app.use('/api/platform', authenticateServerUser);

  app.get('/api/platform/payments/settings', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    try { return res.json(await paymentSettingsSummary()); }
    catch { return res.status(500).json({ error: 'PAYMENT_SETTINGS_UNAVAILABLE' }); }
  });

  app.patch('/api/platform/payments/settings/:mode', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const mode = req.params.mode;
    if (mode !== 'test' && mode !== 'live') return res.status(400).json({ error: 'INVALID_PAYMENT_MODE' });
    try {
      const summary = await savePaymentSettings(mode, req.body || {}, { uid: req.user!.uid, email: req.user!.email });
      await adminFirestore.collection(AUDIT_EVENTS).doc(`payment_${randomUUID()}`).set({ action: 'payment.credentials.updated', actor: { uid: req.user!.uid, email: req.user!.email || '' }, changes: { mode, liveEnabled: summary.liveEnabled, keyId: summary[mode].keyId }, createdAt: Date.now() });
      return res.json(summary);
    } catch (error: any) { return res.status(400).json({ error: error?.message || 'PAYMENT_SETTINGS_UPDATE_FAILED' }); }
  });

  app.post('/api/platform/payments/test-order', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    try {
      if (!await consumeSharedRateLimit(`payment-test:${req.user!.uid}`, 5, 60 * 60 * 1000)) return res.status(429).json({ error: 'PAYMENT_TEST_RATE_LIMITED' });
      const { keyId, keySecret } = await paymentConfig('test');
      if (!keyId.startsWith('rzp_test_') || !keySecret) return res.status(400).json({ error: 'TEST_CREDENTIALS_REQUIRED' });
      const response = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: 100, currency: 'INR', receipt: `test_${randomUUID().slice(0, 20)}`, notes: { purpose: 'platform_admin_test', actorUid: req.user!.uid } }) });
      const result = await response.json().catch(() => ({})) as any;
      if (!response.ok || !result.id) return res.status(502).json({ error: 'RAZORPAY_TEST_ORDER_FAILED', message: String(result.error?.description || 'Razorpay rejected the test order.') });
      await adminFirestore.collection('platformPaymentTests').doc(String(result.id)).create({ userId: req.user!.uid, status: 'created', amountPaise: 100, createdAt: Date.now() });
      return res.status(201).json({ orderId: String(result.id), keyId, amountPaise: 100, currency: 'INR' });
    } catch (error: any) { return res.status(503).json({ error: 'PAYMENT_TEST_UNAVAILABLE', message: error?.message || 'Unable to create a test order.' }); }
  });

  app.post('/api/platform/payments/test-verify', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const orderId = String(req.body?.razorpay_order_id || '');
    const paymentId = String(req.body?.razorpay_payment_id || '');
    const signature = String(req.body?.razorpay_signature || '');
    if (!/^order_[\w-]+$/.test(orderId) || !/^pay_[\w-]+$/.test(paymentId) || !/^[a-f\d]{64}$/i.test(signature)) return res.status(400).json({ error: 'INVALID_PAYMENT_RESPONSE' });
    try {
      const orderRef = adminFirestore.collection('platformPaymentTests').doc(orderId);
      const order = await orderRef.get();
      if (!order.exists || order.data()?.userId !== req.user!.uid) return res.status(404).json({ error: 'TEST_ORDER_NOT_FOUND' });
      const { keySecret } = await paymentConfig('test');
      const expected = createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
      if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))) return res.status(400).json({ error: 'INVALID_PAYMENT_SIGNATURE' });
      await orderRef.set({ status: 'verified', paymentId, verifiedAt: Date.now() }, { merge: true });
      return res.json({ verified: true, message: 'Razorpay test payment verified. No real charge or credits were created.' });
    } catch { return res.status(500).json({ error: 'PAYMENT_TEST_VERIFICATION_FAILED' }); }
  });

  app.get('/api/platform/access', async (req: AuthenticatedRequest, res: Response) => {
    const isPlatformAdmin = Boolean(req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email));
    // Profile hydration/creation is handled by AuthProvider after this
    // boolean check. Keeping this endpoint read-only removes a write/read
    // round trip from every platform-admin startup.
    return res.json({ isPlatformAdmin });
  });

  app.get('/api/platform/settings/video-proxy', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const settings = await adminFirestore.collection('platformSettings').doc('videoProxy').get();
    return res.json({ allowedHosts: Array.isArray(settings.data()?.allowedHosts) ? settings.data()!.allowedHosts.map(String) : [] });
  });

  app.patch('/api/platform/deployments/:deploymentId/demo', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    return res.status(410).json({ error: 'DEMO_WORKFLOW_REQUIRED', message: 'Create or manage demos from the Platform Demo Lessons page.' });
  });

  app.get('/api/platform/demos', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const snapshot = await adminFirestore.collection(DEMO_LESSONS).orderBy('updatedAt', 'desc').get();
    return res.json({ demos: snapshot.docs.map((item) => ({ id: item.id, ...item.data() })) });
  });

  app.post('/api/platform/demos', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const deploymentId = String(req.body?.deploymentId || '').trim();
    const metadata = demoMetadata(req.body || {});
    if (!deploymentId || !metadata) return res.status(400).json({ error: 'INVALID_DEMO', message: 'A published platform lesson, title, and valid slug are required.' });
    const deploymentRef = adminFirestore.collection(DEPLOYMENTS).doc(deploymentId);
    const deploymentSnap = await deploymentRef.get();
    const deployment = deploymentSnap.data() as { status?: string; ownerUid?: string; manifest?: { project?: { title?: string } } } | undefined;
    if (!deploymentSnap.exists || deployment?.status !== 'published') return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
    const owner = await adminFirestore.collection('users').doc(String(deployment.ownerUid || '')).get();
    if (owner.data()?.accountScope !== 'platform' && owner.data()?.accountRole !== 'platform_admin') return res.status(403).json({ error: 'PLATFORM_DEMO_ONLY', message: 'Only platform-owned lessons can become platform demos.' });
    const existingSlug = await adminFirestore.collection(DEMO_LESSONS).where('slug', '==', metadata.slug).limit(1).get();
    if (!existingSlug.empty) return res.status(409).json({ error: 'DEMO_SLUG_EXISTS', message: 'That demo URL slug is already in use.' });
    const now = Date.now();
    const id = `demo_${randomUUID().replaceAll('-', '')}`;
    const record = { id, deploymentId, status: 'published', ...metadata, createdAt: now, updatedAt: now, publishedAt: now, createdBy: { uid: req.user!.uid, email: req.user!.email || '' } };
    const batch = adminFirestore.batch();
    if (metadata.featured) {
      const featured = await adminFirestore.collection(DEMO_LESSONS).where('featured', '==', true).get();
      featured.docs.forEach((item) => batch.set(item.ref, { featured: false, updatedAt: now }, { merge: true }));
    }
    batch.set(adminFirestore.collection(DEMO_LESSONS).doc(id), record);
    batch.set(adminFirestore.collection(AUDIT_EVENTS).doc(`aud_${randomUUID().replaceAll('-', '')}`), auditEvent({ action: 'demo.created', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason: 'Created platform demo lesson', changes: { demoId: id, deploymentId, slug: metadata.slug }, createdAt: now }));
    await batch.commit();
    return res.status(201).json({ demo: record });
  });

  app.patch('/api/platform/demos/:demoId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const ref = adminFirestore.collection(DEMO_LESSONS).doc(req.params.demoId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });
    const metadata = demoMetadata({ ...(snap.data() || {}), ...(req.body || {}) });
    if (!metadata) return res.status(400).json({ error: 'INVALID_DEMO' });
    const now = Date.now();
    if (metadata.featured) {
      const featured = await adminFirestore.collection(DEMO_LESSONS).where('featured', '==', true).get();
      const batch = adminFirestore.batch();
      featured.docs.filter((item) => item.id !== req.params.demoId).forEach((item) => batch.set(item.ref, { featured: false, updatedAt: now }, { merge: true }));
      await batch.commit();
    }
    await ref.set({ ...metadata, updatedAt: now }, { merge: true });
    return res.json({ demo: { id: req.params.demoId, ...snap.data(), ...metadata, updatedAt: now } });
  });

  app.post('/api/platform/demos/:demoId/archive', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const ref = adminFirestore.collection(DEMO_LESSONS).doc(req.params.demoId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });
    const now = Date.now();
    await ref.set({ status: 'archived', updatedAt: now }, { merge: true });
    return res.json({ ok: true });
  });

  app.delete('/api/platform/demos/:demoId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const reason = safeReason(req.body?.reason);
    if (!reason) return res.status(400).json({ error: 'DELETE_REASON_REQUIRED', message: 'Provide a reason before deleting a demo lesson.' });
    const ref = adminFirestore.collection(DEMO_LESSONS).doc(req.params.demoId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });
    const demo = snap.data() || {};
    const event = auditEvent({ action: 'demo.deleted', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { demoId: req.params.demoId, deploymentId: demo.deploymentId, slug: demo.slug, title: demo.title }, createdAt: Date.now() });
    const batch = adminFirestore.batch();
    batch.delete(ref);
    batch.set(adminFirestore.collection(AUDIT_EVENTS).doc(event.id), event);
    await batch.commit();
    return res.json({ ok: true });
  });

  app.patch('/api/platform/settings/video-proxy', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const allowedHosts = normalizeVideoProxyHosts(req.body?.allowedHosts);
    const reason = safeReason(req.body?.reason);
    if (!allowedHosts || !reason) return res.status(400).json({ error: 'INVALID_VIDEO_PROXY_SETTINGS', message: 'Provide valid host names and a reason.' });
    const actor = { uid: req.user!.uid, email: req.user!.email || '' };
    const now = Date.now();
    await adminFirestore.collection('platformSettings').doc('videoProxy').set({ allowedHosts, updatedAt: now, updatedBy: actor }, { merge: true });
    const event = auditEvent({ action: 'platform.video_proxy_hosts.updated', organizationId: 'platform', actor, reason, changes: { allowedHosts }, createdAt: now });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true, allowedHosts });
  });

  // Compatibility route: support accounts use the same audited identity and
  // welcome-email provisioning as the platform user directory.
  app.post('/api/platform/support-staff', (req: AuthenticatedRequest, res: Response) => createPlatformAccount(req, res, true));

  app.get('/api/platform/lessons', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try { return res.json(await platformLessonSummaries(decodeLessonCursor(req.query.cursor))); }
    catch (error) {
      if (error instanceof Error && error.message === 'INVALID_LESSON_CURSOR') return res.status(400).json({ error: error.message });
      console.error('Platform lesson summaries failed:', error);
      return res.status(500).json({ error: 'LESSON_SUMMARIES_FAILED', message: 'Unable to load published lessons.' });
    }
  });

  app.get('/api/platform/organizations', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try { return res.json({ organizations: await platformOrganizationSummaries() }); }
    catch { return res.status(500).json({ error: 'PLATFORM_ORGANIZATIONS_FAILED', message: 'Unable to load organizations.' }); }
  });

  app.get('/api/platform/overview', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;

    try {
      const [organizationSnapshot, deploymentSnapshot, learnerSessionSnapshot, controlsSnapshot, auditSnapshot] = await Promise.all([
        timeStage('overview_organizations', () => adminFirestore.collection(ORGANIZATIONS).orderBy('createdAt', 'desc').limit(200).get()),
        timeStage('overview_deployments', () => adminFirestore.collection(DEPLOYMENTS).where('status', '==', 'published').select(...PLATFORM_LESSON_FIELDS, 'projectId', 'manifest').get()),
        timeStage('overview_sessions', () => adminFirestore.collection(LEARNER_SESSIONS).select('sessionId', 'deploymentId', 'projectId', 'orgId', 'learnerId', 'learnerUid', 'learnerName', 'learnerEmail', 'status', 'score', 'timeSpentSeconds', 'startedAt', 'createdAt', 'completedAt', 'lastActivityAt', 'updatedAt', 'answers', 'evidence').get()),
        timeStage('overview_controls', () => adminFirestore.collection(TENANT_CONTROLS).get()),
        // Read beyond the display limit while legacy API-request records age
        // out of this collection, then retain only meaningful events below.
        timeStage('overview_audit', () => adminFirestore.collection(AUDIT_EVENTS).orderBy('createdAt', 'desc').limit(500).get()),
      ]);

      const controls = new Map(controlsSnapshot.docs.map((document) => [document.id, document.data() as TenantControl]));
      const deploymentRecords = deploymentSnapshot.docs.filter(document => !document.data().exampleLearnerUid).map((document) => ({ id: document.id, ...document.data() })) as Array<Record<string, any>>;
      const publisherIds = [...new Set(deploymentRecords.map((deployment) => String(deployment.ownerUid || '')).filter(Boolean))];
      const publisherSnapshots = await timeStage('overview_publishers', () => Promise.all(publisherIds.map((uid) => adminFirestore.collection('users').doc(uid).get())));
      const publishers = new Map(publisherSnapshots.map((document) => [document.id, document.data() || {}]));
      const publishedLessons = deploymentRecords.map((deployment) => {
        const publisher = publishers.get(String(deployment.ownerUid)) || {};
        return {
          deploymentId: String(deployment.id),
          projectId: String(deployment.projectId || deployment.manifest?.project?.id || ''),
          title: String(deployment.manifest?.project?.title || 'Untitled lesson'),
          versionLabel: String(deployment.manifest?.project?.versionLabel || '1.0'),
          publisherName: String(publisher.displayName || publisher.email || deployment.ownerUid || 'Unknown publisher'),
          publisherEmail: String(publisher.email || ''),
          organizationId: String(deployment.orgId || ''),
          visibility: String(deployment.learnerVisibility || 'invite_only'),
          publishedAt: Number(deployment.createdAt || 0),
          demo: deployment.demo?.enabled ? { enabled: true, landingOrder: Number(deployment.demo.landingOrder || 999), description: String(deployment.demo.description || '') } : { enabled: false },
        };
      }).sort((a, b) => b.publishedAt - a.publishedAt);
      const lessonTitles = new Map(deploymentSnapshot.docs.map(document => [document.id, String(document.data().manifest?.project?.title || 'Untitled lesson')]));
      const manifests = new Map(deploymentSnapshot.docs.map(document => [document.id, document.data().manifest as PublishedVideoManifest]));
      const missingDeploymentIds = [...new Set(learnerSessionSnapshot.docs.map(document => String(document.data().deploymentId || '')).filter(id => id && !manifests.has(id)))];
      const referencedDeployments = await Promise.all(missingDeploymentIds.map(id => adminFirestore.collection(DEPLOYMENTS).doc(id).get()));
      for (const document of referencedDeployments) {
        const manifest = document.data()?.manifest as PublishedVideoManifest | undefined;
        if (manifest) { manifests.set(document.id, manifest); lessonTitles.set(document.id, manifest.project.title || 'Untitled lesson'); }
      }
      const learnerActivity = learnerSessionSnapshot.docs.map((document) => {
        const session = document.data();
        return platformLearnerProgress(session, document.id, lessonTitles.get(String(session.deploymentId || '')) || 'Archived or unavailable lesson', manifests.get(String(session.deploymentId || '')));
      }).sort((a, b) => b.lastActivityAt - a.lastActivityAt);

      const organizations = organizationSnapshot.docs.map((document) => {
        const data = document.data();
        const ltiEnabled = Boolean(data.ltiConfig?.enabled);
        const webhookEnabled = Boolean(data.webhookConfig?.enabled);
        const control = controls.get(document.id);
        return {
          id: document.id,
          name: String(data.name || 'Unnamed organization'),
          type: ['higher_ed', 'tutoring_agency', 'corporate', 'individual'].includes(String(data.type))
            ? String(data.type)
            : 'individual',
          adminEmail: String(data.adminEmail || ''),
          allowedDomains: Array.isArray(data.allowedDomains) ? data.allowedDomains.map(String) : [],
          createdAt: Number(data.createdAt || 0),
          updatedAt: Number(data.updatedAt || data.createdAt || 0),
          integrations: {
            ltiConfigured: ltiEnabled && Boolean(data.ltiConfig?.issuerUrl) && Boolean(data.ltiConfig?.keysetUrl),
            webhookConfigured: webhookEnabled && Boolean(data.webhookConfig?.webhookUrl),
          },
          control: {
            status: control?.status || 'active',
            seatLimit: typeof control?.seatLimit === 'number' ? control.seatLimit : null,
            creditBalance: Number(control?.creditBalance || 0),
            creditsGranted: Number(control?.creditsGranted || 0),
            creditsConsumed: Number(control?.creditsConsumed || 0),
            updatedAt: Number(control?.updatedAt || 0),
          },
        };
      });

      const [organizationMemberSnapshots, lessonInviteSnapshot] = await Promise.all([
        timeStage('overview_members', () => adminFirestore.collectionGroup('members').get()),
        timeStage('overview_invites', () => adminFirestore.collection(INVITES).get()),
      ]);
      const organizationNames = new Map(organizations.map((organization) => [organization.id, organization.name]));
      const invitations = [
        ...organizationMemberSnapshots.docs
          .filter((document) => document.data()?.status === 'invited')
          .map((document) => {
            const organizationId = document.ref.parent.parent?.id || '';
            const data = document.data();
            return {
              id: document.id,
              type: 'organization' as const,
              email: String(data.email || ''),
              name: String(data.name || data.email || 'Invited user'),
              role: String(data.role || 'organization_learner'),
              organizationId,
              organizationName: organizationNames.get(organizationId) || organizationId || 'Organization',
              status: 'invited',
              createdAt: Number(data.createdAt || data.invitedAt || 0),
            };
          }),
        ...lessonInviteSnapshot.docs
          .filter((document) => document.data()?.status === 'sent' && Number(document.data()?.expiresAt || 0) > Date.now())
          .map((document) => {
            const data = document.data();
            return {
              id: document.id,
              type: 'lesson' as const,
              email: String(data.recipientEmail || ''),
              name: String(data.recipientName || data.recipientEmail || 'Invited learner'),
              role: 'organization_learner',
              organizationId: String(data.orgId || ''),
              organizationName: organizationNames.get(String(data.orgId || '')) || (data.orgId ? String(data.orgId) : 'Personal lesson'),
              status: 'sent',
              createdAt: Number(data.createdAt || 0),
              deploymentId: String(data.deploymentId || ''),
            };
          }),
      ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 1000);

      return res.json({
        generatedAt: Date.now(),
        summary: {
          organizations: organizations.length,
          publishedDeployments: deploymentSnapshot.size,
          verifiedLearnerSessions: learnerSessionSnapshot.size,
          organizationsWithLti: organizations.filter((organization) => organization.integrations.ltiConfigured).length,
          organizationsWithWebhooks: organizations.filter((organization) => organization.integrations.webhookConfigured).length,
          suspendedOrganizations: organizations.filter((organization) => organization.control.status === 'suspended').length,
        },
        organizations,
        publishedLessons,
        learnerActivity,
        invitations,
        // Older releases stored request traces beside meaningful events. Keep
        // those legacy request records out of the operator-facing audit log.
        auditEvents: auditSnapshot.docs
          .map((document) => document.data())
          .filter((event) => event.source !== 'api_request' && !String(event.action || '').startsWith('api.'))
          .slice(0, 100),
      });
    } catch (error) {
      console.error('Platform overview failed:', error);
      return res.status(500).json({ error: 'PLATFORM_OVERVIEW_FAILED', message: 'Unable to load platform overview.' });
    }
  });

  const createPlatformAccount = async (req: AuthenticatedRequest, res: Response, supportOnly = false) => {
    if (!requirePlatformAccess(req, res)) return;
    if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return res.status(503).json({ message: 'Configure welcome email delivery before creating users.' });
    const email = String(req.body?.email || '').trim().toLowerCase();
    const displayName = String((supportOnly ? req.body?.name || req.body?.displayName || email.split('@')[0] : req.body?.displayName) || '').trim().slice(0, 160);
    const role = supportOnly ? 'platform_support' : String(req.body?.accountRole || '');
    const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId.trim() || null : null;
    const reason = safeReason(req.body?.reason);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName || !reason || !USER_ROLES.includes(role) || (role.startsWith('organization_') ? !orgId : Boolean(orgId))) return res.status(400).json({ message: 'Provide a name, valid email, role, organization when required, and reason.' });
    let uid: string | undefined;
    try {
      const user = await ensureProductIdentity(email, displayName);
      if ((await adminFirestore.collection('users').doc(user.uid).get()).exists) {
        return res.status(409).json({message:'A VLearn profile already exists. Edit that account instead.'});
      }
      uid = user.uid;
      await assignUserAccess(uid, { uid, email, displayName, onboardingCompleted: true, credits: 0, subscriptionTier: 'free', exampleLessonsProvisioning: 'pending', createdAt: new Date().toISOString() }, role, orgId, 'active');
    } catch (error: any) {
      return res.status(error?.code === 'auth/email-already-exists' ? 409 : 400).json({ message: error?.code === 'auth/email-already-exists' ? 'An account with this email already exists. Edit that account instead.' : error?.message || 'Unable to create user.' });
    }
    const event = auditEvent({ action: 'user.created', organizationId: orgId || 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { uid, email, accountRole: role, orgId }, createdAt: Date.now() });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    const emailSent = await sendCreatedUserWelcome(uid!);
    return res.status(201).json({ uid, emailSent,
      ...(supportOnly ? { success: true, staff: { id: uid, uid, email, name: displayName, role: 'platform_support', status: 'active' } } : {}) });
  };
  app.post('/api/platform/users', (req: AuthenticatedRequest, res: Response) => createPlatformAccount(req, res));

  app.post('/api/platform/users/:uid/welcome-email', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const uid = String(req.params.uid);
    const profile = (await adminFirestore.collection('users').doc(uid).get()).data();
    if (!profile) return res.status(404).json({ message: 'User not found.' });
    const emailSent = await sendCreatedUserWelcome(uid);
    if (!emailSent) return res.status(502).json({ message: 'The welcome email could not be sent. Retry after checking email delivery settings.' });
    return res.json({ success: true });
  });

  app.get('/api/platform/user-directory', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try { return res.json(await platformUserDirectory()); }
    catch { return res.status(500).json({ message: 'Unable to load users.' }); }
  });
  app.get('/api/platform/invitations', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try { return res.json({ invitations: await platformActiveInvitations(true) }); }
    catch { return res.status(500).json({ message: 'Unable to load invitations.' }); }
  });
  app.post('/api/platform/invitations/:type/:id/revoke', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const {type, id} = req.params;
    const organizationId = req.body?.organizationId;
    const reason = safeReason(req.body?.reason);
    const validId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,150}$/.test(value);
    if (!reason || !validId(id) || (type !== 'lesson' && type !== 'organization') || (type === 'organization' && !validId(organizationId))) {
      return res.status(400).json({ message: 'Provide a valid invitation and reason.' });
    }
    const ref = type === 'organization'
      ? adminFirestore.collection(ORGANIZATIONS).doc(organizationId).collection('members').doc(id)
      : adminFirestore.collection('publishedVideoInvites').doc(id);
    try {
      const outcome = await adminFirestore.runTransaction(async transaction => {
        const current = (await transaction.get(ref)).data();
        if (!current) return 'missing';
        if (current.status === 'revoked') return 'revoked';
        const removable = type === 'organization' ? ['invited', 'expired'] : ['pending', 'sent', 'expired', 'failed'];
        if (!removable.includes(current.status)) return 'accepted';
        const now = Date.now();
        transaction.update(ref, type === 'organization'
          ? {status: 'revoked', invitationTokenHash: '', invitationRevokedAt: now}
          : {status: 'revoked', revokedAt: now, updatedAt: now});
        transaction.set(adminFirestore.collection(AUDIT_EVENTS).doc(`aud_${randomUUID().replaceAll('-', '')}`), auditEvent({
          action: 'invitation.revoked', organizationId: type === 'organization' ? organizationId : current.orgId || 'platform',
          actor: {uid: req.user!.uid, email: req.user!.email || ''}, reason, changes: {invitationId: id, type}, createdAt: now,
        }));
        return 'revoked';
      });
      if (outcome === 'missing') return res.status(404).json({ message: 'Invitation not found.' });
      if (outcome === 'accepted') return res.status(409).json({ message: 'This invitation has already been accepted or is no longer pending.' });
      return res.json({ success: true });
    } catch (error) {
      console.error('Revoke platform invitation failed:', error);
      return res.status(500).json({ message: 'Unable to revoke this invitation.' });
    }
  });
  app.get('/api/platform/users', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    res.setHeader('Cache-Control', 'private, no-store');
    try { return res.json({ users: await platformUserSummaries() }); }
    catch { return res.status(500).json({ error: 'PLATFORM_USERS_FAILED', message: 'Unable to load platform users.' }); }
  });

  app.get('/api/platform/templates', async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'platform_admin') return res.sendStatus(403);
    try {
      const snapshot = await adminFirestore.collection('projectTemplates').where('templateMeta.visibility', '==', 'platform').get();
      const templates = snapshot.docs.map((document) => ({ id: document.id, ...document.data() }) as Record<string, unknown>).sort((a, b) => Number(b.updatedTimestamp || 0) - Number(a.updatedTimestamp || 0));
      return res.json({ templates });
    } catch (error) {
      console.error('Platform templates failed:', error);
      return res.status(500).json({ error: 'PLATFORM_TEMPLATES_FAILED', message: 'Unable to load example lessons.' });
    }
  });

  app.post('/api/platform/templates/promote', async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'platform_admin' || (req.body?.visibility !== undefined && req.body.visibility !== 'platform')) return res.sendStatus(403);
    const sourceProjectId = String(req.body?.sourceProjectId || '').trim();
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : '';
    const visibility = 'platform';
    if (!sourceProjectId || !/^[a-zA-Z0-9_-]{1,160}$/.test(sourceProjectId)) return res.status(400).json({ error: 'INVALID_SOURCE_PROJECT', message: 'A valid source lesson is required.' });

    try {
      const sourceRef = adminFirestore.collection('projects').doc(sourceProjectId);
      const sourceSnapshot = await sourceRef.get();
      if (!sourceSnapshot.exists) return res.status(404).json({ error: 'SOURCE_PROJECT_NOT_FOUND', message: 'The source lesson was not found.' });
      const source = sourceSnapshot.data() || {};
      const sourceOwner = typeof source.creatorId === 'string' ? (await adminFirestore.collection('users').doc(source.creatorId).get()).data() : null;
      if (source.orgId || sourceOwner?.accountRole !== 'platform_admin') return res.status(403).json({ error: 'PLATFORM_EXAMPLE_ONLY', message: 'Only platform lessons created by platform admins can become example lessons.' });
      const audience = req.body?.audience === 'learner' ? 'learner' : 'creator';
      let deploymentId: string | undefined;
      if (audience === 'learner') {
        try { deploymentId = await publishedExampleForProject(sourceProjectId); }
        catch (error) { return res.status(400).json({ message: (error as Error).message }); }
      }
      const now = Date.now();
      const templateId = `tpl-${sourceProjectId}`;
      const template = {
        ...source,
        id: templateId,
        templateMeta: {
          isTemplate: true,
          audience,
          ...(deploymentId ? { deploymentId } : {}),
          sourceProjectId,
          promotedBy: req.user!.uid,
          promotedByEmail: req.user!.email || '',
          visibility,
          category: category || String(source.personaTag || 'general'),
          promotedAt: now,
        },
        updatedTimestamp: now,
      };
      await adminFirestore.collection('projectTemplates').doc(templateId).set(template, { merge: true });
      const event = auditEvent({ action: 'template.promoted', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason: 'Added lesson to platform example lessons', changes: { sourceProjectId, templateId, visibility, category: template.templateMeta.category }, createdAt: now });
      await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
      return res.status(201).json({ success: true, template });
    } catch (error) {
      console.error('Template promotion failed:', error);
      return res.status(500).json({ error: 'TEMPLATE_PROMOTION_FAILED', message: 'Unable to add the lesson to example lessons.' });
    }
  });

  app.patch('/api/platform/templates/:templateId', async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'platform_admin' || (req.body?.visibility !== undefined && req.body.visibility !== 'platform')) return res.sendStatus(403);
    const templateId = String(req.params.templateId || '');
    const reason = safeReason(req.body?.reason);
    const visibility = req.body?.visibility === 'platform' ? 'platform' : null;
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 80) : null;
    const audience = req.body?.audience === 'creator' || req.body?.audience === 'learner' ? req.body.audience : null;
    if (!templateId || !reason || (!visibility && category === null && !audience)) return res.status(400).json({ error: 'INVALID_TEMPLATE_UPDATE', message: 'Provide a valid example lesson change and reason.' });
    const templateRef = adminFirestore.collection('projectTemplates').doc(templateId);
    const before = await templateRef.get();
    if (before.data()?.templateMeta?.visibility !== 'platform') return res.status(404).json({ error: 'TEMPLATE_NOT_FOUND', message: 'Example lesson was not found.' });
    let deploymentId: string | undefined;
    if (audience === 'learner') {
      const data = before.data()!;
      const owner = typeof data.creatorId === 'string' ? (await adminFirestore.collection('users').doc(data.creatorId).get()).data() : null;
      if (owner?.accountRole !== 'platform_admin') return res.status(403).json({ message: 'Example lessons must be created by a platform admin.' });
      try { deploymentId = await publishedExampleForProject(String(data.templateMeta?.sourceProjectId || '')); }
      catch (error) { return res.status(400).json({ message: (error as Error).message }); }
    }
    const changes = { ...(visibility ? { 'templateMeta.visibility': visibility } : {}), ...(category !== null ? { 'templateMeta.category': category || 'general' } : {}), ...(audience ? { 'templateMeta.audience': audience } : {}), ...(deploymentId ? { 'templateMeta.deploymentId': deploymentId } : {}), updatedTimestamp: Date.now() };
    await templateRef.update(changes);
    const event = auditEvent({ action: 'template.updated', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { templateId, ...changes }, createdAt: Date.now() });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true, changes });
  });

  app.delete('/api/platform/templates/:templateId', async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'platform_admin') return res.sendStatus(403);
    const templateId = String(req.params.templateId || '');
    const reason = safeReason(req.body?.reason);
    if (!templateId || !reason) return res.status(400).json({ error: 'INVALID_TEMPLATE_DELETE', message: 'A reason is required to remove an example lesson.' });
    const templateRef = adminFirestore.collection('projectTemplates').doc(templateId);
    if ((await templateRef.get()).data()?.templateMeta?.visibility !== 'platform') return res.status(404).json({ error: 'TEMPLATE_NOT_FOUND', message: 'Example lesson was not found.' });
    await templateRef.delete();
    const event = auditEvent({ action: 'template.deleted', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { templateId }, createdAt: Date.now() });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true });
  });

  app.delete('/api/platform/users/:uid', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const uid = String(req.params.uid || '').trim();
    const reason = safeReason(req.body?.reason);
    if (!uid || !reason) return res.status(400).json({ error: 'INVALID_USER_DELETE', message: 'A reason is required to delete a user.' });
    if (uid === req.user?.uid) return res.status(400).json({ error: 'SELF_DELETE_NOT_ALLOWED', message: 'You cannot delete your own active platform-admin account.' });
    const userRef = adminFirestore.collection('users').doc(uid);
    const before = await userRef.get();
    if (!before.exists) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User was not found.' });
    if (await isProtectedPlatformAdmin(uid, before.data() || {})) return res.status(403).json({ error: 'PLATFORM_ADMIN_IMMUTABLE', message: 'A platform administrator account cannot be deleted.' });
    // A product administrator removes VLearn access without deleting the shared UID.
    // Keep a minimal suspension record so late tokens cannot recreate this profile.
    const removed = await adminFirestore.runTransaction(async tx => {
      const current = await tx.get(userRef);
      if (!current.updateTime?.isEqual(before.updateTime!)) return false;
      tx.set(userRef, {uid, accessStatus:'suspended', removedAt:Date.now()});
      return true;
    });
    if (!removed) return res.status(409).json({message:'The account changed. Reload before removing it.'});
    await recordDeletion(req, 'user.deleted', String(before.data()?.orgId || 'platform'), reason, { uid, email: String(before.data()?.email || '') });
    return res.json({ success: true });
  });

  app.delete('/api/platform/organizations/:organizationId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const organizationId = String(req.params.organizationId || '').trim();
    const reason = safeReason(req.body?.reason);
    if (!organizationId || !reason) return res.status(400).json({ error: 'INVALID_ORGANIZATION_DELETE', message: 'A reason is required to delete an organization.' });
    const organizationRef = adminFirestore.collection(ORGANIZATIONS).doc(organizationId);
    const before = await organizationRef.get();
    if (!before.exists) return res.status(404).json({ error: 'ORGANIZATION_NOT_FOUND', message: 'Organization was not found.' });
    const deployments = await adminFirestore.collection(DEPLOYMENTS).where('orgId', '==', organizationId).get();
    for (const deployment of deployments.docs) {
      await Promise.all(['lessonAssignments', INVITES, INVITE_ACTIVITIES, LEARNER_SESSIONS, LEARNER_ATTEMPTS, ASSESSMENT_ATTEMPTS, CERTIFICATES].map((collection) => deleteWhere(collection, 'deploymentId', deployment.id)));
      await deployment.ref.delete();
    }
    await Promise.all([
      adminFirestore.recursiveDelete(organizationRef),
      adminFirestore.collection(TENANT_CONTROLS).doc(organizationId).delete(),
      deleteWhere(CREDIT_LEDGER, 'organizationId', organizationId),
    ]);
    await recordDeletion(req, 'organization.deleted', organizationId, reason, { organizationId, name: String(before.data()?.name || ''), deploymentsDeleted: deployments.size });
    return res.json({ success: true });
  });

  app.delete('/api/platform/deployments/:deploymentId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const deploymentId = String(req.params.deploymentId || '').trim();
    const reason = safeReason(req.body?.reason);
    if (!deploymentId || !reason) return res.status(400).json({ error: 'INVALID_DEPLOYMENT_DELETE', message: 'A reason is required to delete a published lesson.' });
    const deploymentRef = adminFirestore.collection(DEPLOYMENTS).doc(deploymentId);
    const before = await deploymentRef.get();
    if (!before.exists) return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND', message: 'Published lesson was not found.' });
    const relatedCounts = await Promise.all(['lessonAssignments', INVITES, INVITE_ACTIVITIES, LEARNER_SESSIONS, LEARNER_ATTEMPTS, ASSESSMENT_ATTEMPTS, CERTIFICATES].map((collection) => deleteWhere(collection, 'deploymentId', deploymentId)));
    await deploymentRef.delete();
    await recordDeletion(req, 'deployment.deleted', String(before.data()?.orgId || 'platform'), reason, { deploymentId, title: String(before.data()?.manifest?.project?.title || ''), relatedRecordsDeleted: relatedCounts.reduce((total, count) => total + count, 0) });
    return res.json({ success: true });
  });

  app.patch('/api/platform/deployments/:deploymentId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const deploymentId = String(req.params.deploymentId || '').trim();
    const reason = safeReason(req.body?.reason);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 180) : undefined;
    const learnerVisibility = ['invite_only', 'free_platform', 'organization'].includes(String(req.body?.learnerVisibility)) ? String(req.body.learnerVisibility) : undefined;
    if (!deploymentId || !reason || (!title && !learnerVisibility)) return res.status(400).json({ error: 'INVALID_DEPLOYMENT_UPDATE', message: 'Provide a lesson title or visibility and a reason.' });
    const ref = adminFirestore.collection(DEPLOYMENTS).doc(deploymentId);
    const before = await ref.get();
    if (!before.exists) return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND', message: 'Published lesson was not found.' });
    const changes: Record<string, unknown> = { updatedAt: Date.now() };
    if (title) changes['manifest.project.title'] = title;
    if (learnerVisibility) changes.learnerVisibility = learnerVisibility;
    await ref.update(changes);
    await recordDeletion(req, 'deployment.updated', String(before.data()?.orgId || 'platform'), reason, { deploymentId, title, learnerVisibility });
    return res.json({ success: true });
  });

  app.delete('/api/platform/learner-sessions/:sessionId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const sessionId = String(req.params.sessionId || '').trim();
    const reason = safeReason(req.body?.reason);
    if (!sessionId || !reason) return res.status(400).json({ error: 'INVALID_SESSION_DELETE', message: 'A reason is required to delete learner activity.' });
    const sessionRef = adminFirestore.collection(LEARNER_SESSIONS).doc(sessionId);
    const before = await sessionRef.get();
    if (!before.exists) return res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Learner session was not found.' });
    await sessionRef.delete();
    await recordDeletion(req, 'learner.session.deleted', 'platform', reason, { sessionId, deploymentId: String(before.data()?.deploymentId || ''), learnerEmail: String(before.data()?.learnerEmail || '') });
    return res.json({ success: true });
  });

  app.delete('/api/platform/audit-events/:eventId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const eventId = String(req.params.eventId || '').trim();
    const reason = safeReason(req.body?.reason);
    if (!eventId || !reason) return res.status(400).json({ error: 'INVALID_AUDIT_DELETE', message: 'A reason is required to delete an audit event.' });
    const eventRef = adminFirestore.collection(AUDIT_EVENTS).doc(eventId);
    const before = await eventRef.get();
    if (!before.exists) return res.status(404).json({ error: 'AUDIT_EVENT_NOT_FOUND', message: 'Audit event was not found.' });
    await eventRef.delete();
    await recordDeletion(req, 'audit.event.deleted', String(before.data()?.organizationId || 'platform'), reason, { eventId, deletedAction: String(before.data()?.action || '') });
    return res.json({ success: true });
  });

  app.patch('/api/platform/users/:uid', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const uid = String(req.params.uid || '');
    const reason = safeReason(req.body?.reason);
    const accessStatus = req.body?.accessStatus === 'suspended' ? 'suspended' : req.body?.accessStatus === 'active' ? 'active' : null;
    const allowedAccountRoles = ['platform_admin', 'platform_support', 'organization_admin', 'organization_creator', 'organization_support', 'organization_learner', 'individual_creator', 'individual_learner'];
    const accountRole = allowedAccountRoles.includes(String(req.body?.accountRole)) ? String(req.body.accountRole) : null;
    const hasOrganizationChange = req.body?.orgId !== undefined;
    const hasCreditChange = req.body?.creditAdjustment !== undefined;
    const creditAdjustment = hasCreditChange ? Number(req.body.creditAdjustment) : 0;
    if (!uid || !reason || (!accessStatus && !accountRole && !hasCreditChange && !hasOrganizationChange)) return res.status(400).json({ error: 'INVALID_USER_UPDATE', message: 'Provide a valid change and reason.' });
    if (hasCreditChange && (!Number.isInteger(creditAdjustment) || Math.abs(creditAdjustment) > 1000000 || creditAdjustment === 0)) return res.status(400).json({ error: 'INVALID_CREDIT_ADJUSTMENT', message: 'Credit adjustment must be a non-zero whole number.' });
    const userRef = adminFirestore.collection('users').doc(uid);
    const before = await userRef.get();
    if (!before.exists) return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'User was not found.' });
    if ((accessStatus || accountRole || hasOrganizationChange) && await isProtectedPlatformAdmin(uid, before.data() || {})) {
      return res.status(403).json({ error: 'PLATFORM_ADMIN_IMMUTABLE', message: 'A platform administrator role and access status cannot be changed.' });
    }
    if (uid === req.user?.uid && !hasCreditChange) return res.status(400).json({ error: 'SELF_UPDATE_NOT_ALLOWED', message: 'You cannot change your own platform access.' });
    let accessChanges: Record<string, unknown> = {};
    if (accessStatus || accountRole || hasOrganizationChange) {
      const profile = before.data() || {};
      const role = accountRole || String(profile.accountRole || (profile.persona === 'student' ? 'individual_learner' : 'individual_creator'));
      const orgId = role.startsWith('organization_') ? String(hasOrganizationChange ? req.body.orgId || '' : profile.orgId || '').trim() || null : null;
      try {
        await assignUserAccess(uid, profile, role, orgId, accessStatus || profile.accessStatus || 'active');
      } catch (error: any) { return res.status(400).json({ message: error?.message || 'Unable to assign user access.' }); }
      accessChanges = { accountRole: role, orgId, ...(accessStatus ? { accessStatus } : {}) };
    }
    const creditState = hasCreditChange ? await adjustCredits(uid, creditAdjustment, `Platform admin adjustment: ${reason}`) : null;
    const changes = { ...accessChanges, ...(creditState ? { creditAdjustment, credits: creditState.credits } : {}) };
    const event = auditEvent({ action: creditState ? 'user.credits.updated' : 'user.access.updated', organizationId: String(before.data()?.orgId || 'platform'), actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { uid, ...changes }, createdAt: Date.now() });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true, changes });
  });

  app.patch('/api/platform/organizations/:organizationId/status', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const status = safeStatus(req.body?.status);
    const reason = safeReason(req.body?.reason);
    if (!status || !reason) return res.status(400).json({ error: 'INVALID_STATUS_UPDATE', message: 'A valid status and change reason are required.' });

    const organizationRef = adminFirestore.collection(ORGANIZATIONS).doc(req.params.organizationId);
    const controlRef = adminFirestore.collection(TENANT_CONTROLS).doc(req.params.organizationId);
    const now = Date.now();
    const actor = { uid: req.user!.uid, email: req.user!.email || '' };
    try {
      await adminFirestore.runTransaction(async (transaction) => {
        const organization = await transaction.get(organizationRef);
        if (!organization.exists) throw new Error('ORGANIZATION_NOT_FOUND');
        const existing = (await transaction.get(controlRef)).data() as Partial<TenantControl> | undefined;
        transaction.set(controlRef, {
          organizationId: req.params.organizationId,
          status,
          seatLimit: typeof existing?.seatLimit === 'number' ? existing.seatLimit : null,
          creditBalance: Number(existing?.creditBalance || 0),
          creditsGranted: Number(existing?.creditsGranted || 0),
          creditsConsumed: Number(existing?.creditsConsumed || 0),
          updatedAt: now,
          updatedBy: actor,
        } satisfies TenantControl, { merge: true });
        const event = auditEvent({ action: 'tenant.status.updated', organizationId: req.params.organizationId, actor, reason, changes: { previousStatus: existing?.status || 'active', status }, createdAt: now });
        transaction.set(adminFirestore.collection(AUDIT_EVENTS).doc(event.id), event);
      });
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(error?.message === 'ORGANIZATION_NOT_FOUND' ? 404 : 500).json({ error: error?.message || 'STATUS_UPDATE_FAILED', message: 'Unable to update tenant status.' });
    }
  });

  app.patch('/api/platform/organizations/:organizationId/entitlements', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const reason = safeReason(req.body?.reason);
    const seatLimitInput = req.body?.seatLimit;
    const creditAdjustment = Number(req.body?.creditAdjustment || 0);
    const seatLimit = seatLimitInput === null || seatLimitInput === '' ? null : Number(seatLimitInput);
    if (!reason || (!Number.isInteger(seatLimit) && seatLimit !== null && seatLimitInput !== undefined) || !Number.isFinite(creditAdjustment) || Math.abs(creditAdjustment) > 10_000_000) {
      return res.status(400).json({ error: 'INVALID_ENTITLEMENT_UPDATE', message: 'Provide a reason and valid seat or credit values.' });
    }
    if (seatLimit !== null && (seatLimit < 1 || seatLimit > 1_000_000)) return res.status(400).json({ error: 'INVALID_SEAT_LIMIT', message: 'Seat limit must be between 1 and 1,000,000.' });

    const organizationRef = adminFirestore.collection(ORGANIZATIONS).doc(req.params.organizationId);
    const controlRef = adminFirestore.collection(TENANT_CONTROLS).doc(req.params.organizationId);
    const now = Date.now();
    const actor = { uid: req.user!.uid, email: req.user!.email || '' };
    try {
      await adminFirestore.runTransaction(async (transaction) => {
        const organization = await transaction.get(organizationRef);
        if (!organization.exists) throw new Error('ORGANIZATION_NOT_FOUND');
        const existing = (await transaction.get(controlRef)).data() as Partial<TenantControl> | undefined;
        const balance = Math.max(0, Number(existing?.creditBalance || 0) + creditAdjustment);
        const nextSeatLimit = seatLimitInput === undefined ? (typeof existing?.seatLimit === 'number' ? existing.seatLimit : null) : seatLimit;
        transaction.set(controlRef, {
          organizationId: req.params.organizationId,
          status: existing?.status || 'active',
          seatLimit: nextSeatLimit,
          creditBalance: balance,
          creditsGranted: Number(existing?.creditsGranted || 0) + Math.max(0, creditAdjustment),
          creditsConsumed: Number(existing?.creditsConsumed || 0) + Math.max(0, -creditAdjustment),
          updatedAt: now,
          updatedBy: actor,
        } satisfies TenantControl, { merge: true });
        if (creditAdjustment !== 0) transaction.set(adminFirestore.collection(CREDIT_LEDGER).doc(`crl_${randomUUID().replaceAll('-', '')}`), { organizationId: req.params.organizationId, amount: creditAdjustment, balanceAfter: balance, reason, actor, createdAt: now });
        const event = auditEvent({ action: 'tenant.entitlements.updated', organizationId: req.params.organizationId, actor, reason, changes: { seatLimit: nextSeatLimit, creditAdjustment, balanceAfter: balance }, createdAt: now });
        transaction.set(adminFirestore.collection(AUDIT_EVENTS).doc(event.id), event);
      });
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(error?.message === 'ORGANIZATION_NOT_FOUND' ? 404 : 500).json({ error: error?.message || 'ENTITLEMENT_UPDATE_FAILED', message: 'Unable to update tenant entitlements.' });
    }
  });

  app.get('/api/platform/billing', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const [plans, organizations, subscriptions, payment] = await Promise.all([
      configuredPlans(),
      adminFirestore.collection(ORGANIZATIONS).get(),
      adminFirestore.collection('billingSubscriptions').get(),
      paymentConfig('live'),
    ]);
    const subscriptionMap = new Map(subscriptions.docs.map((doc) => [doc.id, doc.data()]));
    return res.json({
      plans,
      provider: {
        razorpayConfigured: Boolean(payment.keyId && payment.keySecret),
        webhookConfigured: Boolean(payment.webhookSecret),
        creatorPlanConfigured: Boolean(payment.creatorPlanId),
        academyPlanConfigured: Boolean(payment.academyPlanId),
      },
      organizations: organizations.docs.map((doc) => {
        const data = doc.data();
        const subscription = subscriptionMap.get(`organization_${doc.id}`);
        return { id: doc.id, name: String(data.name || data.branding?.orgName || doc.id), adminEmail: String(data.adminEmail || ''), planId: String(subscription?.planId || 'free'), status: String(subscription?.status || 'free'), currentEnd: Number(subscription?.currentEnd || 0) || null };
      }),
    });
  });

  app.patch('/api/platform/billing/plans', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const reason = safeReason(req.body?.reason);
    const input = Array.isArray(req.body?.plans) ? req.body.plans : [];
    if (!reason || !input.length) return res.status(400).json({ error: 'INVALID_PLAN_CONFIGURATION', message: 'Plan values and an audit reason are required.' });
    const allowedIds = ['free', 'creator', 'academy'];
    const plans = input.filter((item: any) => allowedIds.includes(String(item?.id))).map((item: any) => ({
      id: String(item.id),
      publishedVideos: Math.max(1, Math.min(100000, Math.floor(Number(item.publishedVideos) || 1))),
      monthlyLearners: Math.max(1, Math.min(10000000, Math.floor(Number(item.monthlyLearners) || 1))),
      monthlyCredits: Math.max(0, Math.min(10000000, Math.floor(Number(item.monthlyCredits) || 0))),
    }));
    if (plans.length !== 3) return res.status(400).json({ error: 'INCOMPLETE_PLAN_CONFIGURATION', message: 'Free, Creator, and Academy must all be configured.' });
    const now = Date.now();
    await adminFirestore.collection('platformBillingConfig').doc('plans').set({ plans, updatedAt: now, updatedBy: { uid: req.user!.uid, email: req.user!.email || '' } }, { merge: true });
    const event = auditEvent({ action: 'billing.plans.updated', organizationId: 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { plans }, createdAt: now });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true, plans: await configuredPlans() });
  });

  app.patch('/api/platform/billing/organizations/:organizationId', async (req: AuthenticatedRequest, res: Response) => {
    if (!requirePlatformAccess(req, res)) return;
    const reason = safeReason(req.body?.reason);
    const planId = String(req.body?.planId || '');
    if (!reason || !['free', 'creator', 'academy'].includes(planId)) return res.status(400).json({ error: 'INVALID_SUBSCRIPTION_OVERRIDE', message: 'Choose a valid plan and provide an audit reason.' });
    const organization = await adminFirestore.collection(ORGANIZATIONS).doc(req.params.organizationId).get();
    if (!organization.exists) return res.status(404).json({ error: 'ORGANIZATION_NOT_FOUND' });
    const now = Date.now();
    const end = planId === 'free' ? now : now + 31 * 24 * 60 * 60 * 1000;
    await adminFirestore.collection('billingSubscriptions').doc(`organization_${req.params.organizationId}`).set({ owner: { kind: 'organization', id: req.params.organizationId }, planId, status: planId === 'free' ? 'cancelled' : 'active', currentStart: now, currentEnd: end, source: 'platform_override', updatedAt: now }, { merge: true });
    const event = auditEvent({ action: 'billing.organization.override', organizationId: req.params.organizationId, actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { planId, currentEnd: end }, createdAt: now });
    await adminFirestore.collection(AUDIT_EVENTS).doc(event.id).set(event);
    return res.json({ success: true });
  });
}
