import type { Express } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { assertCanSharePublishedLesson } from './publishedLessonSharing';

export function registerLessonSharingRoutes(app: Express) {
  app.post('/api/deployments/:deploymentId/sharing', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const visibility = req.body?.visibility;
      if (!['free_platform', 'invite_only'].includes(visibility)) return res.status(400).json({ message: 'Choose public or restricted access.' });
      const ref = adminFirestore.collection('publishedVideoDeployments').doc(String(req.params.deploymentId));
      const lesson = (await ref.get()).data();
      if (!lesson) return res.status(404).json({ message: 'Published lesson not found.' });
      await assertCanSharePublishedLesson(req.user!, lesson as { ownerUid: string; orgId?: string; status?: string });
      await adminFirestore.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (!current || current.status !== 'published' || current.ownerUid !== lesson.ownerUid || current.orgId !== lesson.orgId) throw Object.assign(new Error('The publication changed. Refresh and retry.'), { status: 409 });
        tx.update(ref, { learnerVisibility: visibility, updatedAt: Date.now() });
      });
      return res.json({ visibility });
    } catch (error) {
      const failure = error as Error & { status?: number };
      return res.status(failure.status || 500).json({ message: failure.status ? failure.message : 'Unable to update sharing access.' });
    }
  });
}
