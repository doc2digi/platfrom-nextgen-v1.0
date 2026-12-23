import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ documents: new Map<string, any>(), fail: false, transaction: vi.fn() }));
vi.mock('../../packages/infrastructure/src/server/auth', () => ({
  requireAuthenticatedUser: async (req: any) => {
    if (!req.headers.authorization) throw new Error('MISSING_AUTH_TOKEN');
    return { uid: req.headers.authorization.replace('Bearer ', '') };
  },
  isAuthTokenError: (error: Error) => error.message === 'MISSING_AUTH_TOKEN', authErrorStatus: () => 401,
}));
vi.mock('../../packages/infrastructure/src/server/firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').at(-1), data: () => state.documents.get(path) });
  const collection = (path: string, filter?: [string, unknown]): any => ({
    doc: (id: string) => document(path + '/' + id),
    where: (field: string, _op: string, value: unknown) => collection(path, [field, value]),
    get: async () => {
      if (state.fail) throw new Error('Database transport unavailable');
      return { docs: [...state.documents].filter(([key, data]) => key.startsWith(path + '/') &&
        !key.slice(path.length + 1).includes('/') && (!filter || data[filter[0]] === filter[1])).map(([key]) => snapshot(key)) };
    },
  });
  const document = (path: string): any => ({
    get: async () => snapshot(path), collection: (name: string) => collection(path + '/' + name),
  });
  state.transaction.mockImplementation(async operation => operation({ get: (ref: any) => ref.get() }));
  return { adminFirestore: { collection, runTransaction: state.transaction } };
});
import { registerStudioCourses } from './studioCourses';
let server: Server; let base: string;
beforeAll(async () => {
  const app = express(); app.use(express.json()); registerStudioCourses(app);
  await new Promise<void>(done => { server = app.listen(0, '127.0.0.1', done); });
  base = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); });
beforeEach(() => {
  state.documents.clear(); state.fail = false; vi.clearAllMocks();
  state.documents.set('studioAuthors/teacher/courses/course', { ownerUid: 'teacher', schemaVersion: 2, title: 'Physics', status: 'draft', revision: 3 });
  state.documents.set('studioAuthors/teacher/courses/course/nodes/page', { ownerUid: 'teacher', kind: 'page', title: 'Forces', blocks: [] });
});
const request = (path: string, uid?: string) => fetch(base + path, { headers: uid ? { Authorization: 'Bearer ' + uid } : {} });

test('course reads require authentication and ignore browser-supplied author IDs', async () => {
  expect((await request('/api/studio/courses')).status).toBe(401);
  const response = await request('/api/studio/courses?uid=teacher', 'other-author');
  expect(await response.json()).toEqual({ courses: [] });
  expect((await request('/api/studio/courses/course', 'other-author')).status).toBe(404);
});
test('list returns owned course summaries without nodes or internal ownership fields', async () => {
  const response = await request('/api/studio/courses', 'teacher');
  expect(response.headers.get('cache-control')).toContain('no-store');
  const data = await response.json();
  expect(data.courses).toEqual([expect.objectContaining({ id: 'course', title: 'Physics', status: 'draft' })]);
  expect(data.courses[0]).not.toHaveProperty('nodes'); expect(data.courses[0]).not.toHaveProperty('ownerUid');
});
test('course content and revision are read in one read-only transaction', async () => {
  const response = await request('/api/studio/courses/course', 'teacher');
  expect(response.status).toBe(200);
  const { course } = await response.json();
  expect(course).toMatchObject({ id: 'course', revision: 3, nodes: [{ id: 'page', title: 'Forces' }] });
  expect(course.nodes[0]).not.toHaveProperty('ownerUid');
  expect(state.transaction).toHaveBeenCalledWith(expect.any(Function), { readOnly: true });
});
test('invalid IDs, deleting courses and database failures produce bounded API errors', async () => {
  expect((await request('/api/studio/courses/bad%2Fid', 'teacher')).status).toBe(400);
  state.documents.get('studioAuthors/teacher/courses/course').status = 'deleting';
  expect((await request('/api/studio/courses/course', 'teacher')).status).toBe(404);
  state.fail = true;
  const response = await request('/api/studio/courses', 'teacher');
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ message: 'Studio could not load your courses. Please try again.' });
});
