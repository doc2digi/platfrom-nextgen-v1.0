import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mock = vi.hoisted(() => ({ records: new Map<string, any>(), reads: [] as string[], fields: [] as string[][], masks: [] as any[] }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snap = (path: string) => ({ id: path.split('/').at(-1), data: () => mock.records.get(path) });
  const collection = (path: string, filters: any[] = []): any => ({
    doc: (id: string) => ({ path: `${path}/${id}` }),
    where: (field: string, op: string, value: unknown) => collection(path, [...filters, [field, value]]),
    select: (...fields: string[]) => { mock.fields.push(fields); return collection(path, filters); },
    get: async () => { mock.reads.push(path); return { docs: [...mock.records].filter(([key, data]) => key.startsWith(`${path}/`) && filters.every(([field, value]) => data[field] === value)).map(([key]) => snap(key)) }; },
  });
  return { adminFirestore: { collection, getAll: async (...args: any[]) => { mock.masks.push(args.at(-1)); return args.slice(0, -1).map(ref => snap(ref.path)); } } };
});
import { registerLessonAssignmentReporting } from '../lessonAssignmentReporting';
let handler: any;
registerLessonAssignmentReporting({ get: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
const deployment = (id: string, ownerUid: string, orgId?: string) => mock.records.set(`publishedVideoDeployments/${id}`, { ownerUid, orgId, projectId: id, status: 'published', manifest: { project: { title: id, versionLabel: '1.0' }, secret: 'excluded' }, projectSnapshot: { large: true } });
async function call(role: string, orgId?: string, uid = 'creator') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() };
  await handler({ user: { role, orgId, uid }, query: { orgId: 'other', ownerUid: 'other' } }, res);
  return { res, data: res.json.mock.calls[0]?.[0] };
}
beforeEach(() => {
  mock.records.clear(); mock.reads = []; mock.fields = []; mock.masks = [];
  deployment('own', 'creator', 'school'); deployment('colleague', 'colleague', 'school'); deployment('outside', 'other', 'other'); deployment('personal', 'individual');
  mock.records.set('users/creator', { displayName: 'Teacher One', privateSecret: 'secret' });
  mock.records.set('users/colleague', { displayName: 'Teacher Two' });
  mock.records.set('users/admin', { displayName: 'School Admin' });
  mock.records.set('lessonAssignments/a', { ownerUid: 'creator', orgId: 'school', deploymentId: 'own', learnerUid: 'student', learnerEmail: 'student@example.com', learnerName: 'Student One', status: 'active', assignedByUid: 'admin', assignedAt: 1 });
});
test('organization creator sees only owned lessons in the current organization, even with forged scope parameters', async () => {
  deployment('stale', 'creator', 'other');
  const { data, res } = await call('organization_creator', 'school');
  expect(data.lessons.map((row: any) => row.deploymentId)).toEqual(['own']);
  expect(data.lessons[0]).toMatchObject({ creatorName: 'Teacher One', assignedCount: 1, learners: [expect.objectContaining({ name: 'Student One', assignedBy: 'School Admin' })] });
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  expect(mock.reads).toEqual(['publishedVideoDeployments', 'lessonAssignments', 'publishedVideoInvites']);
  expect(mock.fields.flat()).not.toContain('projectSnapshot');
  expect(mock.masks).toEqual([{ fieldMask: ['displayName', 'name'] }, { fieldMask: ['name', 'branding.orgName'] }]);
  expect(JSON.stringify(data)).not.toContain('secret');
});
test('organization admin sees all workspace creators and no other tenant or individual lessons', async () => {
  const { data } = await call('organization_admin', 'school', 'admin');
  expect(data.scope).toBe('organization');
  expect(data.lessons.map((row: any) => row.deploymentId).sort()).toEqual(['colleague', 'own']);
});
test('platform admin sees every creator and organization, including lessons with zero assignments', async () => {
  const { data } = await call('platform_admin');
  expect(data.lessons).toHaveLength(4);
  expect(data.lessons.find((row: any) => row.deploymentId === 'outside').assignedCount).toBe(0);
});
test('individual creator cannot see organization lessons with a legacy matching owner', async () => {
  deployment('oldOrg', 'individual', 'school');
  expect((await call('individual_creator', undefined, 'individual')).data.lessons.map((row: any) => row.deploymentId)).toEqual(['personal']);
});
test.each(['individual_learner', 'organization_learner', 'organization_support', 'platform_support'])('%s cannot read learner rosters', async role => {
  expect((await call(role, 'school')).res.status).toHaveBeenCalledWith(403);
  expect(mock.reads).toEqual([]);
});
test('organization roles without a resolved organization fail closed', async () => {
  expect((await call('organization_admin')).res.status).toHaveBeenCalledWith(403);
});
test('deduplicates direct assignments and invitations, separates pending, excludes revoked/expired and wrong-tenant records', async () => {
  const base = { ownerUid: 'creator', deploymentId: 'own', orgId: 'school', status: 'sent', expiresAt: Date.now() + 10000, assignedByName: 'Inviter', createdAt: 2 };
  mock.records.set('publishedVideoInvites/duplicate', { ...base, recipientEmail: 'student@example.com' });
  mock.records.set('publishedVideoInvites/pending', { ...base, recipientEmail: 'pending@example.com', tokenHash: 'private-token' });
  mock.records.set('publishedVideoInvites/accepted', { ...base, recipientEmail: 'accepted@example.com', status: 'redeemed', expiresAt: 1 });
  mock.records.set('publishedVideoInvites/expired', { ...base, recipientEmail: 'expired@example.com', expiresAt: 1 });
  mock.records.set('publishedVideoInvites/revoked', { ...base, recipientEmail: 'revoked@example.com', status: 'revoked' });
  mock.records.set('lessonAssignments/wrongTenant', { ownerUid: 'creator', orgId: 'other', deploymentId: 'own', learnerEmail: 'wrong@example.com', status: 'active' });
  const { data } = await call('organization_creator', 'school');
  expect(data.lessons[0]).toMatchObject({ assignedCount: 2, invitedCount: 1 });
  expect(data.lessons[0].learners).toHaveLength(3);
  expect(JSON.stringify(data)).not.toMatch(/private-token|wrong@example|expired@example|revoked@example/);
});
