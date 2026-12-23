import { checkpointRevision } from '../../../domain/src/project/checkpointRevision';
import { publicDeployment } from './deploymentRoutes';
import { checkpointRevisionHistory } from './checkpointRevisionHistory';
import { hasDirectLessonAssignment } from './lessonAssignments';
import { assertCanSharePublishedLesson } from './publishedLessonSharing';
import { assertLessonLease, lessonLease, LessonLockError } from './lessonSessionLocks';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { isAuthTokenError, authErrorStatus } from './auth';
import { assertAccountActive, AccountAccessError } from './accountStatus';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { lessonInviteEmail, lessonAccessCodeEmail, sendEmail } from './emailTemplates';
import { AccessProtectionError, clientIp, consumeLimits, protectBurst } from './accessProtection';
import { preparePasswordlessUser } from './passwordlessAuth';
import { countLearnerStart, entitlementError, workspaceForCreator } from './entitlements';
import { evaluatePublishedVideoCompletion, type InteractionAttemptEvidence, type LearnerRuntimeEvidence, type PublishedVideoManifest } from '../../../domain/src/publishing';

const DEPLOYMENTS = 'publishedVideoDeployments';
const INVITES = 'publishedVideoInvites';
const ACTIVITIES = 'publishedVideoInviteActivities';
const LEARNER_SESSIONS = 'publishedVideoLearnerSessions';
const LEARNER_ATTEMPTS = 'publishedVideoLearnerAttempts';
const INTERACTION_EVENTS = 'publishedVideoInteractionEvents';
const ACCESS_CHALLENGES = 'publishedVideoAccessChallenges';
const MAX_RECIPIENTS_PER_BATCH = 500;
const DELIVERY_CONCURRENCY = 10;
const MIN_EXPIRY_MS = 60 * 60 * 1000;
const MAX_EXPIRY_MS = 90 * 24 * 60 * 60 * 1000;
const inviteOtpLimits = new Map<string, { count: number; resetAt: number }>();

type InviteStatus = 'pending' | 'sent' | 'redeemed' | 'expired' | 'revoked' | 'failed';

interface LearnerInvite {
  assignedByUid?: string;
  assignedByName?: string;
  id: string;
  deploymentId: string;
  ownerUid: string;
  projectId: string;
  orgId?: string;
  recipientEmail: string;
  recipientName: string;
  tokenHash: string;
  status: InviteStatus;
  expiresAt: number;
  createdAt: number;
  updatedAt: number;
  sentAt?: number;
  redeemedAt?: number;
  learnerUid?: string;
  lastActivityAt?: number;
  accessChallengeId?: string;
}

function emptyEvidence(): LearnerRuntimeEvidence {
  return {
    currentTime: 0,
    furthestWatchedTime: 0,
    activePlaybackSeconds: 0,
    interactionAttempts: {},
  };
}

export function normalizeEvidence(value: unknown, manifest: PublishedVideoManifest): LearnerRuntimeEvidence {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const duration = Math.max(0, Number(manifest.media.duration) || 0);
  const validIds = new Set(manifest.interactions.map((interaction) => interaction.id));
  const rawAttempts = source.interactionAttempts && typeof source.interactionAttempts === 'object'
    ? source.interactionAttempts as Record<string, unknown>
    : {};
  const interactionAttempts: LearnerRuntimeEvidence['interactionAttempts'] = {};

  Object.entries(rawAttempts).slice(0, 1000).forEach(([interactionId, rawAttempt]) => {
    if (!validIds.has(interactionId) || !rawAttempt || typeof rawAttempt !== 'object') return;
    const attempt = rawAttempt as Record<string, unknown>;
    const score = Number(attempt.score);
    interactionAttempts[interactionId] = {
      interactionId,
      attempts: Math.min(50, Math.max(0, Math.floor(Number(attempt.attempts) || 0))),
      completed: Boolean(attempt.completed),
      ...(typeof attempt.correct === 'boolean' ? { correct: attempt.correct } : {}),
      ...(Number.isFinite(score) ? { score: Math.min(1, Math.max(0, score)) } : {}),
      ...(Number.isFinite(Number(attempt.completedAt)) ? { completedAt: Number(attempt.completedAt) } : {}),
      ...(attempt.response !== undefined ? { response: attempt.response } : {}),
      ...(attempt.prediction && typeof attempt.prediction === 'object' && typeof (attempt.prediction as Record<string, unknown>).selectedOptionId === 'string' ? { prediction: attempt.prediction as InteractionAttemptEvidence['prediction'] } : {}),
    };
  });

  const boundedTime = (value: unknown) => Math.min(duration, Math.max(0, Number(value) || 0));
  return {
    currentTime: boundedTime(source.currentTime),
    furthestWatchedTime: boundedTime(source.furthestWatchedTime),
    activePlaybackSeconds: Math.max(0, Math.min(24 * 60 * 60, Number(source.activePlaybackSeconds) || 0)),
    interactionAttempts,
  };
}

export function mergeEvidence(
  stored: LearnerRuntimeEvidence,
  incoming: LearnerRuntimeEvidence,
): LearnerRuntimeEvidence {
  const interactionAttempts = { ...stored.interactionAttempts };
  Object.entries(incoming.interactionAttempts).forEach(([interactionId, incomingAttempt]) => {
    const storedAttempt = interactionAttempts[interactionId];
    interactionAttempts[interactionId] = !storedAttempt || incomingAttempt.attempts >= storedAttempt.attempts
      ? { ...storedAttempt, ...incomingAttempt, completed: Boolean(storedAttempt?.completed || incomingAttempt.completed) }
      : storedAttempt;
  });

  return {
    currentTime: incoming.currentTime,
    furthestWatchedTime: Math.max(stored.furthestWatchedTime, incoming.furthestWatchedTime),
    activePlaybackSeconds: Math.max(stored.activePlaybackSeconds || 0, incoming.activePlaybackSeconds || 0),
    interactionAttempts,
  };
}

function sessionStatus(evaluation: ReturnType<typeof evaluatePublishedVideoCompletion>) {
  if (evaluation.passed) return 'Passed';
  if (evaluation.requirementsSatisfied) return 'Completed';
  if (evaluation.completed) return 'Needs Review';
  return 'In Progress';
}

function sessionAnswers(evidence: LearnerRuntimeEvidence, manifest: PublishedVideoManifest) {
  const gradedIds = new Set(manifest.scoring.gradedInteractionIds);
  return Object.values(evidence.interactionAttempts)
    .filter((attempt) => attempt.completed && gradedIds.has(attempt.interactionId))
    .map((attempt) => ({
      questionId: attempt.interactionId,
      isCorrect: Boolean(attempt.correct),
      learnerChoice: 'Recorded in interaction attempt',
      submittedAt: attempt.completedAt || Date.now(),
    }));
}

function safeAnalyticsValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.slice(0, 2_000);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => safeAnalyticsValue(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined && typeof item !== 'function')
        .slice(0, 50)
        .map(([key, item]) => [key.slice(0, 120), safeAnalyticsValue(item, depth + 1)]),
    );
  }
  return String(value).slice(0, 2_000);
}

function normalizeInteractionEvent(value: unknown, manifest: PublishedVideoManifest) {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const event = source.event === 'presented' || source.event === 'completed' ? source.event : null;
  const interactionId = typeof source.interactionId === 'string' ? source.interactionId : '';
  const interaction = manifest.interactions.find((item) => item.id === interactionId);
  if (!event || !interaction) return null;
  const duration = Math.max(0, Number(manifest.media.duration) || 0);
  const boundedTime = (input: unknown, fallback: number) => Math.min(duration, Math.max(0, Number(input) || fallback));
  const score = Number(source.score);
  return {
    event,
    interactionId,
    interactionType: interaction.type,
    interactionTimestamp: boundedTime(interaction.timestamp, 0),
    mediaTime: boundedTime(source.mediaTime, interaction.timestamp),
    clientEventAt: Number.isFinite(Number(source.eventAt)) ? Number(source.eventAt) : null,
    ...(typeof source.submissionId === 'string' && /^[a-f0-9-]{36}$/i.test(source.submissionId) ? { submissionId: source.submissionId } : {}),
    ...(typeof source.answerSeconds === 'number' && Number.isFinite(source.answerSeconds) ? { answerSeconds: Math.max(0, Math.min(3600, source.answerSeconds)) } : {}),
    attemptNumber: Math.min(50, Math.max(0, Math.floor(Number(source.attemptNumber) || 0))),
    ...(typeof source.correct === 'boolean' ? { correct: source.correct } : {}),
    ...(Number.isFinite(score) ? { score: Math.min(1, Math.max(0, score)) } : {}),
    ...(source.response !== undefined ? { response: safeAnalyticsValue(source.response) } : {}),
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function maskedEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

function inviteOtpRateLimited(key: string): boolean {
  const now = Date.now();
  const record = inviteOtpLimits.get(key);
  if (!record || record.resetAt <= now) { inviteOtpLimits.set(key, { count: 1, resetAt: now + 60 * 60 * 1000 }); return false; }
  if (record.count >= 5) return true;
  record.count += 1;
  return false;
}

function cleanEmail(value: unknown): string {
  const email = String(value || '').trim().toLowerCase();
  return email.includes('@') && email.length <= 320 ? email : '';
}

function appOrigin(req: Request): string {
  const configured = String(process.env.APP_ORIGIN || '').trim().replace(/\/$/, '');
  if (configured) return configured;
  return `${req.protocol}://${req.get('host')}`;
}

function inviteError(status: number, error: string, message: string) {
  return { status, error, message };
}

async function mapWithConcurrency<Input, Output>(
  items: Input[],
  limit: number,
  worker: (item: Input) => Promise<Output>,
): Promise<Output[]> {
  const results = new Array<Output>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index]);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => runWorker()),
  );
  return results;
}

async function findInvite(token: string): Promise<LearnerInvite | null> {
  const tokenHash = hashToken(token);
  const snapshot = await adminFirestore
    .collection(INVITES)
    .where('tokenHash', '==', tokenHash)
    .limit(1)
    .get();

  if (snapshot.empty) return null;
  return { ...snapshot.docs[0].data(), id: snapshot.docs[0].id } as LearnerInvite;
}

async function sendWithResend(input: {
  email: string;
  name: string;
  lessonTitle: string;
  inviteUrl: string;
  expiresAt: number;
  orgId?: string;
  ownerUid: string;
  inviterName?: string;
}): Promise<void> {
  await sendEmail({ ...lessonInviteEmail(input), to: input.email });
}

async function createInviteAccessCode(invite: LearnerInvite) {
  const id = `iac_${randomUUID().replaceAll('-', '')}`;
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await adminFirestore.runTransaction(async transaction => {
    const ref = adminFirestore.collection(INVITES).doc(invite.id);
    const current = (await transaction.get(ref)).data() as LearnerInvite | undefined;
    if (!current || !isOpenable(current)) throw new Error('INVITE_UNAVAILABLE');
    transaction.set(adminFirestore.collection(ACCESS_CHALLENGES).doc(id), { id, kind: 'email-code', inviteId: invite.id, deploymentId: invite.deploymentId, email: invite.recipientEmail, tokenHash: hashToken(`${id}:${code}`), expiresAt: Date.now() + 15 * 60 * 1000, attempts: 0 });
    transaction.update(ref, { accessChallengeId: id });
  });
  return { challengeId: id, code };
}

function isUsable(invite: LearnerInvite): boolean {
  return invite.status === 'sent' && invite.expiresAt > Date.now();
}

function isOpenable(invite: LearnerInvite): boolean {
  return isUsable(invite) || invite.status === 'redeemed';
}

export function registerLearnerInviteRoutes(app: Express) {
  app.post('/api/deployments/:deploymentId/invites', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const deploymentId = String(req.params.deploymentId || '').trim();
      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(deploymentId).get();
      if (!deploymentSnap.exists) return res.status(404).json(inviteError(404, 'DEPLOYMENT_NOT_FOUND', 'The published lesson was not found.'));

      const deployment = deploymentSnap.data() as { ownerUid: string; projectId: string; orgId?: string; status?: string; creatorName?: string; manifest: { project: { title: string } } };
      await assertCanSharePublishedLesson(req.user!, deployment);
      const ownerUid = deployment.ownerUid;

      const body = req.body as { recipients?: Array<{ email?: string; name?: string }>; expiresAt?: number };
      const recipients = (body.recipients || [])
        .map((recipient) => ({ email: cleanEmail(recipient.email), name: String(recipient.name || '').trim().slice(0, 120) }))
        .filter((recipient) => recipient.email);
      const deduplicated = Array.from(new Map(recipients.map((recipient) => [recipient.email, recipient])).values());
      if (!deduplicated.length || deduplicated.length > MAX_RECIPIENTS_PER_BATCH) {
        return res.status(400).json(inviteError(400, 'INVALID_RECIPIENTS', `Provide between 1 and ${MAX_RECIPIENTS_PER_BATCH} valid recipients.`));
      }

      const requestedExpiry = Number(body.expiresAt);
      const expiresAt = Number.isFinite(requestedExpiry) ? requestedExpiry : Date.now() + 7 * 24 * 60 * 60 * 1000;
      if (expiresAt < Date.now() + MIN_EXPIRY_MS || expiresAt > Date.now() + MAX_EXPIRY_MS) {
        return res.status(400).json(inviteError(400, 'INVALID_EXPIRY', 'Invite expiry must be between one hour and ninety days from now.'));
      }

      const now = Date.now();
      const results = await mapWithConcurrency(deduplicated, DELIVERY_CONCURRENCY, async (recipient) => {
        const id = `inv_${randomUUID().replaceAll('-', '')}`;
        const token = randomBytes(32).toString('base64url');
        const invite: LearnerInvite = {
          id,
          deploymentId,
          ownerUid,
          assignedByUid: req.user!.uid,
          assignedByName: req.user!.displayName || req.user!.email || '',
          projectId: deployment.projectId,
          recipientEmail: recipient.email,
          recipientName: recipient.name,
          tokenHash: hashToken(token),
          status: 'pending',
          expiresAt,
          createdAt: now,
          updatedAt: now,
          ...(deployment.orgId ? { orgId: deployment.orgId } : {}),
        };
        const inviteRef = adminFirestore.collection(INVITES).doc(id);
        await inviteRef.set(invite);
        const finishDelivery = (status: 'sent' | 'failed') => adminFirestore.runTransaction(async transaction => {
          const current = (await transaction.get(inviteRef)).data();
          if (current?.status !== 'pending') return false;
          const updatedAt = Date.now();
          transaction.update(inviteRef, {status, updatedAt, ...(status === 'sent' ? {sentAt: updatedAt} : {})});
          return true;
        });

        try {
          await sendWithResend({
            orgId: deployment.orgId,
            ownerUid,
            inviterName: req.user!.displayName || req.user!.email || 'Your lesson creator',
            email: recipient.email,
            name: recipient.name,
            lessonTitle: deployment.manifest.project.title,
            inviteUrl: `${appOrigin(req)}/invite/${token}`,
            expiresAt,
          });
          if (!await finishDelivery('sent')) return { email: recipient.email, status: 'failed' as const, error: 'Invitation is no longer pending.' };
          return { email: recipient.email, status: 'sent' as const };
        } catch (error) {
          await finishDelivery('failed');
          return { email: recipient.email, status: 'failed' as const, error: error instanceof Error ? error.message : 'Delivery failed.' };
        }
      });

      return res.status(201).json({ results, expiresAt });
    } catch (error) {
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json(inviteError(401, 'UNAUTHORIZED', 'Sign in to send learner invitations.'));
      const failure = error as Error & { status?: number };
      if (failure.status) return res.status(failure.status).json(inviteError(failure.status, 'FORBIDDEN', failure.message));
      console.error('Create learner invites failed:', error);
      return res.status(500).json(inviteError(500, 'INVITE_CREATE_FAILED', 'Unable to create learner invitations.'));
    }
  });

  app.get('/api/invites/:token/metadata', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const invite = await findInvite(String(req.params.token || ''));
      if (!invite || !isOpenable(invite)) return res.status(404).json(inviteError(404, 'INVITE_NOT_FOUND', 'This learning link is invalid or expired.'));
      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(invite.deploymentId).get();
      if (!deployment.exists || deployment.data()?.status !== 'published') return res.status(404).json(inviteError(404, 'DEPLOYMENT_NOT_FOUND', 'This lesson is unavailable.'));
      const data = deployment.data() as { creatorName?: string; manifest?: { project?: { title?: string }; media?: { duration?: number } } };
      let signedInMatches = false;
      if (req.headers.authorization?.startsWith('Bearer ')) {
        const actor = await adminAuth.verifyIdToken(req.headers.authorization.slice(7), true).catch(() => null);
        signedInMatches = Boolean(actor?.email_verified && cleanEmail(actor.email) === invite.recipientEmail);
      }
      return res.json({
        title: String(data.manifest?.project?.title || 'Interactive lesson'),
        author: String(data.creatorName || 'VLearn creator'),
        duration: Math.max(0, Number(data.manifest?.media?.duration) || 0),
        email: maskedEmail(invite.recipientEmail),
        status: invite.status,
        signedInMatches,
      });
    } catch (error) {
      console.error('Read invite metadata failed:', error);
      return res.status(500).json(inviteError(500, 'INVITE_METADATA_FAILED', 'Unable to load lesson details.'));
    }
  });

  app.post('/api/invites/:token/access/request', async (req: Request, res: Response) => {
    try {
      const invite = await findInvite(String(req.params.token || ''));
      if (!invite || !isOpenable(invite)) return res.status(404).json(inviteError(404, 'INVITE_NOT_FOUND', 'This learning link is invalid or expired.'));
      if (inviteOtpRateLimited(`${req.ip}:${invite.id}`)) return res.status(429).json(inviteError(429, 'RATE_LIMITED', 'Try again in a little while.'));
      protectBurst(`invite-email:${clientIp(req)}`, 10);
      await consumeLimits([{ key: `invite-code-cooldown:${invite.id}`, max: 1, windowMs: 60_000 }, { key: `email:${invite.recipientEmail}`, max: 5, windowMs: 3600_000 }, { key: `invite-email-ip:${clientIp(req)}`, max: 20, windowMs: 3600_000 }, { key: 'auth-global', max: 500, windowMs: 3600_000 }]);
      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(invite.deploymentId).get();
      if (!deployment.exists || deployment.data()?.status !== 'published') return res.status(404).json(inviteError(404, 'DEPLOYMENT_NOT_FOUND', 'This lesson is unavailable.'));
      const { challengeId, code } = await createInviteAccessCode(invite);
      await sendEmail({ ...lessonAccessCodeEmail({ lessonTitle: String(deployment.data()?.manifest?.project?.title || 'your lesson'), code }), to: invite.recipientEmail });
      return res.status(202).json({ challengeId, email: maskedEmail(invite.recipientEmail), expiresInSeconds: 900 });
    } catch (error) {
      if (error instanceof AccessProtectionError) return res.status(error.status).json({ message: error.message });
      console.error('Request invite access code failed:', error);
      return res.status(500).json(inviteError(500, 'INVITE_ACCESS_REQUEST_FAILED', 'Unable to send a verification code.'));
    }
  });

  app.post('/api/invites/:token/redeem', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const invite = await findInvite(String(req.params.token || ''));
      if (!invite || !isOpenable(invite)) return res.status(410).json(inviteError(410, 'INVITE_UNAVAILABLE', 'This invitation has expired or access was revoked. Ask the inviter for a new invitation.'));
      const deploymentRef = adminFirestore.collection(DEPLOYMENTS).doc(invite.deploymentId);
      const deployment = await deploymentRef.get();
      if (!deployment.exists || deployment.data()?.status !== 'published') return res.status(404).json(inviteError(404, 'DEPLOYMENT_NOT_FOUND', 'This lesson is unavailable.'));
      const authorization = req.headers.authorization;
      let user;
      let challengeRef: FirebaseFirestore.DocumentReference | undefined;
      const code = String(req.body?.code || '');
      const challengeId = String(req.body?.challengeId || '');
      const validChallenge = (value: any) => value && value.kind === 'email-code' && value.inviteId === invite.id && value.email === invite.recipientEmail && value.deploymentId === invite.deploymentId && !value.consumedAt && value.expiresAt > Date.now() && value.attempts < 5 && /^\d{6}$/.test(code) && value.tokenHash === hashToken(`${challengeId}:${code}`);
      if (authorization) {
        const decoded = await adminAuth.verifyIdToken(authorization.replace(/^Bearer\s+/i, ''), true);
        if (decoded.firebase?.sign_in_provider === 'password') return res.status(401).json(inviteError(401, 'PASSWORD_AUTH_DISABLED', 'Request an email verification code to continue.'));
        if (!decoded.email_verified || cleanEmail(decoded.email) !== invite.recipientEmail) return res.status(403).json(inviteError(403, 'EMAIL_MISMATCH', 'Sign in with the email address that received this invitation.'));
        user = await adminAuth.getUser(decoded.uid);
      } else {
        protectBurst(`invite-code-verify:${clientIp(req)}`, 30);
        if (!/^iac_[A-Za-z0-9]+$/.test(challengeId)) return res.status(403).json(inviteError(403, 'INVALID_ACCESS_CODE', 'Request a verification code to continue.'));
        challengeRef = adminFirestore.collection(ACCESS_CHALLENGES).doc(challengeId);
        const valid = await adminFirestore.runTransaction(async transaction => {
          const [challenge, current] = await Promise.all([transaction.get(challengeRef!), transaction.get(adminFirestore.collection(INVITES).doc(invite.id))]);
          const value = challenge.data();
          if (current.data()?.accessChallengeId !== challengeId) return false;
          if (!validChallenge(value)) {
            if (value?.kind === 'email-code' && !value.consumedAt && value.expiresAt > Date.now() && value.attempts < 5) transaction.update(challengeRef!, { attempts: value.attempts + 1 });
            return false;
          }
          return true;
        });
        if (!valid) return res.status(403).json(inviteError(403, 'INVALID_ACCESS_CODE', 'This code is incorrect, expired, already used, or has too many attempts. Request a new code if needed.'));
        try { user = await adminAuth.getUserByEmail(invite.recipientEmail); }
        catch (error: any) {
          if (error?.code !== 'auth/user-not-found') throw error;
          try { user = await adminAuth.createUser({ email: invite.recipientEmail, emailVerified: true, displayName: invite.recipientName || undefined }); }
          catch (creationError: any) {
            if (creationError?.code !== 'auth/email-already-exists') throw creationError;
            user = await adminAuth.getUserByEmail(invite.recipientEmail);
          }
        }
      }
      if (user.disabled) return res.status(403).json(inviteError(403, 'ACCOUNT_DISABLED', 'Your account is disabled. Contact support.'));
      const uid = user.uid;
      const profileRef = adminFirestore.collection('users').doc(uid);
      const profileSnapshot = await profileRef.get();
      const profile = profileSnapshot.data();
      await assertAccountActive(uid, profile);
      const role = profile?.accountRole || user.customClaims?.role || 'individual_learner';
      const persona = profile?.persona || (role.endsWith('_learner') ? 'student' : 'educator');
      const now = Date.now();
      const inviteRef = adminFirestore.collection(INVITES).doc(invite.id);
      const sessionRef = adminFirestore.collection(LEARNER_SESSIONS).doc(invite.id);
      // Keep the identity's existing claims. Lesson access never assigns workspace membership.
      const preservedClaims = authorization ? user.customClaims || {} : await preparePasswordlessUser(user);
      const { passwordChangeRequired: _legacy, ...currentClaims } = preservedClaims;
      const customToken = authorization ? undefined : await adminAuth.createCustomToken(uid, { ...currentClaims, role, persona, inviteId: invite.id, deploymentId: invite.deploymentId });
      let openedDeployment: ReturnType<typeof publicDeployment> | undefined;
      await countLearnerStart(await workspaceForCreator(invite.ownerUid), uid, async transaction => {
        const [current, session, currentChallenge, currentDeployment, currentProfile] = await Promise.all([
          transaction.get(inviteRef), transaction.get(sessionRef), challengeRef ? transaction.get(challengeRef) : Promise.resolve(null), transaction.get(deploymentRef), transaction.get(profileRef),
        ]);
        const latest = current.data() as LearnerInvite | undefined;
        if (!latest || !isOpenable(latest) || latest.recipientEmail !== invite.recipientEmail || (latest.status === 'redeemed' && latest.learnerUid !== uid)) throw new Error('INVITE_UNAVAILABLE');
        if (!currentDeployment.exists || currentDeployment.data()?.status !== 'published') throw new Error('INVITE_UNAVAILABLE');
        openedDeployment = { ...publicDeployment({ ...currentDeployment.data(), id: currentDeployment.id } as any), learnerEvidence: session.data()?.evidence || emptyEvidence() };
        if (challengeRef && (latest.accessChallengeId !== challengeId || !validChallenge(currentChallenge?.data()))) throw new Error('INVALID_ACCESS_CODE');
        if (session.exists && session.data()?.learnerId !== uid) throw new Error('INVITE_UNAVAILABLE');
        if (challengeRef) transaction.update(challengeRef, { consumedAt: now });
        if (currentProfile.exists && currentProfile.data()?.passwordChangeRequired) transaction.update(profileRef, { passwordChangeRequired: false });
        if (!currentProfile.exists) transaction.create(profileRef, { uid, email: invite.recipientEmail, displayName: user.displayName || invite.recipientName || invite.recipientEmail.split('@')[0], accountRole: role, accountScope: role.startsWith('organization_') ? 'organization' : 'individual', ...(user.customClaims?.orgId ? { orgId: user.customClaims.orgId } : {}), persona, onboardingCompleted: true, credits: 0, subscriptionTier: 'free', exampleLessonsProvisioning: 'pending', createdAt: new Date(now).toISOString() });
        transaction.update(inviteRef, { status: 'redeemed', learnerUid: uid, redeemedAt: latest.redeemedAt || now, lastActivityAt: now, updatedAt: now });
        if (!session.exists) transaction.create(sessionRef, { sessionId: invite.id, inviteId: invite.id, deploymentId: invite.deploymentId, projectId: invite.projectId, creatorId: invite.ownerUid, orgId: invite.orgId || null, learnerId: uid, learnerEmail: invite.recipientEmail, learnerName: user.displayName || invite.recipientName || invite.recipientEmail.split('@')[0], status: 'In Progress', score: 0, timeSpentSeconds: 0, answers: [], evidence: emptyEvidence(), startedAt: now, lastActivityAt: now, createdAt: now, updatedAt: now });
      });
      if (!profileSnapshot.exists && !user.customClaims?.role) await adminAuth.setCustomUserClaims(uid, { ...currentClaims, role, persona });
      return res.json({ ...(customToken ? { customToken } : {}), sessionId: invite.id, deploymentId: invite.deploymentId, deployment: openedDeployment });
    } catch (error: any) {
      if (error instanceof AccountAccessError) return res.status(403).json(inviteError(403, error.message, 'Account or organization access is suspended. Contact your administrator.'));
      if (error instanceof AccessProtectionError) return res.status(error.status).json({ message: error.message });
      if (error?.message === 'INVALID_ACCESS_CODE') return res.status(403).json(inviteError(403, error.message, 'This code was replaced, already used, or expired. Request a new code.'));
      if (error?.message === 'INVITE_UNAVAILABLE') return res.status(410).json(inviteError(410, error.message, 'This invitation is no longer available. Ask the inviter for access.'));
      if (String(error?.code || '').startsWith('auth/')) return res.status(401).json(inviteError(401, 'UNAUTHORIZED', 'Sign in again or request a new email verification code.'));
      if (entitlementError(error)) return res.status(409).json(inviteError(409, 'MONTHLY_LEARNER_LIMIT', 'This workspace has reached its monthly new learner limit. Existing learners can continue their lessons.'));
      console.error('Redeem learner invite failed:', error);
      return res.status(500).json(inviteError(500, 'INVITE_REDEEM_FAILED', 'Unable to open this invitation. Please try again.'));
    }
  });

  app.post('/api/learner-sessions/:sessionId/activity', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sessionRef = adminFirestore.collection(LEARNER_SESSIONS).doc(req.params.sessionId);
      const snapshot = await sessionRef.get();
      if (!snapshot.exists) return res.status(404).json(inviteError(404, 'SESSION_NOT_FOUND', 'Learner session not found.'));
      const learnerSession = snapshot.data() as {
        sessionId: string;
        inviteId?: string;
        assignmentId?: string;
        deploymentId: string;
        projectId: string;
        creatorId: string;
        orgId?: string;
        learnerId: string;
        learnerEmail: string;
        learnerName: string;
        evidence?: unknown;
      };
      if (learnerSession.learnerId !== req.user!.uid) return res.status(403).json(inviteError(403, 'FORBIDDEN', 'This learner session belongs to another user.'));
      if (learnerSession.assignmentId && !await hasDirectLessonAssignment(learnerSession.learnerId, learnerSession.deploymentId)) return res.status(403).json({ message: 'Your assigned lesson is no longer available.' });
      if (learnerSession.inviteId && !await hasDirectLessonAssignment(learnerSession.learnerId, learnerSession.deploymentId)) {
        const access = (await adminFirestore.collection(INVITES).doc(learnerSession.inviteId).get()).data();
        if (!access || access.status !== 'redeemed' || access.learnerUid !== req.user!.uid) return res.status(403).json(inviteError(403, 'INVITE_UNAVAILABLE', 'Your invitation access is no longer available.'));
      }

      const body = req.body as { type?: string; evidence?: unknown; attempt?: unknown; interactionEvent?: unknown };
      const type = ['progress', 'interaction', 'completed'].includes(String(body.type)) ? String(body.type) : 'progress';
      const now = Date.now();
      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(learnerSession.deploymentId).get();
      if (!deploymentSnap.exists) return res.status(404).json(inviteError(404, 'DEPLOYMENT_NOT_FOUND', 'Published lesson not found.'));

      const deployment = deploymentSnap.data() as { manifest: PublishedVideoManifest };
      const interactionEvent = normalizeInteractionEvent(body.interactionEvent, deployment.manifest);
      await adminFirestore.runTransaction(async transaction => {
        await assertLessonLease(transaction, req.user!.uid, learnerSession.deploymentId, lessonLease(req));
        const latest = (await transaction.get(sessionRef)).data();
        const submissionRef = interactionEvent?.submissionId
          ? adminFirestore.collection(INTERACTION_EVENTS).doc(hashToken(learnerSession.sessionId + ':' + interactionEvent.submissionId))
          : null;
        if (submissionRef && (await transaction.get(submissionRef)).exists) return;
        const evidence = mergeEvidence(
          normalizeEvidence(latest?.evidence, deployment.manifest),
          normalizeEvidence(body.evidence, deployment.manifest),
        );
        const rawAttempt = body.attempt && typeof body.attempt === 'object' ? body.attempt as Partial<InteractionAttemptEvidence> : null;
        const isValidAttempt = Boolean(
          rawAttempt &&
          typeof rawAttempt.interactionId === 'string' &&
          deployment.manifest.interactions.some((interaction) => interaction.id === rawAttempt.interactionId),
        );
        if (isValidAttempt && rawAttempt && Number(rawAttempt.attempts) >= (evidence.interactionAttempts[rawAttempt.interactionId!]?.attempts || 0)) {
          const score = Number(rawAttempt.score);
          evidence.interactionAttempts[rawAttempt.interactionId!] = {
            interactionId: rawAttempt.interactionId!,
            attempts: Math.min(50, Math.max(0, Math.floor(Number(rawAttempt.attempts) || 0))),
            completed: Boolean(rawAttempt.completed),
            ...(typeof rawAttempt.correct === 'boolean' ? { correct: rawAttempt.correct } : {}),
            ...(Number.isFinite(score) ? { score: Math.min(1, Math.max(0, score)) } : {}),
            completedAt: Number.isFinite(Number(rawAttempt.completedAt)) ? Number(rawAttempt.completedAt) : now,
            ...(rawAttempt.response !== undefined ? { response: rawAttempt.response } : {}),
            ...(rawAttempt.prediction && typeof rawAttempt.prediction === 'object' && typeof (rawAttempt.prediction as Record<string, unknown>).selectedOptionId === 'string' ? { prediction: rawAttempt.prediction as InteractionAttemptEvidence['prediction'] } : {}),
          };
        }
        const evaluation = evaluatePublishedVideoCompletion(deployment.manifest, evidence);
        const status = sessionStatus(evaluation);

        const session = {
          sessionId: learnerSession.sessionId,
          ...(learnerSession.inviteId ? { inviteId: learnerSession.inviteId } : {}),
          deploymentId: learnerSession.deploymentId,
          projectId: learnerSession.projectId,
          creatorId: learnerSession.creatorId,
          learnerId: req.user!.uid,
          learnerEmail: learnerSession.learnerEmail,
          learnerName: learnerSession.learnerName,
          status,
          score: Math.round(evaluation.score.percent),
          timeSpentSeconds: Math.round(evidence.activePlaybackSeconds || 0),
          answers: sessionAnswers(evidence, deployment.manifest),
          evidence,
          lastActivityAt: now,
          updatedAt: now,
          ...(evaluation.completed ? { completedAt: latest?.completedAt || new Date(now).toISOString() } : {}),
        };
        transaction.set(adminFirestore.collection(ACTIVITIES).doc(`${learnerSession.sessionId}_${now}_${randomUUID().slice(0, 8)}`), {
          sessionId: learnerSession.sessionId,
          inviteId: learnerSession.inviteId || null,
          deploymentId: learnerSession.deploymentId,
          projectId: learnerSession.projectId,
          learnerUid: req.user!.uid,
          type,
          ...(interactionEvent ? { interactionEvent: interactionEvent.event, interactionId: interactionEvent.interactionId } : {}),
          evidence,
          evaluation,
          createdAt: now,
        });

        if (interactionEvent) {
          transaction.set(submissionRef || adminFirestore.collection(INTERACTION_EVENTS).doc(`${learnerSession.sessionId}_${now}_${randomUUID().slice(0, 8)}`), {
            sessionId: learnerSession.sessionId,
            inviteId: learnerSession.inviteId || null,
            deploymentId: learnerSession.deploymentId,
            projectId: learnerSession.projectId,
            creatorId: learnerSession.creatorId,
            learnerId: req.user!.uid,
            learnerName: learnerSession.learnerName,
            learnerEmail: learnerSession.learnerEmail,
            orgId: (learnerSession as { orgId?: string }).orgId || null,
            ...interactionEvent,
            ...(interactionEvent.event === 'completed' ? {
              revision: safeAnalyticsValue(checkpointRevision(
                deployment.manifest.interactions.find(item => item.id === interactionEvent.interactionId)!.payload,
                true, interactionEvent.response || null, evidence.furthestWatchedTime,
              )),
            } : {}),
            recordedAt: now,
          });
        }
        transaction.set(sessionRef, session, { merge: true });

        if (type === 'interaction' && rawAttempt && isValidAttempt) {
          transaction.set(adminFirestore.collection(LEARNER_ATTEMPTS).doc(`${learnerSession.sessionId}_${now}_${randomUUID().slice(0, 8)}`), {
            sessionId: learnerSession.sessionId,
            inviteId: learnerSession.inviteId || null,
            deploymentId: learnerSession.deploymentId,
            projectId: learnerSession.projectId,
            creatorId: learnerSession.creatorId,
            learnerId: req.user!.uid,
            interactionId: rawAttempt.interactionId,
            attempts: Math.min(50, Math.max(0, Math.floor(Number(rawAttempt.attempts) || 0))),
            completed: Boolean(rawAttempt.completed),
            correct: typeof rawAttempt.correct === 'boolean' ? rawAttempt.correct : null,
            score: Number.isFinite(Number(rawAttempt.score)) ? Math.min(1, Math.max(0, Number(rawAttempt.score))) : null,
            response: rawAttempt.response !== undefined ? rawAttempt.response : null,
            recordedAt: now,
          });
        }
      });
      return res.status(201).json({ success: true });
    } catch (error) {
      if (error instanceof LessonLockError) return res.status(409).json({ error: error.message });
      console.error('Record learner invite activity failed:', error);
      return res.status(500).json(inviteError(500, 'ACTIVITY_RECORD_FAILED', 'Unable to record learner activity.'));
    }
  });

  app.get('/api/learner/interaction-events', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      // Learner mode is available to creators and admins too. Always scope activity to this UID.
      const projectId = String(req.query.projectId || '').trim();
      const deploymentId = String(req.query.deploymentId || '').trim();
      if (!deploymentId && !projectId) return res.status(400).json({ message: 'Select a lesson before loading activity.' });
      const query = adminFirestore.collection(INTERACTION_EVENTS).where('learnerId', '==', req.user.uid)
        .where(deploymentId ? 'deploymentId' : 'projectId', '==', deploymentId || projectId);
      const snapshot = await query.select('event', 'sessionId', 'interactionId', 'interactionType', 'mediaTime', 'recordedAt', 'correct', 'score', 'projectId', 'deploymentId', 'attemptNumber', 'answerSeconds').get();
      const eventSessions = new Map(snapshot.docs.map(document => [document.id, String(document.data().sessionId || '')]));
      const events = snapshot.docs.map(document => {
        const data = document.data();
        return { id: document.id, event: data.event, interactionId: data.interactionId, interactionType: data.interactionType, mediaTime: data.mediaTime, recordedAt: data.recordedAt, attemptNumber: data.attemptNumber, answerSeconds: data.answerSeconds, correct: data.correct, score: data.score, projectId: data.projectId, deploymentId: data.deploymentId };
      }).sort((a, b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0)).slice(0, 200);
      return res.json({ events: deploymentId && events.length ? await checkpointRevisionHistory(req.user!, deploymentId, events, eventSessions) : events });
    } catch (error) {
      console.error('Read learner interaction events failed:', error);
      if (error instanceof AccountAccessError) return res.status(403).json({ error: error.message, message: 'This lesson is no longer available for revision.' });
      return res.status(500).json({ error: 'INTERACTION_EVENTS_READ_FAILED', message: 'Unable to load checkpoint history. Please retry.' });
    }
  });

  app.get('/api/learner-sessions/:sessionId/notes', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sessionSnap = await adminFirestore.collection(LEARNER_SESSIONS).doc(req.params.sessionId).get();
      if (!sessionSnap.exists) return res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Learner session not found.' });
      const session = sessionSnap.data() as { learnerId: string; deploymentId: string; inviteId?: string; assignmentId?: string };
      if (session.learnerId !== req.user!.uid) return res.status(403).json({ error: 'FORBIDDEN' });
      if (session.assignmentId && !await hasDirectLessonAssignment(session.learnerId, session.deploymentId)) return res.status(403).json({ message: 'Your assigned lesson is no longer available.' });
      if (session.inviteId && !await hasDirectLessonAssignment(session.learnerId, session.deploymentId)) {
        const access = (await adminFirestore.collection(INVITES).doc(session.inviteId).get()).data();
        if (!access || access.status !== 'redeemed' || access.learnerUid !== req.user!.uid) return res.status(403).json({ error: 'INVITE_UNAVAILABLE' });
      }
      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(session.deploymentId).get();
      const deployment = deploymentSnap.data() as { projectSnapshot?: { publishing?: { learnerExperience?: { showNotes?: boolean } } } } | undefined;
      if (deployment?.projectSnapshot?.publishing?.learnerExperience?.showNotes === false) return res.status(403).json({ error: 'NOTES_DISABLED' });
      const notesSnap = await adminFirestore.collection(LEARNER_SESSIONS).doc(req.params.sessionId).collection('notes').orderBy('createdAt', 'asc').limit(200).get();
      return res.json({ notes: notesSnap.docs.map((note) => ({ id: note.id, ...note.data() })) });
    } catch (error) {
      console.error('Read learner notes failed:', error);
      return res.status(500).json({ error: 'NOTES_READ_FAILED', message: 'Unable to load learner notes.' });
    }
  });

  app.post('/api/learner-sessions/:sessionId/notes', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sessionSnap = await adminFirestore.collection(LEARNER_SESSIONS).doc(req.params.sessionId).get();
      if (!sessionSnap.exists) return res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Learner session not found.' });
      const session = sessionSnap.data() as { learnerId: string; deploymentId: string; inviteId?: string; assignmentId?: string };
      if (session.learnerId !== req.user!.uid) return res.status(403).json({ error: 'FORBIDDEN' });
      if (session.assignmentId && !await hasDirectLessonAssignment(session.learnerId, session.deploymentId)) return res.status(403).json({ message: 'Your assigned lesson is no longer available.' });
      if (session.inviteId && !await hasDirectLessonAssignment(session.learnerId, session.deploymentId)) {
        const access = (await adminFirestore.collection(INVITES).doc(session.inviteId).get()).data();
        if (!access || access.status !== 'redeemed' || access.learnerUid !== req.user!.uid) return res.status(403).json({ error: 'INVITE_UNAVAILABLE' });
      }
      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(session.deploymentId).get();
      const deployment = deploymentSnap.data() as { projectSnapshot?: { duration?: number; publishing?: { learnerExperience?: { showNotes?: boolean; allowNotes?: boolean } } } } | undefined;
      const settings = deployment?.projectSnapshot?.publishing?.learnerExperience;
      if (settings?.showNotes === false || settings?.allowNotes === false) return res.status(403).json({ error: 'NOTES_DISABLED', message: 'Learner notes are disabled for this lesson.' });
      const text = String(req.body?.text || '').trim();
      const timestamp = Number(req.body?.timestamp);
      const duration = Math.max(0, Number(deployment?.projectSnapshot?.duration) || 0);
      if (!text || text.length > 5000 || !Number.isFinite(timestamp) || timestamp < 0 || (duration > 0 && timestamp > duration)) return res.status(400).json({ error: 'INVALID_NOTE', message: 'Provide note text and a valid video timestamp.' });
      const noteRef = adminFirestore.collection(LEARNER_SESSIONS).doc(req.params.sessionId).collection('notes').doc(`note_${randomUUID().replaceAll('-', '')}`);
      const note = { id: noteRef.id, sessionId: req.params.sessionId, deploymentId: session.deploymentId, learnerId: req.user!.uid, text, timestamp: Math.round(timestamp), tag: 'important', color: 'yellow', createdAt: Date.now() };
      await adminFirestore.runTransaction(async transaction => {
        await assertLessonLease(transaction, req.user!.uid, session.deploymentId, lessonLease(req));
        transaction.set(noteRef, note);
      });
      return res.status(201).json({ note });
    } catch (error) {
      console.error('Create learner note failed:', error);
      if (error instanceof LessonLockError) return res.status(409).json({ error: error.message });
      return res.status(500).json({ error: 'NOTE_CREATE_FAILED', message: 'Unable to save learner note.' });
    }
  });
}
