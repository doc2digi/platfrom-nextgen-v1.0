import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ lesson: {} as any, activeMembership: true, suspended: false }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../accountStatus', () => ({ assertTenantActive: async () => { if (mocks.suspended) throw Object.assign(new Error('TENANT_SUSPENDED'), { status: 403 }); } }));
vi.mock('../organizationAccess', () => ({ getActiveOrganizationMembership: async (_id: string, actor: any) => mocks.activeMembership ? { role: actor.role } : null }));
vi.mock('../firebaseRuntime', () => {
  const ref = { get: async () => ({ data: () => mocks.lesson }) };
  return { adminFirestore: { collection: () => ({ doc: () => ref }), runTransaction: async (work: any) => work({ get: () => ref.get(), update: (_ref: any, value: any) => { mocks.lesson = { ...mocks.lesson, ...value }; } }) } };
});
import { registerLessonSharingRoutes } from '../lessonSharingRoutes';
let handler: any;
beforeEach(() => {
  mocks.activeMembership = true; mocks.suspended = false;
  mocks.lesson = { status: 'published', ownerUid: 'creator', learnerVisibility: 'invite_only', manifest: { questions: ['unchanged'] }, projectSnapshot: { title: 'Immutable lesson' }, createdAt: 1000 };
  registerLessonSharingRoutes({ post: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
});
async function share(role = 'individual_creator', uid = 'creator', orgId?: string, visibility = 'free_platform') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await handler({ params: { deploymentId: 'existing' }, user: { uid, role, orgId }, body: { visibility } }, res);
  return res;
}
test.each(['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin'])('%s shares an existing publication without changing its content or owner', async role => {
  const orgId = role.startsWith('organization_') ? 'org' : undefined;
  if (orgId) mocks.lesson.orgId = orgId;
  const uid = role.endsWith('_admin') ? 'admin' : 'creator';
  const original = { ...mocks.lesson };
  expect((await share(role, uid, orgId)).json).toHaveBeenCalledWith({ visibility: 'free_platform' });
  expect(mocks.lesson).toMatchObject({ ...original, learnerVisibility: 'free_platform' });
});
test('public access can be restricted again without creating a deployment', async () => {
  await share(); await share('individual_creator', 'creator', undefined, 'invite_only');
  expect(mocks.lesson.learnerVisibility).toBe('invite_only');
  expect(mocks.lesson.createdAt).toBe(1000);
});
test.each(['individual_learner', 'organization_support', 'platform_support'])('%s cannot change sharing access', async role => {
  expect((await share(role)).status).toHaveBeenCalledWith(403);
  expect(mocks.lesson.learnerVisibility).toBe('invite_only');
});
test('ownership and organization boundaries are enforced', async () => {
  expect((await share('individual_creator', 'other')).status).toHaveBeenCalledWith(403);
  mocks.lesson.orgId = 'org';
  expect((await share('organization_admin', 'admin', 'other-org')).status).toHaveBeenCalledWith(403);
  expect((await share('organization_creator', 'other', 'org')).status).toHaveBeenCalledWith(403);
  mocks.activeMembership = false;
  expect((await share('organization_admin', 'admin', 'org')).status).toHaveBeenCalledWith(403);
});
test('archived lessons and suspended tenants cannot be shared', async () => {
  mocks.lesson.status = 'archived';
  expect((await share()).status).toHaveBeenCalledWith(409);
  mocks.lesson.status = 'published'; mocks.lesson.orgId = 'org'; mocks.suspended = true;
  expect((await share('platform_admin', 'admin')).status).toHaveBeenCalledWith(403);
});
