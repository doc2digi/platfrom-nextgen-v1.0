import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ suspended: false, records: [] as any[] }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: () => vi.fn() }));
vi.mock('../accountStatus', () => ({ assertTenantActive: async () => { if (mocks.suspended) throw Object.assign(new Error('TENANT_SUSPENDED'), { status: 403 }); } }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: { collection: () => ({ where: (field: string, _op: string, value: any) => ({ select() { return this; }, get: async () => ({ docs: mocks.records.filter(record => record[field] === value).map(record => ({ id: record.id, data: () => record })) }) }) }) } }));
import { registerCreatorPublishedLessonRoutes } from '../creatorPublishedLessonRoutes';
let handler: any;
beforeEach(() => {
  mocks.suspended = false;
  mocks.records = [
    ['personal', 'creator', null, 'published'], ['colleague', 'other', null, 'published'],
    ['own-org', 'creator', 'org', 'published'], ['colleague-org', 'other', 'org', 'published'],
    ['other-org', 'creator', 'other-org', 'published'], ['draft', 'creator', null, 'draft'], ['archived', 'creator', null, 'archived'],
  ].map(([id, ownerUid, orgId, status]) => ({ id, ownerUid, orgId, status, projectId: 'project', manifest: { project: { title: id, versionLabel: '1.0' }, certification: { enabled: true } }, certificationAnswerKey: { secret: true } }));
  registerCreatorPublishedLessonRoutes({ get: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
});
async function read(role: string, orgId?: string) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await handler({ user: { uid: 'creator', role, orgId }, query: { ownerUid: 'other', orgId: 'other-org' } }, res);
  return res;
}
test.each([
  ['individual_creator', undefined, ['personal']],
  ['organization_creator', 'org', ['own-org']],
  ['organization_admin', 'org', ['own-org', 'colleague-org']],
])('%s sees only published lessons in their permitted scope', async (role, orgId, expected) => {
  const res = await read(role as string, orgId as string | undefined);
  const lessons = res.json.mock.calls[0][0].lessons;
  expect(lessons.map((lesson: any) => lesson.deploymentId).sort()).toEqual((expected as string[]).slice().sort());
  expect(lessons[0]).toMatchObject({ title: expected![0], assessmentEnabled: true });
  expect(lessons[0].certificationAnswerKey).toBeUndefined();
  expect(lessons[0].manifest).toBeUndefined();
});
test.each(['individual_learner', 'organization_learner', 'organization_support', 'platform_support'])('%s cannot read creator publication records', async role => {
  expect((await read(role, 'org')).status).toHaveBeenCalledWith(403);
});
test('organization access is required and suspended tenants cannot read publications', async () => {
  expect((await read('organization_creator')).status).toHaveBeenCalledWith(403);
  mocks.suspended = true;
  expect((await read('organization_creator', 'org')).json).toHaveBeenCalledWith({ error: 'TENANT_SUSPENDED' });
});

test('organization admins can share colleague publications while project management stays owner-only', async () => {
  const res = await read('organization_admin', 'org');
  expect(res.json.mock.calls[0][0].lessons.find((lesson: any) => lesson.deploymentId === 'colleague-org')).toMatchObject({ canShare: true, canManage: false });
});
