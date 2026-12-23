import { createHash } from 'node:crypto';
import type { Express } from 'express';
import { requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from '../../packages/infrastructure/src/server/auth';
import { adminFirestore } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { redactAssessmentAnswers } from '../../packages/runtimes/learning/src/writtenAssessmentModel';
import { validId, type CourseNode } from '../../packages/domain/src/course/courseModel';
import { learnerModuleContext } from '../../packages/runtimes/learning/src/learnerModuleContext';

const validPathId = (value: unknown): value is string => typeof value === 'string' && validId(value);
const grantId = (email: string) => createHash('sha256').update(email).digest('hex');

export async function studioPageForViewer(actor: { uid: string; email?: string }, authorId: string, courseId: string, pageId: string) {
  const courseRef = adminFirestore.collection('studioAuthors').doc(authorId).collection('courses').doc(courseId);
  const ref = courseRef.collection('nodes').doc(pageId);
  if (actor.uid !== authorId) {
    const email = actor.email?.trim().toLowerCase();
    if (!email || !(await ref.collection('viewers').doc(grantId(email)).get()).exists) return null;
  }
  const [course, page] = await Promise.all([courseRef.get(), ref.get()]);
  const data = page.data();
  if (course.get('ownerUid') !== authorId || course.get('archived') || course.get('schemaVersion') !== 2 ||
    data?.kind !== 'page' || data.ownerUid !== authorId) return null;
  const { ownerUid, ...content } = data;
  return { course, courseRef, ref, page: { ...content, id: page.id } as CourseNode };
}

async function sharedModuleContext(found: NonNullable<Awaited<ReturnType<typeof studioPageForViewer>>>) {
  if (!validPathId(found.page.parentId)) return undefined;
  const collection = found.courseRef.collection('nodes');
  const section = await collection.doc(found.page.parentId).get();
  const topicId = section.get('parentId');
  if (section.get('kind') !== 'section' || !validPathId(topicId)) return undefined;
  const [topic, modules] = await Promise.all([collection.doc(topicId).get(), collection.where('kind', '==', 'module').get()]);
  if (topic.get('kind') !== 'topic') return undefined;
  const nodes = [...modules.docs, section, topic].map(doc => ({ ...doc.data(), id: doc.id } as CourseNode));
  const context = learnerModuleContext({
    id: found.courseRef.id, title: String(found.course.get('title') ?? ''),
    subject: found.course.get('subject'), grade: found.course.get('grade'), nodes,
  }, found.page);
  return context && { ...context, firstModuleTitle: 'Course start', lastModuleTitle: 'Course end' };
}

export function registerStudioSharing(app: Express) {
  app.all('/api/studio/page-share', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const actor = await requireAuthenticatedUser(req);
      const { courseId, pageId, authorId = actor.uid } = (req.method === 'GET' ? req.query : req.body) ?? {};
      if (![courseId, pageId, authorId].every(validPathId)) return res.status(400).json({ message: 'Invalid page link.' });
      const owner = actor.uid === authorId;
      const viewing = req.method === 'GET' && req.query.view === '1';
      if (!owner && !viewing) return res.status(404).json({ message: 'Page not available.' });
      const found = await studioPageForViewer(actor, authorId as string, courseId as string, pageId as string);
      if (!found) return res.status(404).json({ message: 'This page is unavailable or hasn?t been shared with your account.' });
      if (viewing) return res.json({
        page: redactAssessmentAnswers(found.page), moduleContext: await sharedModuleContext(found).catch(() => undefined),
      });
      const grants = found.ref.collection('viewers');
      if (req.method === 'GET') {
        const snapshot = await grants.limit(100).get();
        return res.json({ viewers: snapshot.docs.map(doc => doc.get('email')) });
      }
      if (req.method !== 'POST') return res.sendStatus(405);
      const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['grant', 'revoke'].includes(req.body.action))
        return res.status(400).json({ message: 'Enter a valid email address.' });
      const grant = grants.doc(grantId(email));
      if (req.body.action === 'revoke') await grant.delete();
      else {
        const added = await adminFirestore.runTransaction(async transaction => {
          const [course, current, active] = await Promise.all([
            transaction.get(found.courseRef), transaction.get(grant), transaction.get(grants.limit(100)),
          ]);
          if (course.get('ownerUid') !== actor.uid || course.get('archived')) return 'unavailable';
          if (current.exists) return true;
          if (active.size >= 100) return false;
          transaction.set(grant, { email });
          return true;
        });
        if (added === 'unavailable') return res.status(404).json({ message: 'This page is unavailable.' });
        if (!added) return res.status(400).json({ message: 'This page already has 100 invited viewers.' });
      }
      return res.json({ updated: true });
    } catch (error) {
      if (isAuthTokenError(error) || typeof error === 'object' && error && 'code' in error && String(error.code).startsWith('auth/'))
        return res.status(isAuthTokenError(error) ? authErrorStatus(error) : 401).json({ message: 'Sign in with a verified account.' });
      return res.status(503).json({ message: 'Page sharing is temporarily unavailable.' });
    }
  });
}
