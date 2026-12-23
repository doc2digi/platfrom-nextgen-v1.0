import type { Express, Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, requireRole, type AuthenticatedRequest, type AuthenticatedUser } from './rbacMiddleware';
import { assertCanSharePublishedLesson } from './publishedLessonSharing';
import { resolveActiveOrganizationMembership } from './organizationAccess';

const fields = ['title', 'description', 'longDescription', 'videoUrl', 'videoType', 'thumbnailUrl', 'aspectRatio', 'duration', 'playbackRestrictions', 'aiTutorEnabled', 'publishing', 'interactions', 'bookmarks', 'transcript', 'notes', 'personaTag'];
const fail = (message: string, status = 400): never => { throw Object.assign(new Error(message), { status }); };

export function lessonContent(value: any): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.title !== 'string' || !value.title.trim() || typeof value.description !== 'string' || typeof value.videoUrl !== 'string' || !['direct', 'youtube'].includes(value.videoType) || !Number.isFinite(value.duration) || value.duration < 0 || !Array.isArray(value.interactions) || !Array.isArray(value.bookmarks)) fail('Invalid lesson file.');
  const content = Object.fromEntries(fields.filter(key => value[key] !== undefined).map(key => [key, value[key]]));
  const types = ['matching','categorization','ordering','diagram-labeling','multiple-choice', 'prediction-pause', 'spot-the-mistake', 'confidence-answer', 'fill-blank', 'true-false', 'popup-text', 'hotspot', 'concept-check', 'code', 'sticky-note'];
  if (value.interactions.some((item: any) => !item || typeof item.id !== 'string' || !types.includes(item.type) || !Number.isFinite(item.timestamp) || item.timestamp < 0)) fail('Invalid lesson interactions.');
  for (const key of ['notes', 'transcript']) if (value[key] !== undefined && !Array.isArray(value[key])) fail('Invalid lesson content.');
  if (Buffer.byteLength(JSON.stringify(content), 'utf8') > 900_000) fail('Lesson content must be smaller than 900 KB.');
  return content;
}

async function authorizeProject(actor: AuthenticatedUser, project: Record<string, any>) {
  if (actor.role === 'platform_admin') return;
  const owner = await adminFirestore.collection('users').doc(String(project.creatorId || '__missing__')).get();
  const profile = owner.data();
  const membership = profile ? await resolveActiveOrganizationMembership({ uid: project.creatorId, email: profile.email, orgId: profile.orgId }) : null;
  const orgId = project.orgId || membership?.orgId;
  if (actor.role === 'individual_creator' && actor.uid === project.creatorId && !orgId) return;
  if (actor.orgId && actor.orgId === orgId && (actor.role === 'organization_admin' || (actor.role === 'organization_creator' && actor.uid === project.creatorId))) return;
  fail('This lesson is outside your scope.', 403);
}

export function registerLessonTransferRoutes(app: Express) {
  const guards = [authenticateServerUser, requireRole('platform_admin', 'organization_admin', 'organization_creator', 'individual_creator')];
  const handle = (action: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try { await action(req, res); } catch (error) {
      const failure = error as Error & { status?: number };
      res.status(failure.status || 500).json({ message: failure.status ? failure.message : 'Unable to transfer lesson.' });
    }
  };
  app.get('/api/lesson-transfer/export/:id', ...guards, handle(async (req, res) => {
    let projectId = String(req.params.id);
    if (req.query.source === 'published') {
      const deployment = await adminFirestore.collection('publishedVideoDeployments').doc(projectId).get();
      if (!deployment.exists) fail('Lesson not found.', 404);
      const data = deployment.data()!;
      await assertCanSharePublishedLesson(req.user!, data as any);
      projectId = String(data.projectId);
    }
    const document = await adminFirestore.collection('projects').doc(projectId).get();
    if (!document.exists) fail('Editable lesson not found.', 404);
    await authorizeProject(req.user!, document.data()!);
    res.json({ format: 'vlearn-lesson', version: 1, lesson: lessonContent(document.data()) });
  }));
  app.post('/api/lesson-transfer/import', ...guards, handle(async (req, res) => {
    if (req.body?.format !== 'vlearn-lesson' || req.body?.version !== 1) fail('Unsupported lesson file or version.');
    const content = lessonContent(req.body.lesson);
    const actor = req.user!;
    if (actor.role.startsWith('organization_') && !actor.orgId) fail('Organization access required.', 403);
    const ref = adminFirestore.collection('projects').doc();
    const now = Date.now();
    await ref.set({ ...content, id: ref.id, creatorId: actor.uid, ...(actor.email ? { creatorEmail: actor.email } : {}), ...(actor.role.startsWith('organization_') ? { orgId: actor.orgId } : {}), createdTimestamp: now, updatedTimestamp: now });
    res.status(201).json({ projectId: ref.id });
  }));
}
