import { randomUUID } from 'node:crypto';
import type { Express, Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { emptyLearnerFolders, updateLearnerFolders, type LearnerFolders } from '../../../domain/src/project/learnerFolders';

export function registerLearnerFolderRoutes(app: Express) {
  const handle = (write: boolean) => async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const actor = req.user;
    const role = req.accountResolution?.role || actor?.role;
    const libraryRoles = ['individual_learner', 'organization_learner', 'individual_creator', 'organization_creator',
      'organization_admin', 'organization_support', 'platform_admin', 'platform_support'];
    if (!actor || !libraryRoles.includes(role || '')) return res.status(403).json({ message: 'Sign in to organize your lessons.' });
    try {
      // Personal presentation metadata only. This never edits publications,
      // assignments or access rights, and cannot target another learner.
      const ref = adminFirestore.collection('learnerLibraryFolders').doc(actor.uid);
      if (!write) return res.json((await ref.get()).data() || emptyLearnerFolders());
      const result = await adminFirestore.runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const state = (snapshot.data() || emptyLearnerFolders()) as LearnerFolders;
        const next = updateLearnerFolders(state, req.body, randomUUID());
        transaction.set(ref, next);
        return next;
      });
      return res.json(result);
    } catch (error) {
      const failure = error as Error & { status?: number };
      return res.status(failure.status || 500).json({ message: failure.status ? failure.message : write ? 'Unable to update your folders. Please retry.' : 'Unable to load your folders. Please retry.' });
    }
  };
  app.get('/api/learner-folders', authenticateServerUser, handle(false));
  app.post('/api/learner-folders', authenticateServerUser, handle(true));
}
