import type { Express } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { summarizeProject } from '../../../domain/src/project/projectSummary';
import type { InteractiveVideoProject } from '../../../domain/src/project/types';
import { timeStage } from './requestTiming';
import { exampleAudience, provisionExampleLessons } from './exampleLessons';

// Legacy documents have no scalar counts. Read their arrays on the server to
// preserve existing dashboard counts/progress, but never transfer them to the browser.
const fields = ['creatorId', 'creatorEmail', 'folderId', 'templateMeta', 'title', 'description', 'videoUrl',
  'videoType', 'thumbnailUrl', 'duration', 'personaTag', 'createdTimestamp', 'updatedTimestamp',
  'interactions', 'bookmarks', 'notes', 'transcript', 'publishing.certification.enabled', 'publishing.learnerExperience.showAskAI', 'playbackRestrictions.sequentialViewing', 'aiTutorEnabled'];

export function registerProjectLibraryRoutes(app: Express) {
  app.get('/api/project-library', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const actor = req.user!;
      await provisionExampleLessons(actor.uid);
      const orgId = actor.role.startsWith('organization_') ? actor.orgId : undefined;
      const templateCollection = adminFirestore.collection('projectTemplates');
      const [projects, platformTemplates, organizationTemplates] = await Promise.all([
        timeStage('project_summaries', () => adminFirestore.collection('projects').where('creatorId', '==', actor.uid).select(...fields).get()),
        timeStage('template_summaries', () => templateCollection.where('templateMeta.visibility', '==', 'platform').select(...fields).get()),
        orgId ? templateCollection.where('templateMeta.orgId', '==', orgId).select(...fields).get() : undefined,
      ]);
      const summarize = (doc: FirebaseFirestore.QueryDocumentSnapshot) => summarizeProject({ ...doc.data(), id: doc.id } as InteractiveVideoProject);
      return res.json({ projects: projects.docs.map(summarize).sort((a, b) => b.updatedTimestamp - a.updatedTimestamp),
        templates: [...platformTemplates.docs, ...(organizationTemplates?.docs.filter(doc => doc.data().templateMeta?.visibility === 'organization') ?? [])]
          .filter(doc => exampleAudience(doc.data().templateMeta) === 'creator').map(summarize)
          .sort((a, b) => (b.templateMeta?.promotedAt || b.updatedTimestamp) - (a.templateMeta?.promotedAt || a.updatedTimestamp)) });
    } catch (error) {
      return res.status(500).json({ message: 'Unable to load your lesson library. Please retry.' });
    }
  });
}
