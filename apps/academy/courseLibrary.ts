import type { Express, RequestHandler } from 'express';
import { adminFirestore as db } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { authenticateServerUser } from '../../packages/infrastructure/src/server/rbacMiddleware';
import { requireAcademyPermission } from './access';
import { children, validId, type CourseNode } from '../../packages/domain/src/course/courseModel';
import { learnerModuleContext } from '../../packages/runtimes/learning/src/learnerModuleContext';
import { redactAssessmentAnswers } from '../../packages/runtimes/learning/src/writtenAssessmentModel';
import { parseDefinition } from './src/interactive/engine';

type Scope = 'public' | 'organization';
type ViewerScope = { scope: 'public' } | { scope: 'organization'; orgId: string };
type Release = FirebaseFirestore.DocumentData;

export function visibleCourseRelease(data: Release | undefined, authorId: string, viewer: ViewerScope) {
  if (!data || data.ownerUid !== authorId || data.schemaVersion !== 2 || data.status !== 'published' || data.archived ||
    data.visibility !== viewer.scope) return false;
  return viewer.scope === 'public' ? !data.orgId : data.orgId === viewer.orgId;
}

function summary(data: Release, authorId: string, id: string) {
  return { id, authorId, title: String(data.title ?? ''), description: String(data.description ?? ''),
    subject: String(data.subject ?? ''), grade: String(data.grade ?? ''), language: String(data.language ?? '') };
}

function catalogPage(page: CourseNode): CourseNode {
  const content = redactAssessmentAnswers(page);
  return { ...content, blocks: content.blocks.map(block => {
    if (block.kind !== 'interactive' || !block.fields.definition || block.fields.libraryId) return block;
    try {
      const definition = parseDefinition(block.fields.definition);
      if (!definition.task?.graded && !definition.task?.hidden) return block;
    } catch { /* Unreadable definitions are omitted from the learner response. */ }
    return { ...block, fields: { title: block.fields.title || 'Interactive assessment',
      body: 'This activity is available through its assigned learning experience.' } };
  }) };
}

export function registerCourseLibrary(app: Express) {
  function register(scope: Scope, guards: RequestHandler[] = []) {
    const base = '/api/course-library/' + scope;
    app.get(base, ...guards, async (req: import('../../packages/infrastructure/src/server/rbacMiddleware').AuthenticatedRequest, res) => {
      res.set('Cache-Control', 'private, no-store');
      const actor = req.accountResolution ?? req.user;
      if (scope === 'organization' && (!actor?.role.startsWith('organization_') || !actor.orgId))
        return res.status(403).json({ message: 'An active Academy organization membership is required.' });
      const viewer: ViewerScope = scope === 'public' ? { scope } : { scope, orgId: actor!.orgId! };
      try {
        let query = db.collectionGroup('courses').where('status', '==', 'published').where('visibility', '==', scope);
        if (viewer.scope === 'organization') query = query.where('orgId', '==', viewer.orgId);
        const snapshot = await query.select('ownerUid', 'schemaVersion', 'status', 'archived', 'visibility', 'orgId',
          'title', 'description', 'subject', 'grade', 'language').limit(100).get();
        const courses = snapshot.docs.flatMap(doc => {
          const path = doc.ref.path.split('/');
          const data = doc.data();
          return path.length === 4 && path[0] === 'studioAuthors' && visibleCourseRelease(data, path[1], viewer)
            ? [summary(data, path[1], doc.id)] : [];
        }).sort((a, b) => a.title.localeCompare(b.title));
        return res.json({ courses });
      } catch {
        return res.status(503).json({ message: 'The course library is temporarily unavailable.' });
      }
    });
    app.get(base + '/:authorId/:courseId', ...guards, async (req: import('../../packages/infrastructure/src/server/rbacMiddleware').AuthenticatedRequest, res) => {
      res.set('Cache-Control', 'private, no-store');
      const actor = req.accountResolution ?? req.user;
      if (scope === 'organization' && (!actor?.role.startsWith('organization_') || !actor.orgId))
        return res.status(403).json({ message: 'An active Academy organization membership is required.' });
      const viewer: ViewerScope = scope === 'public' ? { scope } : { scope, orgId: actor!.orgId! };
      const { authorId, courseId } = req.params;
      const pageId = req.query.page;
      const isId = (value: unknown): value is string => typeof value === 'string' && validId(value);
      if (!isId(authorId) || !isId(courseId) || (pageId !== undefined && !isId(pageId)))
        return res.status(404).json({ message: 'Course not found.' });
      try {
        const ref = db.collection('studioAuthors').doc(authorId).collection('courses').doc(courseId);
        const release = await db.runTransaction(async tx => {
          const data = (await tx.get(ref)).data();
          if (!data || !visibleCourseRelease(data, authorId, viewer)) return null;
          const docs = await tx.get(ref.collection('nodes').select('ownerUid', 'parentId', 'kind', 'title', 'position').limit(200));
          const nodes = docs.docs.filter(doc => doc.get('ownerUid') === authorId)
            .map(doc => ({ ...doc.data(), id: doc.id } as CourseNode));
          const course = { ...summary(data, authorId, courseId), nodes };
          function pagesIn(parent: string, level: number): CourseNode[] {
            return level > 3 ? [] : children(course, parent).flatMap(node =>
              node.kind === 'page' ? [node] : pagesIn(node.id, level + 1));
          }
          const pages = pagesIn(courseId, 0);
          const selected = pageId ? pages.find(page => page.id === pageId) : pages[0];
          if (!selected) return null;
          const stored = (await tx.get(ref.collection('nodes').doc(selected.id))).data();
          if (stored?.ownerUid !== authorId || stored.kind !== 'page' || !Array.isArray(stored.blocks)) return null;
          const { ownerUid: _owner, ...content } = stored;
          const page = catalogPage({ ...content, id: selected.id } as CourseNode);
          return { course: summary(data, authorId, courseId), pages: pages.map(({ id, title }) => ({ id, title })),
            page, moduleContext: learnerModuleContext(course, page) };
        }, { readOnly: true });
        return release ? res.json(release) : res.status(404).json({ message: 'Course or lesson not found.' });
      } catch {
        return res.status(503).json({ message: 'Unable to open the published course.' });
      }
    });
  }
  register('public');
  register('organization', [authenticateServerUser, requireAcademyPermission('canUseLearnerMode')]);
}
