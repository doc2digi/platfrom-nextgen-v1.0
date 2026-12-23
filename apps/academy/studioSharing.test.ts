import express from 'express';
import { once } from 'node:events';
import { expect, test, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const deleteError = vi.hoisted(() => vi.fn());
vi.mock('../../packages/infrastructure/src/server/assessmentScoring', () => ({
  gradeAssessmentResponses: async (questions, answers) => Object.fromEntries(questions.map(question => [
    question.id, { fraction: answers[question.id] === 'complete answer' ? 1 : 0,
      feedback: 'Scored against the rubric.' },
  ])),
}));
vi.mock('../../packages/infrastructure/src/server/aiAppCheck', () => ({ verifyAIAppCheck: async () => undefined }));
vi.mock('../../packages/infrastructure/src/server/aiSharedStore', () => ({ consumeSharedRateLimit: async () => true }));
vi.mock('../../packages/infrastructure/src/server/auth', () => ({
  requireAuthenticatedUser: async request => {
    const token = request.headers.authorization;
    if (!token) throw new Error('MISSING_AUTH_TOKEN');
    const uid = token.replace('Bearer ', '');
    return { uid, email: uid + '@example.com' };
  },
  isAuthTokenError: error => error.message === 'MISSING_AUTH_TOKEN',
  authErrorStatus: () => 401,
}));
vi.mock('../../packages/infrastructure/src/server/firebaseRuntime', () => {
  const collection = (path: string) => ({
    path,
    doc: (id: string) => doc(path + '/' + id),
    where: (field: string, _operator: string, value: unknown) => ({ get: async () => ({
      docs: [...store].filter(([key, data]) => key.startsWith(path + '/') &&
        !key.slice(path.length + 1).includes('/') && data[field] === value)
        .map(([key, data]) => ({ id: key.split('/').at(-1), data: () => data })),
    }) }),
    limit: () => ({ get: async () => {
      const matches = [...store].filter(([key]) => key.startsWith(path + '/'));
      return { size: matches.length, docs: matches.map(([, data]) => ({ get: (key: string) => data[key] })) };
    }}),
  });
  const doc = (path: string) => ({
    path, id: path.split('/').at(-1),
    get: async () => ({ id: path.split('/').at(-1), exists: store.has(path),
      data: () => store.get(path), get: (key: string) => store.get(path)?.[key] }),
    delete: async () => { store.delete(path); },
    collection: (name: string) => collection(path + '/' + name),
    listCollections: async () => [...new Set([...store.keys()].filter(key => key.startsWith(path + '/'))
      .map(key => key.slice(path.length + 1).split('/')[0]))].map(name => collection(path + '/' + name)),
  });
  return { adminFirestore: { collection,
    recursiveDelete: async reference => {
      deleteError();
      for (const key of store.keys()) if (key.startsWith(reference.path + '/')) store.delete(key);
    },
    runTransaction: async action => action({
      get: reference => reference.get(),
      set: (reference, data) => store.set(reference.path, data),
      create: (reference, data) => store.set(reference.path, data),
      update: (reference, data) => store.set(reference.path, { ...store.get(reference.path), ...data }),
    }),
  } };
});
import { registerStudioAssessments } from './studioAssessments';
import { registerStudioSharing } from './studioSharing';
import { registerStudioCourses } from './studioCourses';

test('archives and restores an owned course and retries an interrupted permanent deletion', async () => {
  const root = 'studioAuthors/lifecycle-owner/courses/course';
  const page = root + '/nodes/page';
  const grant = page + '/viewers/learner';
  store.set(root, { ownerUid: 'lifecycle-owner', schemaVersion: 2, status: 'draft', archived: false, revision: 1 });
  store.set(page, { kind: 'page', ownerUid: 'lifecycle-owner' });
  store.set(grant, { email: 'learner@example.com' });
  const app = express();
  app.use(express.json());
  registerStudioCourses(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not start');
    const update = (action: string, user?: string) => fetch('http://127.0.0.1:' + address.port + '/api/studio/course-management', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(user && { Authorization: 'Bearer ' + user }) },
      body: JSON.stringify({ courseId: 'course', action }),
    });
    expect((await update('delete')).status).toBe(401);
    expect((await update('archive', 'another-author')).status).toBe(404);
    expect((await update('archive', 'lifecycle-owner')).status).toBe(200);
    expect(store.get(root)?.archived).toBe(true);
    expect(store.has(grant)).toBe(true);
    expect((await update('restore', 'lifecycle-owner')).status).toBe(200);
    expect(store.get(root)?.archived).toBe(false);
    deleteError.mockImplementationOnce(() => { throw new Error('Temporary write error'); });
    expect((await update('delete', 'lifecycle-owner')).status).toBe(503);
    expect(store.get(root)).toMatchObject({ archived: true, status: 'deleting' });
    expect((await update('restore', 'lifecycle-owner')).status).toBe(409);
    expect((await update('delete', 'lifecycle-owner')).status).toBe(200);
    expect(store.has(root)).toBe(false);
    expect(store.has(page)).toBe(false);
    expect(store.has(grant)).toBe(false);
    expect((await update('delete', 'lifecycle-owner')).status).toBe(200);
  } finally { server.close(); }
});

test('only the owner can grant and revoke read access to a named page', async () => {
  const root = 'studioAuthors/owner/courses/course';
  store.set(root, { ownerUid: 'owner', schemaVersion: 2, title: 'Private course' });
  store.set(root + '/nodes/section', { kind: 'section', parentId: 'topic' });
  store.set(root + '/nodes/topic', { kind: 'topic', parentId: 'module' });
  store.set(root + '/nodes/module', { kind: 'module', parentId: 'course', title: 'Shared lesson module', position: 1 });
  store.set(root + '/nodes/intro', { kind: 'module', parentId: 'course', title: 'Private module title', position: 0 });
  store.set(root + '/nodes/page', { ownerUid: 'owner', kind: 'page', title: 'Private page', parentId: 'section' });
  const app = express();
  app.use(express.json());
  registerStudioSharing(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Test server did not start');
    const endpoint = 'http://127.0.0.1:' + addr.port + '/api/studio/page-share';
    const address = { courseId: 'course', pageId: 'page', authorId: 'owner' };
    const read = (user?: string) => fetch(endpoint + '?' + new URLSearchParams({ ...address, view: '1' }),
      { headers: user ? { Authorization: 'Bearer ' + user } : {} });
    const update = (user: string, action: string) => fetch(endpoint, { method: 'POST',
      headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...address, action, email: 'viewer@example.com' }),
    });
    expect((await read()).status).toBe(401);
    expect((await read('viewer')).status).toBe(404);
    expect((await update('viewer', 'grant')).status).toBe(404);
    expect((await update('owner', 'grant')).status).toBe(200);
    const shared = await read('viewer');
    expect(shared.status).toBe(200);
    expect((await shared.json()).moduleContext).toMatchObject({
      courseTitle: 'Private course', moduleTitle: 'Shared lesson module', moduleNumber: 2, moduleCount: 2,
      firstModuleTitle: 'Course start', lastModuleTitle: 'Course end',
    });
    expect((await read('other')).status).toBe(404);
    expect((await update('owner', 'revoke')).status).toBe(200);
    expect((await read('viewer')).status).toBe(404);
  } finally { server.close(); }
});

test('shared written assessment keeps answer keys private, scores a submission, and resumes revision', async () => {
  const root = 'studioAuthors/teacher/courses/history';
  const q = (id, marks) => ({ id, marks, prompt: 'Explain ' + id, modelAnswer: 'Private model answer for ' + id,
    rubric: [{ description: 'Identify the key idea', points: marks }], hint: 'Think about the lesson.', revisionPrompt: 'Try ' + id });
  store.set(root, { ownerUid: 'teacher', schemaVersion: 2 });
  store.set(root + '/nodes/exam', { ownerUid: 'teacher', kind: 'page', title: 'History exam', blocks: [{
    id: 'test', kind: 'assessment', fields: { title: 'Written exam', assessment: JSON.stringify({
      totalMarks: 20, sections: [{ title: 'Section A', questions: [q('first', 10), q('second', 10)] }],
    }) },
  }] });
  const app = express();
  app.use(express.json());
  registerStudioSharing(app);
  registerStudioAssessments(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Test server did not start');
    const base = 'http://127.0.0.1:' + addr.port + '/api/studio/';
    const address = { authorId: 'teacher', courseId: 'history', pageId: 'exam' };
    const bearer = (user: string) => ({ Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' });
    const send = (user: string, action: Record<string, unknown>) => fetch(base + 'assessment', { method: 'POST',
      headers: bearer(user), body: JSON.stringify({ ...address, blockId: 'test', ...action }) });
    const read = (user: string) => fetch(base + 'assessment?' + new URLSearchParams({ ...address, blockId: 'test' }), { headers: bearer(user) });
    expect((await read('learner')).status).toBe(404);
    expect((await fetch(base + 'page-share', { method: 'POST', headers: bearer('teacher'),
      body: JSON.stringify({ ...address, action: 'grant', email: 'learner@example.com' }) })).status).toBe(200);
    const publicPage = await fetch(base + 'page-share?' + new URLSearchParams({ ...address, view: '1' }), { headers: bearer('learner') });
    expect(await publicPage.text()).not.toContain('Private model answer');
    expect(await (await read('learner')).json()).toEqual({});
    const graded = await (await send('learner', { action: 'submit', answers: { first: 'complete answer', second: 'partial' } })).json();
    expect(graded.result).toMatchObject({ earned: 10, total: 20 });
    expect(graded.revision).toMatchObject({ id: 'second', index: 1, count: 1, hintUsed: false });
    expect(graded.result.questions[1].modelAnswer).toContain('Private model answer');
    expect((await send('learner', { action: 'revise', questionId: 'first', answer: 'complete answer' })).status).toBe(409);
    const hint = await (await send('learner', { action: 'hint', questionId: 'second' })).json();
    expect(hint.revision.hintUsed).toBe(true);
    const revised = await (await send('learner', { action: 'revise', questionId: 'second', answer: 'complete answer' })).json();
    expect(revised).toMatchObject({ complete: true, result: { earned: 10 }, previous: { earned: 10, hintUsed: true } });
    expect(await (await read('learner')).json()).toEqual(revised);
    expect((await read('other')).status).toBe(404);
  } finally { server.close(); }
});
