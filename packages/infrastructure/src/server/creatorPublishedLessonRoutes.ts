import type { Express, Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, requireRole, type AuthenticatedRequest } from './rbacMiddleware';
import { assertTenantActive } from './accountStatus';

export function registerCreatorPublishedLessonRoutes(app: Express) {
  app.get('/api/creator/published-lessons', authenticateServerUser, requireRole('individual_creator', 'organization_creator', 'organization_admin'), async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const actor = req.user;
      if (!actor || !['individual_creator', 'organization_creator', 'organization_admin'].includes(actor.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const organization = actor.role.startsWith('organization_');
      if (organization) {
        if (!actor.orgId) return res.status(403).json({ error: 'ORGANIZATION_ACCESS_REQUIRED' });
        await assertTenantActive(actor.orgId);
      }
      const admin = actor.role === 'organization_admin';
      const snapshot = await adminFirestore.collection('publishedVideoDeployments')
        .where(admin ? 'orgId' : 'ownerUid', '==', admin ? actor.orgId : actor.uid)
        .select('status', 'ownerUid', 'orgId', 'projectId', 'creatorName', 'learnerVisibility', 'createdAt', 'manifest.project', 'manifest.certification.enabled', 'manifest.media.duration', 'manifest.playback.sequentialViewing', 'projectSnapshot.aiTutorEnabled', 'projectSnapshot.publishing.learnerExperience.showAskAI').get();
      const lessons = snapshot.docs.flatMap(document => {
        const data = document.data();
        if (data.status !== 'published' || (organization ? data.orgId !== actor.orgId : Boolean(data.orgId)) || (!admin && data.ownerUid !== actor.uid)) return [];
        return [{ deploymentId: document.id, projectId: String(data.projectId || ''), title: String(data.manifest?.project?.title || 'Untitled lesson'), versionLabel: String(data.manifest?.project?.versionLabel || '1.0'), publisherName: String(data.creatorName || 'Lesson creator'), organizationId: data.orgId || null, visibility: String(data.learnerVisibility || 'invite_only'), publishedAt: Number(data.createdAt || 0), assessmentEnabled: Boolean(data.manifest?.certification?.enabled), duration: Number(data.manifest?.media?.duration || 0), noSkipEnabled: Boolean(data.manifest?.playback?.sequentialViewing), aiHelpEnabled: data.projectSnapshot?.publishing?.learnerExperience?.showAskAI ?? Boolean(data.projectSnapshot?.aiTutorEnabled), canManage: data.ownerUid === actor.uid, canShare: admin || data.ownerUid === actor.uid }];
      }).sort((a, b) => b.publishedAt - a.publishedAt);
      return res.json({ lessons });
    } catch (error) {
      const failure = error as Error & { status?: number };
      return res.status(failure.status || 500).json({ error: failure.status ? failure.message : 'PUBLISHED_LESSONS_READ_FAILED' });
    }
  });
}
