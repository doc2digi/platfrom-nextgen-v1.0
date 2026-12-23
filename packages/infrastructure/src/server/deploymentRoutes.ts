import { validateStructuredInteraction } from '../../../domain/src/project/structuredInteractions';
import { validateInteractionMedia } from '../../../domain/src/project/interactionMedia';
import { validateVideoBranches } from '../../../domain/src/project/videoBranching';
import { verifyAIAppCheck } from './aiAppCheck';
import { publicDeployment } from './publishedDeployment';
export { publicDeployment } from './publishedDeployment';
import { AIProtectionError } from './aiProtection';
import { validatePracticeSettings } from '../../../domain/src/project/adaptivePractice';
import { hasDirectLessonAssignment } from './lessonAssignments';
import { registerCreatorPublishedLessonRoutes } from './creatorPublishedLessonRoutes';
import { createHash, randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { requireAuthenticatedUid, requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from './auth';
import { adminFirestore } from './firebaseRuntime';
import type { AuthorDeploymentSummary, CreateDeploymentInput, PublishedDeployment, PublishedRuntimeProject, PublishTargetPlatform, PublicationDeliveryMode, LearnerLibraryVisibility } from '../../../domain/src/deployment';
import type { PublishedVideoManifest } from '../../../domain/src/publishing';
import { canPublishRestrictedOrganizationDelivery } from '../../../domain/src/deployment';
import { countLearnerStart, entitlementError, publishWithEntitlement, workspaceForCreator } from './entitlements';

const COLLECTION = 'publishedVideoDeployments';
const DEMO_LESSONS = 'platformDemoLessons';
const MAX_INTERACTIONS = 1000;
const DEMO_SESSION_TTL_MS = 20 * 60 * 1000;
const DEMO_MAX_SESSION_LIFETIME_MS = 2 * 60 * 60 * 1000;
const DEMO_MAX_COMPLETED_INTERACTIONS = 1000;


function getCookie(req: Request, name: string): string | null {
  const header = String(req.headers.cookie || '');
  const value = header.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  if (!value) return null;
  try {
    return decodeURIComponent(value.slice(name.length + 1));
  } catch {
    return null;
  }
}

function demoClientKey(req: Request): { raw: string; hash: string } {
  const existing = getCookie(req, 'vlearn_demo_client');
  const raw = existing && /^[a-zA-Z0-9_-]{32,100}$/.test(existing) ? existing : randomUUID().replaceAll('-', '');
  return { raw, hash: createHash('sha256').update(raw).digest('hex') };
}

function setDemoClientCookie(res: Response, clientKey: string) {
  res.setHeader('Set-Cookie', `vlearn_demo_client=${encodeURIComponent(clientKey)}; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}



function finiteNumber(value: unknown, min: number, max: number): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

function validDemoActivityBody(body: unknown): body is {
  type: 'progress' | 'interaction' | 'completed';
  evidence?: Record<string, unknown>;
  interactionEvent?: { event: 'presented' | 'completed'; interactionId: string; mediaTime: number };
} {
  if (!body || typeof body !== 'object') return false;
  const value = body as Record<string, unknown>;
  if (!['progress', 'interaction', 'completed'].includes(String(value.type))) return false;
  if (value.evidence !== undefined && (!value.evidence || typeof value.evidence !== 'object' || Array.isArray(value.evidence))) return false;
  if (value.interactionEvent !== undefined) {
    if (!value.interactionEvent || typeof value.interactionEvent !== 'object' || Array.isArray(value.interactionEvent)) return false;
    const event = value.interactionEvent as Record<string, unknown>;
    if (!['presented', 'completed'].includes(String(event.event))) return false;
    if (typeof event.interactionId !== 'string' || event.interactionId.length < 1 || event.interactionId.length > 160) return false;
    if (finiteNumber(event.mediaTime, 0, 24 * 60 * 60) === null) return false;
  }
  return true;
}

interface StoredDeployment extends PublishedDeployment {
  exampleLearnerUid?: string;
  ownerUid: string;
  projectId: string;
  orgId?: string;
  certificationAnswerKey?: Record<string, { correctOptionIds?: string[]; isTrue?: boolean; correctAnswers?: string[]; correctOrder?: string[]; pairs?: Array<{ id: string; rightId: string; left: string; right: string }>; rubric?: import("../../../domain/src/project/types").AssessmentRubricCriterion[]; modelAnswer?: string }>;
}

function isTargetPlatform(value: unknown): value is PublishTargetPlatform {
  return [
    'share-link',
    'google-classroom',
    'moodle',
    'docebo',
    'lifterlms',
    'absorb',
    'talentlms',
    'canvas',
    'cornerstone',
    'web',
  ].includes(String(value));
}

function isDeliveryMode(value: unknown): value is PublicationDeliveryMode {
  return ['scorm12', 'embed', 'share-link'].includes(String(value));
}

function isLearnerLibraryVisibility(value: unknown): value is LearnerLibraryVisibility {
  return ['invite_only', 'free_platform', 'organization'].includes(String(value));
}

function assertManifest(value: unknown): asserts value is PublishedVideoManifest {
  if (!value || typeof value !== 'object') {
    throw new Error('INVALID_MANIFEST');
  }

  const manifest = value as Partial<PublishedVideoManifest>;
  if (manifest.schemaVersion !== '1.0.0') {
    throw new Error('UNSUPPORTED_MANIFEST_VERSION');
  }

  if (!manifest.manifestId || !manifest.project?.id || !manifest.project?.title) {
    throw new Error('INVALID_MANIFEST');
  }

  if (!manifest.media?.url || !Number.isFinite(manifest.media?.duration)) {
    throw new Error('INVALID_MANIFEST');
  }

  if (!Array.isArray(manifest.interactions) || manifest.interactions.length > MAX_INTERACTIONS) {
    throw new Error('INVALID_MANIFEST');
  }
}

function sanitizeProjectSnapshot(
  value: unknown,
  manifest: PublishedVideoManifest,
): PublishedRuntimeProject {
  if (!value || typeof value !== 'object') {
    throw new Error('INVALID_PROJECT_SNAPSHOT');
  }

  const source = value as Record<string, unknown>;

  if (String(source.id || '') !== manifest.project.id) {
    throw new Error('PROJECT_MANIFEST_MISMATCH');
  }

  const clone = structuredClone(source) as Record<string, unknown>;
  delete clone.uid;
  delete clone.creatorId;
  delete clone.creatorEmail;

  const publishing = clone.publishing as { certification?: { questions?: unknown[] } } | undefined;
  if (publishing?.certification) publishing.certification.questions = [];
  return clone as PublishedRuntimeProject;
}

function splitCertificationAnswerKey(manifest: PublishedVideoManifest): Pick<StoredDeployment, 'manifest' | 'certificationAnswerKey'> {
  const privateKey: NonNullable<StoredDeployment['certificationAnswerKey']> = {};
  const safeManifest = structuredClone(manifest) as PublishedVideoManifest;
  const questions = (manifest.certification?.questions || []) as Array<any>;
  const safeQuestions = safeManifest.certification?.questions as Array<any> | undefined;
  questions.forEach((question, index) => {
    if (['multiple-choice', 'scenario', 'multi-select'].includes(question.type)) {
      privateKey[question.id] = { correctOptionIds: (question.options || []).filter((option: any) => option.isCorrect).map((option: any) => option.id) };
      if (safeQuestions?.[index]) safeQuestions[index].options = (safeQuestions[index].options || []).map(({ id, text }: any) => ({ id, text }));
    } else if (question.type === 'true-false') {
      privateKey[question.id] = { isTrue: question.isTrue };
      if (safeQuestions?.[index]) delete safeQuestions[index].isTrue;
    } else if (['ordering', 'matching', 'short-answer', 'case-analysis'].includes(question.type)) {
      privateKey[question.id] = { ...(question.correctOrder ? { correctOrder: question.correctOrder } : {}), ...(question.pairs ? { pairs: question.pairs } : {}), ...(question.rubric ? { rubric: question.rubric } : {}), ...(question.modelAnswer ? { modelAnswer: question.modelAnswer } : {}) };
      if (safeQuestions?.[index]) {
        delete safeQuestions[index].correctOrder; delete safeQuestions[index].rubric; delete safeQuestions[index].modelAnswer;
        if (question.pairs) safeQuestions[index].pairs = question.pairs.map((pair: any) => ({ id: pair.id, left: pair.left }));
        if (question.pairs) safeQuestions[index].matchingOptions = question.pairs.map((pair: any) => ({ id: pair.rightId, text: pair.right })).sort(() => Math.random() - .5);
        if (question.items) safeQuestions[index].items = question.items.slice().sort(() => Math.random() - .5);
      }
    } else if (question.type === 'fill-blank') {
      privateKey[question.id] = { correctAnswers: question.correctAnswers || [] };
      if (safeQuestions?.[index]) delete safeQuestions[index].correctAnswers;
    }
    if (safeQuestions?.[index]) delete safeQuestions[index].explanation;
  });
  for (const questionId of manifest.certification?.questionIds || []) {
    const interaction = manifest.interactions.find((item) => item.id === questionId)?.payload as any;
    if (!interaction || privateKey[questionId]) continue;
    if (interaction.type === 'multiple-choice') privateKey[questionId] = { correctOptionIds: (interaction.options || []).filter((option: any) => option.isCorrect).map((option: any) => option.id) };
    if (interaction.type === 'true-false') privateKey[questionId] = { isTrue: Boolean(interaction.isTrue) };
    if (interaction.type === 'fill-blank') privateKey[questionId] = { correctAnswers: interaction.correctAnswers || [] };
  }
  return { manifest: safeManifest, certificationAnswerKey: privateKey };
}

function summary(record: StoredDeployment): AuthorDeploymentSummary {
  return {
    id: record.id,
    projectId: record.projectId,
    projectTitle: record.manifest.project.title,
    versionLabel: record.manifest.project.versionLabel,
    status: record.status,
    targetPlatform: record.targetPlatform,
    deliveryMode: record.deliveryMode,
    learnerVisibility: record.learnerVisibility || 'invite_only',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function deploymentId(): string {
  return `dep_${randomUUID().replaceAll('-', '')}`;
}

export function registerDeploymentRoutes(app: Express) {
  registerCreatorPublishedLessonRoutes(app);
  /**
   * Create an immutable publication snapshot. Republishing creates a new id;
   * an LMS package can therefore continue pointing at the version it imported.
   */
  app.post('/api/deployments', async (req: Request, res: Response) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      const ownerUid = actor.uid;
      const body = req.body as Partial<CreateDeploymentInput>;

      if (!isTargetPlatform(body.targetPlatform)) {
        return res.status(400).json({ error: 'INVALID_TARGET_PLATFORM' });
      }

      if (!isDeliveryMode(body.deliveryMode)) {
        return res.status(400).json({ error: 'INVALID_DELIVERY_MODE' });
      }

      if (!isLearnerLibraryVisibility(body.learnerVisibility)) {
        return res.status(400).json({ error: 'INVALID_LEARNER_VISIBILITY' });
      }

      assertManifest(body.manifest);
      const snapshot = sanitizeProjectSnapshot(body.projectSnapshot, body.manifest);
      try {
        const snapshotPathIssues = validateVideoBranches(snapshot.interactions, snapshot.duration);
        const manifestPathIssues = validateVideoBranches(body.manifest.interactions.map(item => item.payload), body.manifest.media.duration);
        const pathIssue = snapshotPathIssues[0] || manifestPathIssues[0];
        if (pathIssue) throw new Error(`Invalid video branch: ${pathIssue.message}`);
        for (const interaction of snapshot.interactions) { validatePracticeSettings(interaction); validateInteractionMedia(interaction); validateStructuredInteraction(interaction); }
        for (const interaction of body.manifest.interactions) {
          validatePracticeSettings(interaction.payload);
          validateInteractionMedia(interaction.payload); validateStructuredInteraction(interaction.payload);
          if (interaction.payload.adaptivePractice?.enabled && interaction.rule.graded) throw new Error('Adaptive practice must be ungraded.');
        }
      } catch (error) { return res.status(400).json({ message: (error as Error).message }); }
      const profile = await adminFirestore.collection('users').doc(ownerUid).get();
      const profileData = profile.data();
      const ownerOrgId = profileData?.accountScope === 'organization' && typeof profileData.orgId === 'string'
        ? profileData.orgId
        : undefined;

      // SCORM packages and iframe embeds are reusable player credentials. They
      // must be issued only to an active organization creator or administrator, and never based
      // solely on a client-side role or disabled button.
      let membershipRole: string | undefined;
      let membershipStatus: string | undefined;
      if (ownerOrgId && actor.email) {
        const membership = await adminFirestore
          .collection('organizations').doc(ownerOrgId).collection('members')
          .where('email', '==', actor.email.toLowerCase())
          .limit(1)
          .get();
        membershipRole = membership.docs[0]?.data()?.role;
        membershipStatus = membership.docs[0]?.data()?.status;
      }
      if (!canPublishRestrictedOrganizationDelivery({
        accountScope: profileData?.accountScope,
        accountRole: profileData?.accountRole,
        membershipRole,
        membershipStatus,
        deliveryMode: body.deliveryMode,
      })) {
        return res.status(403).json({
          error: 'RESTRICTED_DELIVERY_CREATOR_ONLY',
          message: 'Only an active organization creator or administrator can publish SCORM packages or iframe embeds.',
        });
      }
      if (body.learnerVisibility === 'organization' && !ownerOrgId) {
        return res.status(400).json({ error: 'ORGANIZATION_LIBRARY_REQUIRES_ORGANIZATION' });
      }

      const id = deploymentId();
      const now = Date.now();
      const creatorName = [profileData?.displayName, profileData?.name, actor.displayName].find(value => typeof value === 'string' && value.trim())?.trim().slice(0, 120);
      if (!creatorName) return res.status(400).json({ error: 'CREATOR_NAME_REQUIRED', message: 'Add your name to your profile before publishing this lesson.' });

      const { manifest, certificationAnswerKey } = splitCertificationAnswerKey(body.manifest);
      const record: StoredDeployment = {
        id,
        creatorName,
        ownerUid,
        projectId: body.manifest.project.id,
        ...(ownerOrgId ? { orgId: ownerOrgId } : {}),
        status: 'published',
        targetPlatform: body.targetPlatform,
        deliveryMode: body.deliveryMode,
        learnerVisibility: body.learnerVisibility,
        createdAt: now,
        updatedAt: now,
        manifest,
        certificationAnswerKey,
        projectSnapshot: snapshot,
      };

      await publishWithEntitlement(await workspaceForCreator(ownerUid), record as unknown as Record<string, unknown>);

      return res.status(201).json(publicDeployment(record));
    } catch (error: any) {
      if (isAuthTokenError(error)) {
        return res.status(authErrorStatus(error)).json({ error: 'UNAUTHORIZED' });
      }

      const message = error?.message || 'Unable to create deployment.';
      if (entitlementError(error)) return res.status(409).json({ error: message, message: 'Your workspace has reached its published lesson limit. Existing lessons and drafts are safe. Archive a lesson or upgrade to publish another.' });
      const validationError = [
        'INVALID_MANIFEST',
        'INVALID_PROJECT_SNAPSHOT',
        'PROJECT_MANIFEST_MISMATCH',
        'UNSUPPORTED_MANIFEST_VERSION',
      ].includes(message);

      console.error('Create deployment failed:', error);
      return res.status(validationError ? 400 : 500).json({
        error: validationError ? message : 'DEPLOYMENT_CREATE_FAILED',
        message,
      });
    }
  });

  // platformDemoLessons is the single source of truth for public demo
  // eligibility and metadata. Deployments contain only the playable lesson.
  app.get('/api/demo-deployments', async (_req: Request, res: Response) => {
    try {
      const demoSnapshot = await adminFirestore.collection(DEMO_LESSONS).where('status', '==', 'published').get();
      const demoRecords = demoSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })) as Array<Record<string, any>>;
      const deploymentSnapshots = await Promise.all(demoRecords.map((demo) => adminFirestore.collection(COLLECTION).doc(String(demo.deploymentId || '')).get()));
      const records = deploymentSnapshots.filter((doc) => doc.exists).map((doc) => ({ id: doc.id, ...doc.data() })) as StoredDeployment[];
      const owners = await Promise.all([...new Set(records.map((record) => record.ownerUid))].map((uid) => adminFirestore.collection('users').doc(uid).get()));
      const platformOwners = new Set(owners.filter((owner) => owner.data()?.accountScope === 'platform' || owner.data()?.accountRole === 'platform_admin').map((owner) => owner.id));
      const deployments = records.flatMap((record) => {
        const demo = demoRecords.find((item) => item.deploymentId === record.id);
        if (!demo || record.status !== 'published' || !platformOwners.has(record.ownerUid)) return [];
        const { id: _demoId, deploymentId: _deploymentId, status: _status, createdBy: _createdBy, ...metadata } = demo;
        return [publicDeployment({ ...record, demo: { enabled: true, ...metadata } })];
      }).sort((a, b) => (a.demo?.landingOrder ?? 999) - (b.demo?.landingOrder ?? 999));
      return res.json({ deployments });
    } catch (error) {
      console.error('List demo deployments failed:', error);
      return res.status(500).json({ error: 'DEMO_LIST_FAILED', message: 'Unable to load demo lessons.' });
    }
  });

  app.post('/api/demo-deployments/:deploymentId/session', async (req: Request, res: Response) => {
    try { await verifyAIAppCheck(req); } catch (error) { return res.status(error instanceof AIProtectionError ? error.status : 503).json({ error: 'App verification failed. Please refresh and retry.' }); }
    const client = demoClientKey(req);

    const snap = await adminFirestore.collection(COLLECTION).doc(req.params.deploymentId).get();
    if (!snap.exists) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });
    const record = snap.data() as StoredDeployment;
    const owner = await adminFirestore.collection('users').doc(record.ownerUid).get();
    const demoSnapshot = await adminFirestore.collection(DEMO_LESSONS).where('deploymentId', '==', req.params.deploymentId).limit(1).get();
    const demo = demoSnapshot.docs[0]?.data();
    if (record.status !== 'published' || demo?.status !== 'published' || !['platform', 'platform_admin'].includes(String(owner.data()?.accountScope || owner.data()?.accountRole))) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });

    const now = Date.now();
    const sessionId = `demo_${randomUUID().replaceAll('-', '')}`;
    await adminFirestore.collection('platformDemoSessions').doc(sessionId).set({ sessionId, deploymentId: record.id, startedAt: now, lastActivityAt: now, expiresAt: now + DEMO_SESSION_TTL_MS, clientKeyHash: client.hash, watchPercent: 0, watchedSeconds: 0, completedInteractionIds: [], deviceType: String(req.body?.deviceType || 'unknown').slice(0, 20) });
    setDemoClientCookie(res, client.raw);
    return res.status(201).json({ sessionId, deployment: publicDeployment(record), expiresAt: now + DEMO_SESSION_TTL_MS });
  });

  app.post('/api/demo-sessions/:sessionId/activity', async (req: Request, res: Response) => {
    if (Number(req.headers['content-length'] || 0) > 32 * 1024) {
      return res.status(413).json({ error: 'DEMO_ACTIVITY_TOO_LARGE', message: 'The demo activity payload is too large.' });
    }
    if (JSON.stringify(req.body ?? null).length > 32 * 1024) {
      return res.status(413).json({ error: 'DEMO_ACTIVITY_TOO_LARGE', message: 'The demo activity payload is too large.' });
    }
    const client = demoClientKey(req);
    if (!validDemoActivityBody(req.body)) {
      return res.status(400).json({ error: 'INVALID_DEMO_ACTIVITY', message: 'The demo activity payload is invalid.' });
    }

    const ref = adminFirestore.collection('platformDemoSessions').doc(req.params.sessionId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'DEMO_SESSION_NOT_FOUND' });
    const current = snap.data() || {};
    const now = Date.now();
    if (Number(current.expiresAt || 0) <= now) return res.status(410).json({ error: 'DEMO_SESSION_EXPIRED' });
    if (current.clientKeyHash !== client.hash) return res.status(403).json({ error: 'DEMO_SESSION_ACCESS_DENIED' });

    const deployment = await adminFirestore.collection(COLLECTION).doc(String(current.deploymentId || '')).get();
    if (!deployment.exists) return res.status(404).json({ error: 'DEMO_NOT_FOUND' });
    const deploymentData = deployment.data() as StoredDeployment;
    const interactionIds = new Set((deploymentData.manifest?.interactions || []).map((interaction) => interaction.id));
    const evidence = req.body.evidence || {};
    const event = req.body.interactionEvent;
    if (event && !interactionIds.has(event.interactionId)) return res.status(400).json({ error: 'INVALID_DEMO_INTERACTION' });
    const currentTime = finiteNumber(evidence.currentTime, 0, 24 * 60 * 60) ?? Number(current.watchPercent || 0);
    const furthestWatchedTime = finiteNumber(evidence.furthestWatchedTime, 0, 24 * 60 * 60) ?? currentTime;
    const activePlaybackSeconds = finiteNumber(evidence.activePlaybackSeconds, 0, DEMO_MAX_SESSION_LIFETIME_MS / 1000) ?? Number(current.watchedSeconds || 0);
    const completed = Array.isArray(current.completedInteractionIds) ? current.completedInteractionIds : [];
    const nextCompleted = event?.event === 'completed' && event.interactionId ? [...new Set([...completed, event.interactionId])].slice(0, DEMO_MAX_COMPLETED_INTERACTIONS) : completed;
    const hardExpiry = Number(current.startedAt || now) + DEMO_MAX_SESSION_LIFETIME_MS;
    const expiresAt = Math.min(now + DEMO_SESSION_TTL_MS, hardExpiry);
    await ref.set({ lastActivityAt: now, expiresAt, watchPercent: Math.max(0, Math.min(100, currentTime, furthestWatchedTime)), watchedSeconds: Math.max(0, activePlaybackSeconds), completedInteractionIds: nextCompleted }, { merge: true });
    return res.json({ ok: true, expiresAt });
  });

  /** Public immutable runtime lookup used by /embed/:deploymentId. */
  app.get('/api/deployments/:deploymentId', async (req: Request, res: Response) => {
    try {
      const snap = await adminFirestore
        .collection(COLLECTION)
        .doc(req.params.deploymentId)
        .get();

      if (!snap.exists) {
        return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
      }

      const record = snap.data() as StoredDeployment;
      if (record.status !== 'published') {
        return res.status(410).json({ error: 'DEPLOYMENT_ARCHIVED' });
      }

      const actor = await requireAuthenticatedUser(req);
      const sessionId = String(req.header('x-learner-session-id') || '').trim();
      const session = sessionId ? await adminFirestore.collection('publishedVideoLearnerSessions').doc(sessionId).get() : null;
      const validLearnerSession = Boolean(session?.exists && session.data()?.deploymentId === record.id && session.data()?.learnerId === actor.uid);
      if (validLearnerSession && session?.data()?.assignmentId && !await hasDirectLessonAssignment(actor.uid, record.id)) return res.status(403).json({ error: 'DEPLOYMENT_ACCESS_DENIED', message: 'Your assigned lesson is no longer available.' });
      if (validLearnerSession && session?.data()?.inviteId && !await hasDirectLessonAssignment(actor.uid, record.id)) {
        const invitation = (await adminFirestore.collection('publishedVideoInvites').doc(session.data()!.inviteId).get()).data();
        if (!invitation || invitation.status !== 'redeemed' || invitation.learnerUid !== actor.uid) return res.status(403).json({ error: 'DEPLOYMENT_ACCESS_DENIED', message: 'Your invitation access is no longer available.' });
      }
      if (actor.uid !== record.ownerUid && !validLearnerSession) return res.status(403).json({ error: 'DEPLOYMENT_ACCESS_DENIED', message: 'Verify your learning access before opening this lesson.' });
      if (validLearnerSession && actor.uid !== record.ownerUid && record.exampleLearnerUid !== actor.uid) await countLearnerStart(await workspaceForCreator(record.ownerUid), actor.uid, () => {});

      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({ ...publicDeployment(record), ...(validLearnerSession && session?.data()?.evidence ? { learnerEvidence: session.data()!.evidence } : {}) });
    } catch (error: any) {
      if (entitlementError(error)) return res.status(409).json({ error: 'MONTHLY_LEARNER_LIMIT', message: 'This workspace has reached its monthly new learner limit. Existing learners in this billing period can continue.' });
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json({ error: error.message, message: 'Sign in again to open this lesson.' });
      console.error('Read deployment failed:', error);
      return res.status(500).json({
        error: 'DEPLOYMENT_READ_FAILED',
        message: error?.message || 'Unable to load deployment.',
      });
    }
  });

  /** Author-only deployment history for the Publish UI. */
  app.get('/api/deployments', async (req: Request, res: Response) => {
    try {
      const ownerUid = await requireAuthenticatedUid(req);
      const projectId = String(req.query.projectId || '').trim();

      if (!projectId) {
        return res.status(400).json({ error: 'PROJECT_ID_REQUIRED' });
      }

      const query = await adminFirestore
        .collection(COLLECTION)
        .where('ownerUid', '==', ownerUid)
        .where('projectId', '==', projectId)
        .get();

      const deployments = query.docs
        .filter(doc => !doc.data().exampleLearnerUid)
        .map((doc) => summary(doc.data() as StoredDeployment))
        .sort((a, b) => b.createdAt - a.createdAt);

      return res.json({ deployments });
    } catch (error: any) {
      if (isAuthTokenError(error)) {
        return res.status(authErrorStatus(error)).json({ error: 'UNAUTHORIZED' });
      }

      console.error('List deployments failed:', error);
      return res.status(500).json({ error: 'DEPLOYMENT_LIST_FAILED' });
    }
  });

  /** Archive stops future launches without mutating the published snapshot. */
  app.post('/api/deployments/:deploymentId/archive', async (req: Request, res: Response) => {
    try {
      const ownerUid = await requireAuthenticatedUid(req);
      const ref = adminFirestore.collection(COLLECTION).doc(req.params.deploymentId);
      const snap = await ref.get();

      if (!snap.exists) {
        return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
      }

      const record = snap.data() as StoredDeployment;
      if (record.ownerUid !== ownerUid) {
        return res.status(403).json({ error: 'FORBIDDEN' });
      }

      await ref.update({ status: 'archived', updatedAt: Date.now() });
      return res.json({ status: 'archived' });
    } catch (error: any) {
      if (isAuthTokenError(error)) {
        return res.status(authErrorStatus(error)).json({ error: 'UNAUTHORIZED' });
      }

      console.error('Archive deployment failed:', error);
      return res.status(500).json({ error: 'DEPLOYMENT_ARCHIVE_FAILED' });
    }
  });
}
