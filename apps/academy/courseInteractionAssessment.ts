import type { Express } from 'express';
import { createHash } from 'node:crypto';
import { adminFirestore } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from '../../packages/infrastructure/src/server/auth';
import { verifyAIAppCheck } from '../../packages/infrastructure/src/server/aiAppCheck';
import { AIProtectionError } from '../../packages/infrastructure/src/server/aiProtection';
import { consumeSharedRateLimit } from '../../packages/infrastructure/src/server/aiSharedStore';
import { parseDefinition, gradeState } from './src/interactive/engine';
import { studioPageForViewer } from './studioSharing';
import { validId } from '../../packages/domain/src/course/courseModel';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function registerCourseInteractionAssessment(app: Express) {
  app.post('/api/course-interactions/grade', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const actor = await requireAuthenticatedUser(req);
      await verifyAIAppCheck(req);
      const { authorId, courseId, pageId, blockId, action, state, revision, requestId } = req.body ?? {};
      if (![authorId, courseId, pageId, blockId].every(value => typeof value === 'string' && validId(value)) || !['status', 'submit'].includes(action)) {
        return res.status(400).json({ message: 'Invalid assessment reference.' });
      }
      const found = await studioPageForViewer(actor, authorId, courseId, pageId);
      const block = found?.page.blocks.find(item => item.id === blockId && item.kind === 'interactive');
      if (!block) return res.status(404).json({ message: 'Assessment unavailable.' });
      const definition = parseDefinition(block.fields.definition);
      if (!definition.task?.graded || definition.task.hidden) return res.status(409).json({ message: 'Not a graded assessment.' });

      const currentRevision = hash(definition), marks = definition.task.marks!, limit = definition.task.attempts;
      const ref = adminFirestore.collection('academyInteractiveAttempts').doc(hash([actor.uid, authorId, courseId, pageId, blockId, currentRevision]));
      const view = (data: any) => ({ revision: currentRevision, attempts: data?.attempts ?? 0, earned: data?.earned ?? 0, marks, complete: (data?.earned ?? 0) === marks || (data?.attempts ?? 0) >= limit });
      if (action === 'status') return res.json(view((await ref.get()).data()));
      if (revision !== currentRevision || typeof requestId !== 'string' || !validId(requestId)) return res.status(409).json({ message: 'Assessment changed. Refresh before submitting.' });
      if (!await consumeSharedRateLimit(`course-interaction-grade:${actor.uid}`, 20)) return res.status(429).json({ message: 'Try again in a minute.' });
      let earned: number;
      try { earned = gradeState(definition, state); } catch { return res.status(400).json({ message: 'Invalid experiment state.' }); }
      const result = await adminFirestore.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (view(current).complete || current?.requests?.includes(requestId)) return view(current);
        const next = {
          attempts: (current?.attempts ?? 0) + 1,
          earned: Math.max(current?.earned ?? 0, earned),
          requests: [...(current?.requests ?? []), requestId], updatedAt: Date.now(), uid: actor.uid,
          authorId, courseId, pageId, blockId, revision: currentRevision, objectiveIds: block.objectiveIds ?? [],
        };
        tx.set(ref, next);
        return view(next);
      });
      return res.json(result);
    } catch (error) {
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json({ message: 'Sign in again.' });
      if (error instanceof AIProtectionError) return res.status(error.status).json({ message: error.message });
      return res.status(503).json({ message: 'Assessment service unavailable.' });
    }
  });
}
