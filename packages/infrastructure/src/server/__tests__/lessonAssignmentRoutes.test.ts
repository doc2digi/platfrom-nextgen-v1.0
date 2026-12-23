import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), send: vi.fn(), getUser: vi.fn() }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop(), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const doc = (path: string): any => ({ path, get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`) });
  const collection = (path: string, filters: any[] = []): any => ({
    doc: (id: string) => doc(`${path}/${id}`),
    where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]]),
    get: async () => ({ docs: [...mocks.records].filter(([key, data]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, value]) => data[field] === value)).map(([key]) => snapshot(key)) }),
  });
  return { adminAuth: { getUserByEmail: mocks.getUser }, adminFirestore: { collection, runTransaction: async (callback: any) => {
    const writes: (() => void)[] = [];
    const result = await callback({ get: (ref: any) => ref.get(), set: (ref: any, data: any) => writes.push(() => mocks.records.set(ref.path, data)), update: (ref: any, data: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...data })) });
    writes.forEach(write => write()); return result;
  } } };
});
vi.mock('../emailTemplates', async importOriginal => ({ ...await importOriginal<typeof import('../emailTemplates')>(), sendEmail: mocks.send }));
import { registerLessonAssignmentRoutes } from '../lessonAssignmentRoutes';
import { assignmentId } from '../lessonAssignments';
const handlers = new Map<string, any>();
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
const learnerProfile = { accountScope: 'individual', accountRole: 'individual_learner', persona: 'student', onboardingCompleted: true };
const assigned = () => mocks.records.get(`lessonAssignments/${assignmentId('lesson', 'learner')}`);
async function assign(role = 'individual_creator', uid = 'creator', email = 'learner@example.com') {
  const res = response();
  await handlers.get('POST')({ method: 'POST', user: { uid, role, email: 'creator@example.com', displayName: 'Creator' }, params: { deploymentId: 'lesson' }, body: { email }, protocol: 'http', get: () => 'localhost:3000' }, res);
  return res;
}
function membership(org: string, uid: string, email: string, role: string, status = 'active') {
  mocks.records.set(`organizations/${org}`, { name: org });
  mocks.records.set(`organizations/${org}/memberAccess/${uid}`, { uid, orgId: org, status });
  mocks.records.set(`organizations/${org}/members/${uid}`, { email, role, status });
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.records.clear(); handlers.clear();
  mocks.getUser.mockResolvedValue({ uid: 'learner', email: 'learner@example.com', disabled: false }); mocks.send.mockResolvedValue(undefined);
  mocks.records.set('users/learner', { ...learnerProfile });
  mocks.records.set('publishedVideoDeployments/lesson', { status: 'published', ownerUid: 'creator', projectId: 'project', manifest: { project: { title: '<Lesson>' } } });
  registerLessonAssignmentRoutes({ get: (_path: string, ...args: any[]) => handlers.set('GET', args.at(-1)), post: (_path: string, ...args: any[]) => handlers.set('POST', args.at(-1)) } as unknown as Express);
});
test('owner assigns an existing learner and sends a token-free dashboard notification', async () => {
  const res = await assign(); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ assigned: true, notificationStatus: 'sent' }));
  expect(assigned()).toMatchObject({ learnerUid: 'learner', status: 'active', assignedByUid: 'creator' });
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'learner@example.com', subject: 'Lesson assigned: <Lesson>', text: expect.stringContaining('/app/learn') }));
  const email = mocks.send.mock.calls[0][0]; expect(email.html).toContain('&lt;Lesson&gt;'); expect(email.text).not.toMatch(/token|accept|invitation/i);
  expect([...mocks.records.keys()].some(key => key.startsWith('publishedVideoInvites/'))).toBe(false);
  expect(mocks.records.get('users/learner')).toEqual(learnerProfile);
});
test('repeated requests reuse the same assignment and do not resend a sent email', async () => {
  await assign(); await assign(); expect(mocks.send).toHaveBeenCalledTimes(1);
  expect([...mocks.records.keys()].filter(key => key.startsWith('lessonAssignments/'))).toHaveLength(1);
});
test('failed notification preserves access and can be retried', async () => {
  mocks.send.mockRejectedValueOnce(new Error('Email outage'));
  const res = await assign(); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ assigned: true, notificationStatus: 'failed' })); expect(assigned().status).toBe('active');
  await assign(); expect(assigned().notificationStatus).toBe('sent'); expect(mocks.send).toHaveBeenCalledTimes(2);
});
test('platform admin can assign another creator lesson', async () => { await assign('platform_admin', 'admin'); expect(assigned()?.status).toBe('active'); });
test.each(['individual_creator', 'individual_learner', 'organization_support', 'platform_support'])('%s cannot assign another creator lesson', async role => { const res = await assign(role, 'other'); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined(); });
test('active organization creator assigns only learners in their organization', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org'; membership('org', 'creator', 'creator@example.com', 'organization_creator');
  mocks.records.set('users/learner', { ...learnerProfile, accountScope: 'organization', orgId: 'org' }); membership('org', 'learner', 'learner@example.com', 'organization_learner');
  await assign('organization_creator'); expect(assigned()?.orgId).toBe('org');
});

test('organization creator cannot read or change assignments for a colleague lesson', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org';
  membership('org', 'other', 'other@example.com', 'organization_creator');
  const res = await assign('organization_creator', 'other');
  expect(res.status).toHaveBeenCalledWith(403);
  const read = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await handlers.get('GET')({ method: 'GET', user: { uid: 'other', email: 'other@example.com', role: 'organization_creator' }, params: { deploymentId: 'lesson' }, query: {} }, read);
  expect(read.status).toHaveBeenCalledWith(403);
});
test('pending organization creator has no assignment authority', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org'; membership('org', 'creator', 'creator@example.com', 'organization_creator', 'invited');
  const res = await assign('organization_creator'); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('organization learner notification opens the organization learner dashboard', async () => {
  mocks.records.set('users/learner', { ...learnerProfile, accountScope: 'organization', orgId: 'learnerOrg' }); membership('learnerOrg', 'learner', 'learner@example.com', 'organization_learner');
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'learnerOrg';
  await assign('platform_admin'); expect(mocks.send.mock.calls[0][0].text).toContain('/app/org/learn');
});
test('unknown email cannot provision an account through assignment', async () => {
  mocks.getUser.mockRejectedValue({ code: 'auth/user-not-found' }); const res = await assign(); expect(res.status).toHaveBeenCalledWith(404); expect(assigned()).toBeUndefined(); expect(mocks.send).not.toHaveBeenCalled();
});
test.each([{ persona: 'educator', accountRole: 'individual_creator' }, { onboardingCompleted: false }, { accountScope: 'organization', orgId: 'missing' }])('rejects non-learner or pending profiles %j', async change => {
  mocks.records.set('users/learner', { ...learnerProfile, ...change }); const res = await assign(); expect(res.status).toHaveBeenCalledWith(409); expect(assigned()).toBeUndefined();
});
test('suspended learner cannot be assigned', async () => {
  mocks.records.get('users/learner').accessStatus = 'suspended'; const res = await assign(); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('suspended publishing tenant cannot assign even through platform admin', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org'; mocks.records.set('platformTenantControls/org', { status: 'suspended' }); const res = await assign('platform_admin'); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('archived lesson cannot be assigned', async () => { mocks.records.get('publishedVideoDeployments/lesson').status = 'archived'; const res = await assign(); expect(res.status).toHaveBeenCalledWith(404); });
test('in-flight email delivery is not duplicated', async () => {
  mocks.records.set(`lessonAssignments/${assignmentId('lesson', 'learner')}`, { status: 'active', notificationStatus: 'pending', notificationAttemptAt: Date.now(), assignedAt: 1 });
  await assign(); expect(mocks.send).not.toHaveBeenCalled();
});

test.each(['organization_creator', 'platform_admin'])('%s cannot assign an organization lesson to an individual learner', async role => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org'; membership('org', 'creator', 'creator@example.com', 'organization_creator');
  const res = await assign(role); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('another organization learner cannot be assigned even by platform admin', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'publisher'; mocks.records.set('organizations/publisher', {});
  mocks.records.set('users/learner', { ...learnerProfile, accountScope: 'organization', orgId: 'other' }); membership('other', 'learner', 'learner@example.com', 'organization_learner');
  const res = await assign('platform_admin'); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test.each(['individual_creator', 'platform_admin'])('%s cannot assign an individual lesson to an organization learner', async role => {
  mocks.records.set('users/learner', { ...learnerProfile, accountScope: 'organization', orgId: 'org' }); membership('org', 'learner', 'learner@example.com', 'organization_learner');
  const res = await assign(role); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('admin lookup returns existing learner details without assigning or emailing', async () => {
  mocks.records.get('users/learner').displayName = 'Taylor Learner';
  const res = response(); await handlers.get('GET')({ method: 'GET', user: { uid: 'admin', role: 'platform_admin' }, params: { deploymentId: 'lesson' }, query: { email: 'learner@example.com' } }, res);
  expect(res.json).toHaveBeenCalledWith({ learner: expect.objectContaining({ uid: 'learner', name: 'Taylor Learner', email: 'learner@example.com', scope: 'individual', status: 'active' }) });
  expect(assigned()).toBeUndefined(); expect(mocks.send).not.toHaveBeenCalled();
});
test('changed learner identity requires reviewing details again', async () => {
  const res = response(); await handlers.get('POST')({ method: 'POST', user: { uid: 'creator', role: 'individual_creator' }, params: { deploymentId: 'lesson' }, body: { email: 'learner@example.com', learnerUid: 'previous-uid' } }, res);
  expect(res.status).toHaveBeenCalledWith(409); expect(assigned()).toBeUndefined();
});

test('organization creator cannot assign personal lessons even when the owner', async () => {
  const res = await assign('organization_creator'); expect(res.status).toHaveBeenCalledWith(403); expect(assigned()).toBeUndefined();
});
test('bulk email input is rejected', async () => {
  const res = response(); await handlers.get('POST')({ method: 'POST', user: { uid: 'creator', role: 'individual_creator' }, params: { deploymentId: 'lesson' }, body: { email: ['learner@example.com'] } }, res);
  expect(res.status).toHaveBeenCalledWith(400); expect(assigned()).toBeUndefined();
});
