import { createHash } from 'node:crypto';
import type { Express } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';

export const LESSON_LEASE_MS = 90_000;
export function lessonLockRef(uid: string, deploymentId: string) {
  return adminFirestore.collection('lessonSessionLocks').doc(createHash('sha256').update(`${uid}:${deploymentId}`).digest('hex'));
}
export class LessonLockError extends Error {
  status = 409;
  constructor() { super('LESSON_OPEN_ELSEWHERE'); }
}
export function lessonLease(req: AuthenticatedRequest): string {
  return String(req.headers?.['x-lesson-lease'] || '');
}
export async function assertLessonLease(transaction: FirebaseFirestore.Transaction, uid: string, deploymentId: string, lease: string) {
  const lock = (await transaction.get(lessonLockRef(uid, deploymentId))).data();
  if (!lease || lock?.lease !== lease || Number(lock.expiresAt) <= Date.now()) throw new LessonLockError();
}

export function registerLessonSessionLockRoutes(app: Express) {
  app.post('/api/learner-sessions/:sessionId/lock', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const session = (await adminFirestore.collection('publishedVideoLearnerSessions').doc(req.params.sessionId).get()).data();
      if (!session || session.learnerId !== req.user!.uid) return res.status(403).json({ error: 'SESSION_UNAVAILABLE' });
      const { action, lease } = req.body || {};
      if (!['acquire', 'heartbeat', 'release', 'takeover'].includes(action) || typeof lease !== 'string' || !/^[a-zA-Z0-9_-]{20,100}$/.test(lease)) {
        return res.status(400).json({ error: 'INVALID_LESSON_LOCK' });
      }
      const ref = lessonLockRef(req.user!.uid, session.deploymentId);
      await adminFirestore.runTransaction(async transaction => {
        const lock = (await transaction.get(ref)).data();
        const active = lock && Number(lock.expiresAt) > Date.now();
        if (action === 'release') {
          // Cleanup from the previous player must never release its replacement.
          if (lock?.lease === lease) transaction.delete(ref);
          return;
        }
        if (action === 'heartbeat' && (!active || lock?.lease !== lease)) throw new LessonLockError();
        if (action === 'acquire' && active && lock?.lease !== lease) throw new LessonLockError();
        transaction.set(ref, { uid: req.user!.uid, deploymentId: session.deploymentId, lease, expiresAt: Date.now() + LESSON_LEASE_MS });
      });
      return res.json({ success: true, expiresInMs: LESSON_LEASE_MS, evidence: session.evidence || null });
    } catch (error) {
      return res.status(error instanceof LessonLockError ? 409 : 500).json({ error: error instanceof LessonLockError ? error.message : 'LESSON_LOCK_FAILED' });
    }
  });
}
