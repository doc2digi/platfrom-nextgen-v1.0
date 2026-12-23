import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), active: true, failDelete: '' }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../accountStatus', () => ({ assertTenantActive: async () => {} }));
vi.mock('../organizationAccess', () => ({ getActiveOrganizationMembership: async (_id: string, actor: any) => mocks.active ? { role: actor.role } : null }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string): any => ({ id: path.split('/').pop(), ref: ref(path), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const ref = (path: string): any => ({ path, id: path.split('/').pop(), get: async () => snapshot(path), delete: async () => { if (mocks.failDelete === path) { mocks.failDelete = ''; throw new Error('Temporary cleanup failure'); } mocks.records.delete(path); } });
  return { adminFirestore: { collection: (collection: string) => ({ doc: (id: string) => ref(`${collection}/${id}`), where: (field: string, _op: string, value: any) => ({ get: async () => { const docs = [...mocks.records].filter(([key, data]) => key.startsWith(`${collection}/`) && data[field] === value).map(([key]) => snapshot(key)); return { docs, size: docs.length }; } }) }), runTransaction: async (work: any) => {
    const writes: Array<() => void> = [];
    const result = await work({ get: (doc: any) => doc.get(), update: (doc: any, data: any) => writes.push(() => mocks.records.set(doc.path, { ...mocks.records.get(doc.path), ...data })), set: (doc: any, data: any) => writes.push(() => mocks.records.set(doc.path, data)), delete: (doc: any) => writes.push(() => mocks.records.delete(doc.path)) });
    writes.forEach(write => write()); return result;
  } } };
});
import { registerLessonDeletionRoutes } from '../lessonDeletionRoutes';
let handler: any;
beforeEach(() => {
  mocks.records.clear(); mocks.active = true; mocks.failDelete = '';
  mocks.records.set('publishedVideoDeployments/lesson', { ownerUid: 'creator', status: 'published', projectId: 'project', manifest: { project: { title: 'Lesson' } } });
  mocks.records.set('publishedVideoDeployments/other', { ownerUid: 'creator', status: 'published', projectId: 'project' });
  mocks.records.set('projects/project', { title: 'Original project' });
  for (const collection of ['lessonAssignments', 'publishedVideoInvites', 'publishedVideoLearnerSessions', 'publishedVideoGuestSessions', 'publishedVideoInteractionEvents', 'certificationAssessmentAttempts', 'issuedCertificates']) {
    mocks.records.set(`${collection}/own`, { deploymentId: 'lesson' });
    mocks.records.set(`${collection}/other`, { deploymentId: 'other' });
  }
  registerLessonDeletionRoutes({ delete: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
});
async function remove(role = 'individual_creator', uid = 'creator', orgId?: string, reason = 'Old release') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await handler({ params: { deploymentId: 'lesson' }, user: { uid, role, orgId }, body: { reason } }, res);
  return res;
}
test.each(['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin'])('%s deletes only the permitted version and its related learner records', async role => {
  const orgId = role.startsWith('organization_') ? 'org' : undefined;
  if (orgId) mocks.records.get('publishedVideoDeployments/lesson').orgId = orgId;
  expect((await remove(role, role.endsWith('_admin') ? 'admin' : 'creator', orgId)).json).toHaveBeenCalledWith({ success: true });
  expect(mocks.records.has('publishedVideoDeployments/lesson')).toBe(false);
  expect(mocks.records.has('publishedVideoDeployments/other')).toBe(true);
  expect(mocks.records.has('projects/project')).toBe(true);
  expect([...mocks.records.keys()].filter(key => key.endsWith('/own'))).toHaveLength(0);
  expect([...mocks.records.keys()].filter(key => key.endsWith('/other'))).toHaveLength(8);
  expect([...mocks.records.values()].find(record => record.action === 'deployment.deleted')).toMatchObject({ reason: 'Old release', actor: { uid: role.endsWith('_admin') ? 'admin' : 'creator' } });
});
test('another creator, cross-tenant admin and inactive member cannot delete', async () => {
  expect((await remove('individual_creator', 'other')).status).toHaveBeenCalledWith(403);
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org';
  expect((await remove('organization_creator', 'other', 'org')).status).toHaveBeenCalledWith(403);
  expect((await remove('organization_admin', 'admin', 'other-org')).status).toHaveBeenCalledWith(403);
  mocks.active = false;
  expect((await remove('organization_admin', 'admin', 'org')).status).toHaveBeenCalledWith(403);
  expect(mocks.records.has('publishedVideoInvites/own')).toBe(true);
});
test.each(['individual_learner', 'organization_support', 'platform_support'])('%s cannot delete a publication', async role => {
  expect((await remove(role)).status).toHaveBeenCalledWith(403);
  expect(mocks.records.get('publishedVideoDeployments/lesson').status).toBe('published');
});
test('deletion requires an explicit reason', async () => {
  expect((await remove('individual_creator', 'creator', undefined, '')).status).toHaveBeenCalledWith(400);
  expect(mocks.records.has('publishedVideoInvites/own')).toBe(true);
});
test('partial cleanup blocks access and can be retried without touching another version', async () => {
  mocks.failDelete = 'publishedVideoInvites/own';
  expect((await remove()).status).toHaveBeenCalledWith(500);
  expect(mocks.records.get('publishedVideoDeployments/lesson')).toMatchObject({ status: 'archived', deletionPending: true });
  expect((await remove()).json).toHaveBeenCalledWith({ success: true });
  expect(mocks.records.has('publishedVideoDeployments/lesson')).toBe(false);
  expect(mocks.records.has('publishedVideoInvites/other')).toBe(true);
});
