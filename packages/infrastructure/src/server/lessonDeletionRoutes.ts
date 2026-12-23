import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { assertCanSharePublishedLesson } from './publishedLessonSharing';
import { deletePublishedLessonRecords } from './publishedLessonDeletion';

export function registerLessonDeletionRoutes(app: Express) {
  app.delete('/api/deployments/:deploymentId', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
      if (!reason) return res.status(400).json({ message: 'A reason is required to delete a published lesson.' });
      const deploymentId = String(req.params.deploymentId);
      const ref = adminFirestore.collection('publishedVideoDeployments').doc(deploymentId);
      const lesson = (await ref.get()).data();
      if (!lesson) return res.status(404).json({ message: 'Published lesson not found.' });
      await assertCanSharePublishedLesson(req.user!, lesson as { ownerUid: string; orgId?: string; status?: string }, { allowArchived: true });
      const eventRef = adminFirestore.collection('platformAuditEvents').doc(`aud_${randomUUID().replaceAll('-', '')}`);
      await adminFirestore.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (!current || current.ownerUid !== lesson.ownerUid || current.orgId !== lesson.orgId) throw Object.assign(new Error('The publication changed. Refresh and retry.'), { status: 409 });
        // Stop new access before cleanup. Failed cleanup can be retried on the archived version.
        tx.update(ref, { status: 'archived', deletionPending: true, updatedAt: Date.now() });
        tx.set(eventRef, { id: eventRef.id, source: 'application_event', eventType: 'write', action: 'deployment.deletion.requested', organizationId: lesson.orgId || 'platform', actor: { uid: req.user!.uid, email: req.user!.email || '' }, reason, changes: { deploymentId, title: String(lesson.manifest?.project?.title || '') }, createdAt: Date.now() });
      });
      const relatedRecordsDeleted = await deletePublishedLessonRecords(deploymentId);
      await adminFirestore.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (current && (current.ownerUid !== lesson.ownerUid || current.orgId !== lesson.orgId)) throw Object.assign(new Error('The publication changed. Refresh and retry.'), { status: 409 });
        tx.delete(ref);
        tx.update(eventRef, { action: 'deployment.deleted', 'changes.relatedRecordsDeleted': relatedRecordsDeleted, completedAt: Date.now() });
      });
      return res.json({ success: true });
    } catch (error) {
      const failure = error as Error & { status?: number };
      return res.status(failure.status || 500).json({ message: failure.status ? failure.message : 'Unable to complete deletion. Retry to finish removing this version.' });
    }
  });
}
