import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { sendEmail, verificationCodeEmail } from './emailTemplates';
import { countLearnerStart, entitlementError, workspaceForCreator } from './entitlements';

const DEPLOYMENTS = 'publishedVideoDeployments';
const CHALLENGES = 'publishedVideoAccessChallenges';
const LEARNER_SESSIONS = 'publishedVideoLearnerSessions';
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 5;
const MAX_CODE_ATTEMPTS = 5;
const requestLimits = new Map<string, { count: number; resetAt: number }>();

interface AccessChallenge {
  id: string;
  deploymentId: string;
  email: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  usedAt?: number;
}

function cleanEmail(value: unknown): string {
  const email = String(value || '').trim().toLowerCase();
  return email.includes('@') && email.length <= 320 ? email : '';
}

function hash(value: string): string {
  const pepper = process.env.ACCESS_CODE_PEPPER || process.env.RESEND_API_KEY || 'vlearn-access';
  return createHash('sha256').update(`${value}:${pepper}`).digest('hex');
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const record = requestLimits.get(key);
  if (!record || now > record.resetAt) {
    requestLimits.set(key, { count: 1, resetAt: now + REQUEST_WINDOW_MS });
    return false;
  }
  if (record.count >= MAX_REQUESTS_PER_WINDOW) return true;
  record.count += 1;
  return false;
}

async function sendVerificationEmail(input: { email: string; code: string; lessonTitle: string }) {
  await sendEmail({ ...verificationCodeEmail(input), to: input.email });
}

async function ensureLearner(email: string) {
  try {
    return await adminAuth.getUserByEmail(email);
  } catch (error: any) {
    if (error?.code !== 'auth/user-not-found') throw error;
    return adminAuth.createUser({ email, emailVerified: true, displayName: email.split('@')[0] });
  }
}

async function completeChallenge(challenge: AccessChallenge, method: 'email-code' | 'magic-link') {
  const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(challenge.deploymentId).get();
  if (!deploymentSnap.exists || deploymentSnap.data()?.status !== 'published') throw new Error('DEPLOYMENT_NOT_FOUND');
  const deployment = deploymentSnap.data() as { ownerUid: string; projectId: string; manifest: { project: { title: string } } };
  const user = await ensureLearner(challenge.email);
  const now = Date.now();
  const sessionId = `las_${randomUUID().replaceAll('-', '')}`;

  const profileRef = adminFirestore.collection('users').doc(user.uid);
  const profileSnap = await profileRef.get();
  await profileRef.set({
    uid: user.uid,
    email: challenge.email,
    displayName: user.displayName || challenge.email.split('@')[0],
    persona: 'student',
    ...(!profileSnap.exists ? {
      accountScope: 'individual',
      accountRole: 'individual_learner',
      onboardingCompleted: true,
    } : {}),
    updatedAt: new Date(now).toISOString(),
  }, { merge: true });
  const sessionRef = adminFirestore.collection(LEARNER_SESSIONS).doc(sessionId);
  await countLearnerStart(await workspaceForCreator(deployment.ownerUid), user.uid, async (transaction) => {
    const challengeRef = adminFirestore.collection(CHALLENGES).doc(challenge.id);
    const current = await transaction.get(challengeRef);
    if (!current.exists || current.data()?.usedAt || Number(current.data()?.expiresAt || 0) <= now) throw new Error('INVALID_CODE');
    transaction.update(challengeRef, { usedAt: now });
    transaction.create(sessionRef, {
    sessionId,
    deploymentId: challenge.deploymentId,
    projectId: deployment.projectId,
    creatorId: deployment.ownerUid,
    learnerId: user.uid,
    learnerEmail: challenge.email,
    learnerName: user.displayName || challenge.email.split('@')[0],
    authMethod: method,
    status: 'In Progress',
    score: 0,
    timeSpentSeconds: 0,
    answers: [],
    evidence: { currentTime: 0, furthestWatchedTime: 0, activePlaybackSeconds: 0, interactionAttempts: {} },
    startedAt: now,
    lastActivityAt: now,
    createdAt: now,
    updatedAt: now,
    });
  });

  const customToken = await adminAuth.createCustomToken(user.uid, {
    role: 'individual_learner',
    persona: 'student',
    learnerSessionId: sessionId,
    deploymentId: challenge.deploymentId,
  });
  return { customToken, sessionId, deploymentId: challenge.deploymentId };
}

export function registerVerifiedAccessRoutes(app: Express) {
  app.get('/api/deployments/:deploymentId/access/metadata', async (req: Request, res: Response) => {
    try {
      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(String(req.params.deploymentId || '').trim()).get();
      if (!deploymentSnap.exists || deploymentSnap.data()?.status !== 'published') {
        return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND', message: 'This lesson is unavailable.' });
      }
      const deployment = deploymentSnap.data() as { creatorName?: string; manifest?: { project?: { title?: string }; media?: { duration?: number } } };
      return res.json({
        title: String(deployment.manifest?.project?.title || 'Interactive lesson'),
        author: String(deployment.creatorName || 'VLearn creator'),
        duration: Math.max(0, Number(deployment.manifest?.media?.duration) || 0),
      });
    } catch (error) {
      console.error('Read access metadata failed:', error);
      return res.status(500).json({ error: 'ACCESS_METADATA_FAILED', message: 'Unable to load lesson details.' });
    }
  });

  app.post('/api/deployments/:deploymentId/access/request', async (req: Request, res: Response) => {
    try {
      const deploymentId = String(req.params.deploymentId || '').trim();
      const email = cleanEmail(req.body?.email);
      if (!email) return res.status(400).json({ error: 'INVALID_EMAIL', message: 'Enter a valid email address.' });
      if (isRateLimited(`${req.ip}:${email}`)) return res.status(429).json({ error: 'RATE_LIMITED', message: 'Try again in a little while.' });

      const deploymentSnap = await adminFirestore.collection(DEPLOYMENTS).doc(deploymentId).get();
      if (!deploymentSnap.exists || deploymentSnap.data()?.status !== 'published') return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND', message: 'This lesson is unavailable.' });
      const deployment = deploymentSnap.data() as { learnerVisibility?: string; manifest: { project: { title: string } } };
      if (deployment.learnerVisibility !== 'free_platform') return res.status(403).json({ error: 'OTP_ACCESS_NOT_AVAILABLE', message: 'Use the access method supplied with this lesson.' });
      const code = String(randomInt(100000, 1_000_000));
      const now = Date.now();
      const challenge: AccessChallenge = {
        id: `vac_${randomUUID().replaceAll('-', '')}`,
        deploymentId,
        email,
        codeHash: hash(code),
        createdAt: now,
        expiresAt: now + CHALLENGE_TTL_MS,
        attempts: 0,
      };
      await adminFirestore.collection(CHALLENGES).doc(challenge.id).set(challenge);
      await sendVerificationEmail({
        email,
        code,
        lessonTitle: deployment.manifest.project.title,
      });
      return res.status(202).json({ challengeId: challenge.id, expiresAt: challenge.expiresAt });
    } catch (error: any) {
      console.error('Request verified access failed:', error);
      return res.status(500).json({ error: error?.message || 'ACCESS_REQUEST_FAILED', message: 'Unable to send a verification email.' });
    }
  });

  app.post('/api/deployments/:deploymentId/access/verify-code', async (req: Request, res: Response) => {
    try {
      const challengeRef = adminFirestore.collection(CHALLENGES).doc(String(req.body?.challengeId || ''));
      const challengeSnap = await challengeRef.get();
      if (!challengeSnap.exists) return res.status(400).json({ error: 'INVALID_CODE', message: 'This code is invalid or expired.' });
      const challenge = challengeSnap.data() as AccessChallenge;
      const now = Date.now();
      if (challenge.deploymentId !== req.params.deploymentId || challenge.usedAt || challenge.expiresAt <= now || challenge.attempts >= MAX_CODE_ATTEMPTS) return res.status(400).json({ error: 'INVALID_CODE', message: 'This code is invalid or expired.' });
      if (hash(String(req.body?.code || '').replace(/\s/g, '')) !== challenge.codeHash) {
        await challengeRef.update({ attempts: challenge.attempts + 1 });
        return res.status(400).json({ error: 'INVALID_CODE', message: 'This code is invalid or expired.' });
      }
      return res.json(await completeChallenge(challenge, 'email-code'));
    } catch (error: any) {
      console.error('Verify email code failed:', error);
      if (entitlementError(error)) return res.status(409).json({ error: 'MONTHLY_LEARNER_LIMIT', message: 'This workspace has reached its monthly new learner limit. Existing learners can continue their lessons.' });
      return res.status(500).json({ error: error?.message || 'ACCESS_VERIFY_FAILED', message: 'Unable to verify this code.' });
    }
  });

}
