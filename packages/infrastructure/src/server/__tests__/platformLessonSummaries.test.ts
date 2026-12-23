import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ docs: [] as any[], reads: [] as string[], selected: [] as string[], getAll: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {
  collection: (name: string) => {
    if (name === 'users') return { doc: (id: string) => ({ id }) };
    const query: any = {
      where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(),
      select: (...fields: string[]) => { state.selected = fields; return query; },
      startAfter: (createdAt: number, id: string) => { query.cursor = { createdAt, id }; return query; },
      limit: (count: number) => { query.count = count; return query; },
      get: async () => {
        state.reads.push(name);
        const docs = state.docs.filter(doc => !query.cursor || doc.data.createdAt < query.cursor.createdAt || (doc.data.createdAt === query.cursor.createdAt && doc.id < query.cursor.id))
          .sort((a, b) => b.data.createdAt - a.data.createdAt || b.id.localeCompare(a.id)).slice(0, query.count);
        return { docs: docs.map(doc => ({ id: doc.id, data: () => doc.data })) };
      },
    };
    return query;
  },
  getAll: state.getAll,
} }));
import { decodeLessonCursor, platformLessonSummaries } from '../platformLessonSummaries';
beforeEach(() => {
  state.docs = []; state.reads = []; state.selected = [];
  state.getAll.mockReset().mockImplementation(async (...args: any[]) => args.slice(0, -1).map(doc => ({ id: doc.id, data: () => ({ displayName: 'Publisher', email: 'publisher@example.com', privateField: 'secret' }) })));
});
test('summary pagination preserves equal-date ordering and reads only listing fields', async () => {
  state.docs = Array.from({ length: 55 }, (_, i) => ({ id: `lesson-${String(i).padStart(3, '0')}`, data: { ownerUid: 'publisher', createdAt: 100, manifest: { project: { title: `Lesson ${i}` } }, projectSnapshot: { transcript: 'private full lesson' } } }));
  const first = await platformLessonSummaries();
  const second = await platformLessonSummaries(decodeLessonCursor(first.nextCursor));
  expect(first.lessons).toHaveLength(50);
  expect(second.lessons).toHaveLength(5);
  expect(second.nextCursor).toBeNull();
  expect(new Set([...first.lessons, ...second.lessons].map(lesson => lesson.deploymentId)).size).toBe(55);
  expect(first.lessons[0]).toMatchObject({ deploymentId: 'lesson-054', publisherName: 'Publisher' });
  expect(JSON.stringify(first)).not.toContain('private');
  expect(state.reads).toEqual(['publishedVideoDeployments', 'publishedVideoDeployments']);
  expect(state.selected).not.toContain('projectSnapshot');
  expect(state.selected).toContain('manifest.project.title');
  expect(state.getAll).toHaveBeenCalledWith({ id: 'publisher' }, { fieldMask: ['displayName', 'email'] });
});
test('empty pages skip publisher reads and malformed cursors fail before querying', async () => {
  expect(await platformLessonSummaries()).toEqual({ lessons: [], nextCursor: null });
  expect(state.getAll).not.toHaveBeenCalled();
  for (const value of ['', 'invalid', ['x'], Buffer.from(JSON.stringify({ createdAt: 1, id: '../bad' })).toString('base64url')]) expect(() => decodeLessonCursor(value)).toThrow('INVALID_LESSON_CURSOR');
});


test('private account example copies do not appear as platform publications', async () => {
  state.docs = [
    { id: 'source', data: { ownerUid: 'publisher', createdAt: 1, manifest: { project: { title: 'Source lesson' } } } },
    { id: 'copy', data: { ownerUid: 'publisher', createdAt: 2, exampleLearnerUid: 'learner', manifest: { project: { title: 'Private example copy' } } } },
  ];
  expect((await platformLessonSummaries()).lessons.map(lesson => lesson.deploymentId)).toEqual(['source']);
});
