import { beforeEach, test, expect, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), queue: Promise.resolve() as Promise<any> }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const doc = (path: string): any => ({ path, get: async () => ({ data: () => mocks.records.get(path) }) });
  return { adminFirestore: {
    collection: (path: string) => ({ doc: (id: string) => doc(`${path}/${id}`) }),
    runTransaction: (work: any) => {
      const task = mocks.queue.catch(() => {}).then(async () => {
        const writes: (() => void)[] = [];
        const result = await work({ get: (ref: any) => ref.get(), set: (ref: any, data: any) => writes.push(() => mocks.records.set(ref.path, data)), delete: (ref: any) => writes.push(() => mocks.records.delete(ref.path)) });
        writes.forEach(write => write()); return result;
      });
      mocks.queue = task; return task;
    },
  } };
});
import { registerLessonSessionLockRoutes, assertLessonLease, lessonLockRef } from '../lessonSessionLocks';
import { adminFirestore } from '../firebaseRuntime';
let handler: any;
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const replacement = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
beforeEach(() => {
  mocks.records.clear(); mocks.queue = Promise.resolve();
  mocks.records.set('publishedVideoLearnerSessions/session', { learnerId: 'learner', deploymentId: 'lesson', evidence: { currentTime: 30 } });
  mocks.records.set('publishedVideoLearnerSessions/alternate', { learnerId: 'learner', deploymentId: 'lesson' });
  registerLessonSessionLockRoutes({ post: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
});
async function action(action: string, lease = owner, uid = 'learner', sessionId = 'session') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await handler({ params: { sessionId }, body: { action, lease }, user: { uid } }, res);
  return res;
}
test('concurrent players and alternate enrollments cannot acquire the same learner lesson', async () => {
  const results = await Promise.all([action('acquire'), action('acquire', replacement, 'learner', 'alternate')]);
  expect(results.filter(res => res.status.mock.calls.some(([code]) => code === 409))).toHaveLength(1);
});
test('takeover invalidates old writes and old cleanup cannot release new lock', async () => {
  await action('acquire'); await action('takeover', replacement);
  const validate = (lease: string) => adminFirestore.runTransaction(transaction => assertLessonLease(transaction, 'learner', 'lesson', lease));
  await expect(validate(owner)).rejects.toThrow('LESSON_OPEN_ELSEWHERE');
  await expect(validate(replacement)).resolves.toBeUndefined();
  expect((await action('heartbeat')).status).toHaveBeenCalledWith(409);
  await action('release');
  await expect(validate(replacement)).resolves.toBeUndefined();
});
test('expired locks recover and current owner can release on close', async () => {
  await action('acquire');
  const ref = lessonLockRef('learner', 'lesson') as any;
  mocks.records.get(ref.path).expiresAt = Date.now() - 1;
  expect((await action('heartbeat')).status).toHaveBeenCalledWith(409);
  expect((await action('acquire', replacement)).json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  await action('release', replacement);
  expect(mocks.records.has(ref.path)).toBe(false);
});
test('another user cannot claim someone else’s session', async () => {
  expect((await action('takeover', replacement, 'other')).status).toHaveBeenCalledWith(403);
});
