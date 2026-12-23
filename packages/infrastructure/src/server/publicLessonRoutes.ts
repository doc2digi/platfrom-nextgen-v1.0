import { timeStage } from './requestTiming';
import { randomBytes } from 'node:crypto';
import { FieldPath } from 'firebase-admin/firestore';
import type { Express, Request, Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { requireAuthenticatedUser } from './auth';
import { publicDeployment } from './deploymentRoutes';
import { mergeEvidence, normalizeEvidence } from './learnerInviteRoutes';
import { evaluatePublishedVideoCompletion } from '../../../domain/src/publishing';
import { countLearnerStart, workspaceForCreator } from './entitlements';
import { AccessProtectionError, checkHuman, digest } from './accessProtection';
const SESSIONS = 'publishedVideoGuestSessions';
const TTL = 7 * 86400_000;
function cookie(req: Request) {
  const value = String(req.headers.cookie || '').split(';').map(item => item.trim()).find(item => item.startsWith('vlearn_guest='))?.slice(13);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
function sessionKey(secret: string, lesson: string) { return `guest_${digest(`${secret}:${lesson}`).slice(0, 48)}`; }
function checkOrigin(req: Request) {
  const origin = req.headers.origin;
  const expected = String(process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  if (origin && origin !== expected) throw new AccessProtectionError(403, 'Open this lesson on VLearn to continue.');
}
function fail(res: Response, error: any) {
  const status = error instanceof AccessProtectionError ? error.status : error?.message === 'MONTHLY_LEARNER_LIMIT' ? 409 : 503;
  if (status === 429) res.setHeader('Retry-After', '60');
  return res.status(status).json({ message: error instanceof AccessProtectionError ? error.message : status === 409 ? 'The lesson workspace has reached its learner limit.' : 'Unable to open the lesson. Please try again.' });
}
async function lesson(id: string) {
  const snapshot = await timeStage('guest_lesson', () => adminFirestore.collection('publishedVideoDeployments').doc(id).get());
  const data = snapshot.data();
  if (!snapshot.exists || data?.status !== 'published') throw new AccessProtectionError(404, 'This lesson is unavailable.');
  if (data.learnerVisibility !== 'free_platform') throw new AccessProtectionError(403, 'This lesson requires an invitation or organization access.');
  return { ...data, id: snapshot.id } as any;
}

/** Metadata used by link unfurlers before the SPA has loaded. No learner data is exposed. */
export async function publicLessonMetadata(id: string) {
  return metadataFromLesson(await lesson(id));
}
function metadataFromLesson(data: any) {
  const project = data.projectSnapshot || {};
  const demo = data.demo || {};
  return {
    title: demo.seoTitle || data.manifest?.project?.title || 'Interactive lesson',
    description: demo.seoDescription || demo.description || data.manifest?.project?.description || project.description || 'Open this interactive lesson on VLearn.',
    image: demo.thumbnailUrl || data.manifest?.media?.thumbnailUrl || project.thumbnailUrl || null,
    author: data.creatorName || 'VLearn creator',
  };
}
async function guestSession(req: Request) {
  const secret = cookie(req);
  if (!secret) throw new AccessProtectionError(401, 'Your guest session expired. Reopen the lesson.');
  const id = String(req.params.sessionId || '');
  if (!/^guest_[a-f0-9]{48}$/.test(id)) throw new AccessProtectionError(404, 'Guest session not found.');
  const ref = adminFirestore.collection(SESSIONS).doc(id);
  const snapshot = await ref.get(); const data = snapshot.data();
  if (!data || data.guestHash !== digest(secret) || Number(data.expiresAt) <= Date.now() || id !== sessionKey(secret, data.deploymentId)) throw new AccessProtectionError(401, 'This guest session expired or belongs to another browser.');
  return { ref, data };
}
export function registerPublicLessonRoutes(app: Express) {
  app.get('/api/public-lessons', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const after = req.query.after;
      if (after !== undefined && (typeof after !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(after)))
        return res.status(400).json({ message: 'Invalid library page.' });
      const pageSize = 40;
      let query = adminFirestore.collection('publishedVideoDeployments').where('status', '==', 'published')
        .where('learnerVisibility', '==', 'free_platform').orderBy(FieldPath.documentId());
      if (after) query = query.startAfter(after);
      const snapshot = await query.select('manifest.project.title', 'manifest.project.description', 'manifest.media.duration',
        'manifest.media.thumbnailUrl', 'projectSnapshot.description', 'projectSnapshot.thumbnailUrl', 'creatorName',
        'status', 'learnerVisibility', 'exampleLearnerUid').limit(pageSize + 1).get();
      const page = snapshot.docs.slice(0, pageSize);
      const lessons = page.flatMap(doc => {
        const data = doc.data();
        if (data.status !== 'published' || data.learnerVisibility !== 'free_platform' || data.exampleLearnerUid) return [];
        return [{ id: doc.id, title: String(data.manifest?.project?.title || 'Interactive lesson').slice(0, 300),
          description: String(data.manifest?.project?.description || data.projectSnapshot?.description || '').slice(0, 600),
          thumbnailUrl: String(data.manifest?.media?.thumbnailUrl || data.projectSnapshot?.thumbnailUrl || ''),
          durationSeconds: Math.max(0, Number(data.manifest?.media?.duration) || 0),
          author: String(data.creatorName || 'VLearn creator').slice(0, 150) }];
      });
      return res.json({ lessons, next: snapshot.docs.length > pageSize ? page.at(-1)?.id : null });
    } catch (error) { return fail(res, error); }
  });
  app.get('/api/public-lessons/:deploymentId', async (req, res) => {
    try { const data = await lesson(String(req.params.deploymentId)); res.setHeader('Cache-Control', 'no-store'); return res.json({ ...metadataFromLesson(data), duration: Number(data.manifest.media.duration) || 0 }); }
    catch (error) { return fail(res, error); }
  });
  app.post('/api/public-lessons/:deploymentId/start', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      checkOrigin(req);
      const secret = cookie(req) || randomBytes(32).toString('base64url');
      const data = await lesson(String(req.params.deploymentId));
      const id = sessionKey(secret, data.id);
      const ref = adminFirestore.collection(SESSIONS).doc(id); const existing = (await timeStage('guest_session', () => ref.get())).data();
      let session = existing;
      if (!existing || existing.expiresAt <= Date.now()) {
        await checkHuman(req, 'free_lesson');

        session = await timeStage('guest_create', () => adminFirestore.runTransaction(async transaction => {
          const [current, published] = await Promise.all([transaction.get(ref), transaction.get(adminFirestore.collection('publishedVideoDeployments').doc(data.id))]);
          if (published.data()?.status !== 'published' || published.data()?.learnerVisibility !== 'free_platform') throw new AccessProtectionError(403, 'This lesson is no longer public.');
          if (current.exists && current.data()!.expiresAt > Date.now()) return current.data()!;
          const created = { sessionId: id, deploymentId: data.id, projectId: data.projectId, creatorId: data.ownerUid, guestHash: digest(secret), createdAt: Date.now(), updatedAt: Date.now(), expiresAt: Date.now() + TTL, purgeAt: new Date(Date.now() + TTL), evidence: normalizeEvidence({}, data.manifest) };
          transaction.set(ref, created);
          return created;
        }));
      }
      res.setHeader('Set-Cookie', `vlearn_guest=${secret}; Max-Age=${TTL / 1000}; Path=/api; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
      if (!session) throw new Error('GUEST_SESSION_UNAVAILABLE');
      return res.json({ sessionId: id, expiresAt: session.expiresAt, deployment: { ...publicDeployment(data), learnerEvidence: session.evidence } });
    } catch (error) { return fail(res, error); }
  });
  app.post('/api/public-learner-sessions/:sessionId/activity', async (req: Request, res: Response) => {
    try {
      checkOrigin(req);
      const { ref, data } = await guestSession(req);
      const published = await lesson(data.deploymentId);
      const incoming = normalizeEvidence(req.body?.evidence, published.manifest);
      await adminFirestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref); const current = snapshot.data();
        if (!current || current.expiresAt <= Date.now() || current.upgradedUid) throw new AccessProtectionError(409, 'This guest session has ended. Sign in to continue.');
        // Keep active time bounded by elapsed wall time, even if a client submits fabricated evidence.
        const elapsed = Math.min(60, Math.max(0, (Date.now() - Number(current.updatedAt)) / 1000));
        incoming.activePlaybackSeconds = Math.min(incoming.activePlaybackSeconds, (current.evidence?.activePlaybackSeconds || 0) + elapsed);
        const evidence = mergeEvidence(normalizeEvidence(current.evidence, published.manifest), incoming);
        const evaluation = evaluatePublishedVideoCompletion(published.manifest, evidence);
        transaction.update(ref, { evidence, updatedAt: Date.now(), completed: evaluation.completed });
      });
      return res.json({ success: true });
    } catch (error) { return fail(res, error); }
  });
  app.post('/api/public-learner-sessions/:sessionId/upgrade', async (req: Request, res: Response) => {
    try {
      checkOrigin(req);
      const actor = await requireAuthenticatedUser(req); const { ref, data } = await guestSession(req);
      const published = await lesson(data.deploymentId);
      const prior = await adminFirestore.collection('publishedVideoLearnerSessions').where('learnerId', '==', actor.uid).where('deploymentId', '==', data.deploymentId).get();
      const latest = prior.docs.sort((a, b) => Number(b.data().lastActivityAt || 0) - Number(a.data().lastActivityAt || 0))[0];
      const targetId = latest?.id || `public_${digest(`${actor.uid}:${data.deploymentId}`).slice(0, 48)}`;
      const target = adminFirestore.collection('publishedVideoLearnerSessions').doc(targetId);
      await countLearnerStart(await workspaceForCreator(published.ownerUid), actor.uid, async transaction => {
        const [guest, account, profile, currentLesson] = await Promise.all([transaction.get(ref), transaction.get(target), transaction.get(adminFirestore.collection('users').doc(actor.uid)), transaction.get(adminFirestore.collection('publishedVideoDeployments').doc(published.id))]);
        if (currentLesson.data()?.status !== 'published' || currentLesson.data()?.learnerVisibility !== 'free_platform') throw new AccessProtectionError(403, 'This lesson is no longer public.');
        const source = guest.data();
        if (!source || source.expiresAt <= Date.now() || (source.upgradedUid && source.upgradedUid !== actor.uid)) throw new AccessProtectionError(403, 'This guest record cannot be transferred.');
        if (account.exists && account.data()?.learnerId !== actor.uid) throw new AccessProtectionError(403, 'This record belongs to another user.');
        const evidence = mergeEvidence(normalizeEvidence(account.data()?.evidence, published.manifest), normalizeEvidence(source.evidence, published.manifest));
        const evaluation = evaluatePublishedVideoCompletion(published.manifest, evidence);
        transaction.set(target, { ...(account.data() || {}), sessionId: targetId, deploymentId: published.id, projectId: published.projectId, creatorId: published.ownerUid, learnerId: actor.uid, learnerEmail: actor.email || '', learnerName: profile.data()?.displayName || '', evidence, status: evaluation.passed ? 'Passed' : evaluation.requirementsSatisfied ? 'Completed' : evaluation.completed ? 'Needs Review' : 'In Progress', score: evaluation.score.percent, timeSpentSeconds: evidence.activePlaybackSeconds || 0, startedAt: account.data()?.startedAt || source.createdAt, createdAt: account.data()?.createdAt || Date.now(), lastActivityAt: Date.now(), updatedAt: Date.now(), authMethod: 'public-upgrade' });
        transaction.update(ref, { upgradedUid: actor.uid, upgradedAt: Date.now() });
      });
      return res.json({ sessionId: targetId, deploymentId: published.id });
    } catch (error) { return fail(res, error); }
  });
}
