import type { Express } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { authErrorStatus, isAuthTokenError, requireAuthenticatedUser } from '../../packages/infrastructure/src/server/auth';
import { adminFirestore } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { validId } from '../../packages/domain/src/course/courseModel';
import type { AuthenticatedRequest } from '../../packages/infrastructure/src/server/rbacMiddleware';

export function registerStudioCourses(app: Express) {
  const readUid = async (req: import('express').Request) =>
    (req as AuthenticatedRequest).user?.uid ?? (await requireAuthenticatedUser(req)).uid;
  const readFailure = (error: unknown, res: import('express').Response) => {
    if (isAuthTokenError(error) || String((error as { code?: string })?.code).startsWith('auth/'))
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : 401).json({ message: 'Sign in with a verified account.' });
    return res.status(503).json({ message: 'Studio could not load your courses. Please try again.' });
  };

  // These routes also run behind Academy's /api/studio role/membership gate.
  // Keep the author scope server-owned; never accept a browser-supplied UID.
  app.get('/api/studio/courses', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const uid = await readUid(req);
      const snapshot = await adminFirestore.collection('studioAuthors').doc(uid).collection('courses')
        .where('schemaVersion', '==', 2).get();
      const courses = snapshot.docs.flatMap(record => {
        const data = record.data();
        if (data.ownerUid !== uid) return [];
        return [{ id: record.id, title: String(data.title || 'Untitled'), status: String(data.status || 'draft'),
          subject: String(data.subject || ''), grade: String(data.grade || ''), board: String(data.board || ''),
          archived: data.archived === true, deleting: data.status === 'deleting', updatedAt: data.updatedAt?.toMillis() }];
      }).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
      return res.json({ courses });
    } catch (error) { return readFailure(error, res); }
  });

  app.get('/api/studio/courses/:courseId', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!validId(req.params.courseId)) return res.status(400).json({ message: 'Choose a valid course.' });
    try {
      const uid = await readUid(req);
      const ref = adminFirestore.collection('studioAuthors').doc(uid).collection('courses').doc(req.params.courseId);
      // Read metadata and nodes from one consistent server snapshot.
      const course = await adminFirestore.runTransaction(async tx => {
        const record = await tx.get(ref);
        const data = record.data();
        if (!data || data.ownerUid !== uid || data.schemaVersion !== 2 || data.status === 'deleting') return null;
        const entries = await tx.get(ref.collection('nodes'));
        const { title, board, grade, subject, language, description, status, version, revision, archived, objectives } = data;
        return { id: record.id, title, board, grade, subject, language, description, status, version, revision, archived, objectives,
          nodes: entries.docs.map(entry => {
            const { ownerUid: _owner, ...node } = entry.data();
            return { ...node, id: entry.id };
          }) };
      }, { readOnly: true });
      if (!course) return res.status(404).json({ message: 'Course not found.' });
      return res.json({ course });
    } catch (error) { return readFailure(error, res); }
  });

  app.post('/api/studio/course-management', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const { uid } = await requireAuthenticatedUser(req);
      const { action, courseId } = req.body ?? {};
      if (typeof courseId !== 'string' || !validId(courseId) ||
        (action !== 'archive' && action !== 'restore' && action !== 'delete'))
        return res.status(400).json({ message: 'Choose a valid course and action.' });

      const ref = adminFirestore.collection('studioAuthors').doc(uid).collection('courses').doc(courseId);
      const result = await adminFirestore.runTransaction(async transaction => {
        const course = (await transaction.get(ref)).data();
        if (!course || course.ownerUid !== uid || course.schemaVersion !== 2) return 'missing';
        if (course.status === 'deleting') return action === 'delete' ? 'ready' : 'deleting';
        const archived = action !== 'restore';
        if (action !== 'delete' && course.archived === archived) return 'ready';
        transaction.update(ref, {
          archived, updatedAt: FieldValue.serverTimestamp(), revision: FieldValue.increment(1),
          ...(action === 'delete' && { status: 'deleting' }),
        });
        return 'ready';
      });
      if (result === 'missing') {
        if (action === 'delete') return res.json({ updated: true });
        return res.status(404).json({ message: 'Course not found.' });
      }
      if (result === 'deleting') return res.status(409).json({ message: 'This course is being permanently deleted.' });
      if (action === 'delete') {
        // Keep the course record available for retry until all of its content has been deleted.
        const collections = await ref.listCollections();
        for (const collection of collections) await adminFirestore.recursiveDelete(collection);
        await ref.delete();
      }
      return res.json({ updated: true });
    } catch (error) {
      if (isAuthTokenError(error) || typeof error === 'object' && error && 'code' in error && String(error.code).startsWith('auth/'))
        return res.status(isAuthTokenError(error) ? authErrorStatus(error) : 401).json({ message: 'Sign in with a verified account.' });
      return res.status(503).json({ message: req.body?.action === 'delete'
        ? 'Deletion could not finish. Retry from the course library or Archived.'
        : 'Course management is temporarily unavailable.' });
    }
  });
}
