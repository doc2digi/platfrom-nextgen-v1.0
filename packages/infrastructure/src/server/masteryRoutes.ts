import type { Express, Response } from 'express';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { adminFirestore } from './firebaseRuntime';
import { verifiedPracticeOutcomes } from '../../../domain/src/project/adaptivePractice';
import { summarizeMastery } from '../../../domain/src/project/mastery';
import type { AnyInteraction } from '../../../domain/src/project/types';
import { projectedDocuments } from './projectedDocuments';

export function registerMasteryRoutes(app: Express) {
  app.get('/api/learner/mastery', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const actor = req.user!;
      const sessions = await adminFirestore.collection('publishedVideoLearnerSessions').where('learnerId', '==', actor.uid)
        .select('orgId', 'deploymentId', 'projectId', 'updatedAt', 'evidence.interactionAttempts').get();
      const scoped = sessions.docs.map(doc => doc.data()).filter(session => (session.orgId || '') === (actor.role.startsWith('organization_') ? actor.orgId || '' : '') && session.deploymentId);
      const ids = [...new Set(scoped.map(session => session.deploymentId as string))];
      const published = await projectedDocuments('publishedVideoDeployments', ids, ['ownerUid', 'orgId', 'manifest.project.title', 'manifest.project.versionLabel', 'manifest.interactions']);
      const deployments = new Map(published.map(doc => [doc.id, doc.data()]));
      type PracticeRecord = { source: string; lessonTitle: string; recordedAt: number; outcomes: ReturnType<typeof verifiedPracticeOutcomes> };
      const lessons = new Map<string, { deploymentId: string; title: string; versionLabel?: string; checkpoints: Map<string, PracticeRecord> }>();
      for (const session of scoped) {
        const deploymentId = String(session.deploymentId);
        const deployment = deployments.get(deploymentId);
        if (!deployment || (deployment.orgId || '') !== (session.orgId || '')) continue;
        const lesson = lessons.get(deploymentId) || {
          deploymentId,
          title: String(deployment.manifest?.project?.title || 'Lesson practice'),
          versionLabel: deployment.manifest?.project?.versionLabel,
          checkpoints: new Map<string, PracticeRecord>(),
        };
        lessons.set(deploymentId, lesson);
        for (const publishedInteraction of deployment.manifest?.interactions || []) {
          const interaction = publishedInteraction.payload as AnyInteraction;
          const attempt = session.evidence?.interactionAttempts?.[publishedInteraction.id];
          if (!interaction || !attempt?.completed) continue;
          const outcomes = verifiedPracticeOutcomes(interaction, attempt.response?.adaptivePractice?.attempts);
          if (!outcomes.length) continue;
          const recordedAt = Number(attempt.completedAt || session.updatedAt || 0);
          const previous = lesson.checkpoints.get(publishedInteraction.id);
          if (!previous || previous.recordedAt < recordedAt) {
            lesson.checkpoints.set(publishedInteraction.id, {source: deploymentId, lessonTitle: lesson.title, recordedAt, outcomes});
          }
        }
      }
      res.json({ lessons: [...lessons.values()].map(({ checkpoints, ...lesson }) => ({
        ...lesson, concepts: summarizeMastery([...checkpoints.values()]), practiceCheckpoints: checkpoints.size,
      })).sort((a, b) => a.title.localeCompare(b.title) || a.deploymentId.localeCompare(b.deploymentId)) });
    } catch (error) { console.error('Mastery dashboard failed:', error); res.status(500).json({ message: 'Unable to load concept progress. Please retry.' }); }
  });
}
