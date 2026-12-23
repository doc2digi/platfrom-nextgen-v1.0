import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';

const state = vi.hoisted(() => new Map<string, Record<string, any>>());
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: vi.fn() }));
vi.mock('../publishedLessonSharing', () => ({ assertCanSharePublishedLesson: vi.fn() }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const get = async (path: string) => ({ data: () => state.get(path), exists: state.has(path) });
  return { adminFirestore: {
    collection: (name: string) => ({ doc: (id: string) => ({ path: name + '/' + id, get: () => get(name + '/' + id) }) }),
    runTransaction: async (action: (transaction: unknown) => Promise<void>) => action({
      get: (ref: { path: string }) => get(ref.path),
      create: (ref: { path: string }, value: Record<string, unknown>) => state.set(ref.path, value),
      update: (ref: { path: string }, value: Record<string, unknown>) => state.set(ref.path, { ...state.get(ref.path), ...value }),
    }),
  } };
});
import { registerLessonTemplateRoutes } from '../lessonTemplateRoutes';

const routes = new Map<string, (req: any, res: any) => Promise<void>>();
registerLessonTemplateRoutes({
  post: (route: string, _auth: unknown, handler: any) => routes.set('POST ' + route, handler),
  get: (route: string, _auth: unknown, handler: any) => routes.set('GET ' + route, handler),
} as unknown as Express);

beforeEach(() => {
  state.clear();
  state.set('projects/lesson', { creatorId: 'creator', title: 'Video lesson', description: '', videoUrl: '', videoType: 'direct',
    duration: 0, interactions: [], bookmarks: [] });
});

async function call(route: string, user: Record<string, unknown>, body?: unknown, params?: unknown) {
  const response = { status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() };
  await routes.get(route)!({ user, body, params }, response);
  return { status: response.status.mock.lastCall?.[0] ?? 200, data: response.json.mock.lastCall?.[0] };
}

const submit = 'POST /api/lesson-templates/submissions';
const act = 'POST /api/lesson-templates/submissions/:id/:action';
const read = 'GET /api/lesson-templates/:id';
const platform = { uid: 'platform', role: 'platform_admin' };
const schoolAdmin = { uid: 'admin', role: 'organization_admin', orgId: 'school' };

test('platform submissions require platform approval before publication', async () => {
  const response = await call(submit, { uid: 'creator', role: 'individual_creator' }, { projectId: 'lesson' });
  expect(response.status).toBe(201);
  const id = response.data.id;
  expect((await call(act, schoolAdmin, {}, { id, action: 'approve' })).status).toBe(404);
  expect((await call(act, platform, {}, { id, action: 'publish' })).status).toBe(409);
  expect((await call(act, platform, {}, { id, action: 'approve' })).data.status).toBe('approved');
  expect((await call(act, platform, {}, { id, action: 'publish' })).data.status).toBe('published');
  expect((await call(read, schoolAdmin, {}, { id: 'submission-' + id })).status).toBe(200);
});

test('organization submissions and published templates stay in the resolved organization', async () => {
  const creator = { uid: 'creator', role: 'organization_creator', orgId: 'school' };
  const otherAdmin = { uid: 'other', role: 'organization_admin', orgId: 'other' };
  const learner = { uid: 'learner', role: 'organization_learner', orgId: 'school' };
  const response = await call(submit, creator, { projectId: 'lesson', orgId: 'other', visibility: 'platform' });
  expect(response.status).toBe(201);
  const id = response.data.id;
  expect((await call(act, creator, {}, { id, action: 'approve' })).status).toBe(403);
  expect((await call(act, platform, {}, { id, action: 'approve' })).status).toBe(404);
  expect((await call(act, otherAdmin, {}, { id, action: 'approve' })).status).toBe(404);
  expect((await call(act, schoolAdmin, {}, { id, action: 'approve' })).status).toBe(200);
  expect((await call(act, learner, {}, { id, action: 'publish' })).status).toBe(403);
  expect((await call(act, schoolAdmin, {}, { id, action: 'publish' })).status).toBe(200);
  for (const actor of [platform, otherAdmin]) {
    expect((await call(read, actor, {}, { id: 'submission-' + id })).status).toBe(404);
  }
  expect((await call(read, creator, {}, { id: 'submission-' + id })).status).toBe(200);
});

test.each(['organization_learner', 'individual_learner', 'organization_support', 'platform_support'])('%s cannot submit a template', async role => {
  expect((await call(submit, { uid: 'creator', role, orgId: 'school' }, { projectId: 'lesson' })).status).toBe(403);
});
