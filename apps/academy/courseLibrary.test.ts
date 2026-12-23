import type { Express } from 'express';
import { beforeEach, expect, test, vi } from 'vitest';

const records = vi.hoisted(() => new Map<string, Record<string, any>>());
vi.mock('../../packages/infrastructure/src/server/rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('./access', () => ({ requireAcademyPermission: vi.fn() }));
vi.mock('../../packages/infrastructure/src/server/firebaseRuntime', () => {
  const doc = (path: string) => ({
    id: path.split('/').at(-1), ref: { path }, data: () => records.get(path),
    get: (key: string) => records.get(path)?.[key], collection: (name: string) => collection(path + '/' + name, false),
  });
  function collection(path: string, group: boolean, filters: [string, unknown][] = []) {
    return {
      doc: (id: string) => doc(path + '/' + id),
      where: (field: string, _op: string, value: unknown) => collection(path, group, [...filters, [field, value]]),
      select() { return this; }, limit() { return this; },
      data: () => ({ docs: [...records].filter(([key, value]) =>
        (group ? key.split('/').at(-2) === path : key.slice(0, key.lastIndexOf('/')) === path) &&
        filters.every(([field, expected]) => value[field] === expected)).map(([key]) => doc(key)) }),
      async get() { return this.data(); },
    };
  }
  return { adminFirestore: {
    collection: (path: string) => collection(path, false), collectionGroup: (name: string) => collection(name, true),
    runTransaction: (callback: (tx: unknown) => unknown) => callback({ get: (ref: { data(): unknown }) =>
      typeof (ref as { collection?: unknown }).collection === 'function' ? ref : ref.data() }),
  } };
});
import { registerCourseLibrary } from './courseLibrary';

const handlers = new Map<string, (req: any, res: any) => Promise<void>>();
registerCourseLibrary({ get: (path: string, ...stack: any[]) => handlers.set(path, stack.at(-1)) } as unknown as Express);

const base = { ownerUid: 'owner', status: 'published', schemaVersion: 2, title: 'Released course', archived: false };
const course = (id: string) => 'studioAuthors/owner/courses/' + id;
beforeEach(() => {
  records.clear();
  records.set(course('public-course'), { ...base, visibility: 'public' });
  records.set(course('school-course'), { ...base, visibility: 'organization', orgId: 'school' });
  records.set(course('foreign-course'), { ...base, visibility: 'organization', orgId: 'other' });
  records.set(course('draft'), { ...base, status: 'draft', visibility: 'public' });
  records.set(course('archived'), { ...base, archived: true, visibility: 'public' });
  records.set(course('unlisted'), base);
  records.set('unrelated/a/courses/public', { ...base, visibility: 'public' });
});

async function request(path: string, input: Record<string, unknown> = {}) {
  const response = { set: vi.fn(), json: vi.fn(), status: vi.fn().mockReturnThis() };
  await handlers.get(path)!({ query: {}, ...input }, response);
  return { code: response.status.mock.lastCall?.[0] ?? 200, data: response.json.mock.lastCall?.[0] };
}

test('public guests can find only explicitly listed, released Studio courses', async () => {
  const { data } = await request('/api/course-library/public');
  expect(data.courses.map((item: { id: string }) => item.id)).toEqual(['public-course']);
});

test('organization listing and direct links use the resolved organization', async () => {
  const user = { role: 'organization_learner', orgId: 'school' };
  const { data } = await request('/api/course-library/organization', { user, query: { orgId: 'other' } });
  expect(data.courses.map((item: { id: string }) => item.id)).toEqual(['school-course']);
  const direct = '/api/course-library/organization/:authorId/:courseId';
  const params = { authorId: 'owner', courseId: 'foreign-course' };
  expect((await request(direct, { user, params })).code).toBe(404);
  expect((await request(direct, { user: { role: 'platform_admin', orgId: 'other' }, params })).code).toBe(403);
});

test('a public release opens a reachable learner page without returning assessment answers', async () => {
  const parent = course('public-course') + '/nodes/';
  for (const [id, parentId, kind] of [
    ['m', 'public-course', 'module'], ['t', 'm', 'topic'], ['s', 't', 'section'], ['p', 's', 'page'],
  ]) records.set(parent + id, { ownerUid: 'owner', parentId, kind, position: 0, title: id, blocks: kind === 'page'
    ? [{ kind: 'assessment', fields: { assessment: 'private answer key' } }] : [] });
  const response = await request('/api/course-library/public/:authorId/:courseId',
    { params: { authorId: 'owner', courseId: 'public-course' } });
  expect(response.code).toBe(200);
  expect(response.data.page.id).toBe('p');
  expect(JSON.stringify(response.data)).not.toContain('private answer key');
});
