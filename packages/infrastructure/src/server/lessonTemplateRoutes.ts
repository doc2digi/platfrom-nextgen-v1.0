import { createHash } from 'node:crypto';
import type { Express, Response } from 'express';
import { canManageLessonTemplate, canSubmitLessonTemplate, type LessonTemplateScope } from '../../../domain/src/project/lessonTemplateAccess';
import { adminFirestore } from './firebaseRuntime';
import { lessonContent } from './lessonTransferRoutes';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';

const submissions = () => adminFirestore.collection('lessonTemplateSubmissions');
const templates = () => adminFirestore.collection('projectTemplates');
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };

function handle(action: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) {
  return async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try { await action(req, res); }
    catch (error) {
      const failure = error as Error & { status?: number };
      res.status(failure.status || 500).json({ message: failure.status ? failure.message : 'Unable to process the lesson example.' });
    }
  };
}

export function registerLessonTemplateRoutes(app: Express) {
  app.post('/api/lesson-templates/submissions', authenticateServerUser, handle(async (req, res) => {
    const actor = req.user!;
    if (!canSubmitLessonTemplate(actor)) fail(403, 'This account cannot submit lesson examples.');
    const projectId = req.body?.projectId;
    if (!validId(projectId)) fail(400, 'Choose a valid source lesson.');
    const orgId = actor.role.startsWith('organization_') ? actor.orgId : undefined;
    const visibility = orgId ? 'organization' : 'platform';
    const id = createHash('sha256').update(JSON.stringify([actor.uid, orgId, projectId])).digest('hex');
    await adminFirestore.runTransaction(async transaction => {
      const ref = submissions().doc(id);
      const prior = await transaction.get(ref);
      const source = (await transaction.get(adminFirestore.collection('projects').doc(projectId))).data();
      if (!source || source.creatorId !== actor.uid || (source.orgId && source.orgId !== orgId))
        return fail(404, 'Source lesson not found.');
      if (prior.exists) return fail(409, 'This lesson has already been submitted in this scope.');
      const content = lessonContent(source);
      transaction.create(ref, { content, visibility, ...(orgId && { orgId }), projectId, submitterUid: actor.uid,
        status: 'submitted', submittedAt: Date.now() });
    });
    res.status(201).json({ id, status: 'submitted' });
  }));

  app.get('/api/lesson-templates/submissions', authenticateServerUser, handle(async (req, res) => {
    const actor = req.user!;
    if (!canSubmitLessonTemplate(actor)) fail(403, 'This account cannot view example submissions.');
    const scope: LessonTemplateScope = actor.role.startsWith('organization_')
      ? { visibility: 'organization', orgId: actor.orgId } : { visibility: 'platform' };
    const query = scope.orgId ? submissions().where('orgId', '==', scope.orgId) :
      canManageLessonTemplate(actor, scope) ? submissions().where('visibility', '==', 'platform') :
      submissions().where('submitterUid', '==', actor.uid);
    const snapshot = await query.get();
    res.json({ submissions: snapshot.docs.flatMap(doc => {
      const item = doc.data();
      if (item.visibility !== scope.visibility || item.orgId !== scope.orgId ||
        (item.submitterUid !== actor.uid && !canManageLessonTemplate(actor, scope))) return [];
      return [{ id: doc.id, title: item.content.title, status: item.status,
        ...(canManageLessonTemplate(actor, scope) && { lesson: item.content }) }];
    }) });
  }));

  app.post('/api/lesson-templates/submissions/:id/:action', authenticateServerUser, handle(async (req, res) => {
    const actor = req.user!;
    if (actor.role !== 'platform_admin' && actor.role !== 'organization_admin') fail(403, 'Example lesson administrator access is required.');
    const { id, action } = req.params;
    if (!validId(id) || (action !== 'approve' && action !== 'publish')) fail(400, 'Choose a valid example action.');
    const status = action === 'approve' ? 'approved' : 'published';
    await adminFirestore.runTransaction(async transaction => {
      const ref = submissions().doc(id);
      const item = (await transaction.get(ref)).data();
      if (!item || !canManageLessonTemplate(actor, item as LessonTemplateScope)) return fail(404, 'Example submission not found.');
      if (item.status === status) return;
      if (item.status !== (action === 'approve' ? 'submitted' : 'approved')) return fail(409, 'This example is not ready for that action.');
      const now = Date.now();
      if (action === 'publish') {
        const templateId = 'submission-' + id;
        transaction.create(templates().doc(templateId), { ...item.content, id: templateId, creatorId: item.submitterUid,
          createdTimestamp: now, updatedTimestamp: now,
          templateMeta: { isTemplate: true, audience: 'creator', visibility: item.visibility, sourceProjectId: item.projectId,
            ...(item.orgId && { orgId: item.orgId }), promotedBy: actor.uid, promotedAt: now } });
      }
      transaction.update(ref, { status, [status + 'By']: actor.uid, [status + 'At']: now });
    });
    res.json({ status });
  }));

  app.get('/api/lesson-templates/:id', authenticateServerUser, handle(async (req, res) => {
    const actor = req.user!;
    if (!validId(req.params.id)) fail(404, 'Example lesson not found.');
    const template = (await templates().doc(req.params.id).get()).data();
    const meta = template?.templateMeta;
    const ownOrganization = actor.role.startsWith('organization_') && actor.orgId && meta?.orgId === actor.orgId;
    if (!template || (meta?.visibility !== 'platform' && !(meta?.visibility === 'organization' && ownOrganization)))
      return fail(404, 'Example lesson not found.');
    res.json({ template: { ...template, id: req.params.id } });
  }));
}
