import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
import type { AuthenticatedUser } from '../rbacMiddleware';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), send: vi.fn(), serial: Promise.resolve() as Promise<any> }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop(), exists: mocks.records.has(path), data: () => mocks.records.has(path) ? structuredClone(mocks.records.get(path)) : undefined });
  const doc = (path: string): any => ({ path, get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`) });
  const collection = (path: string, filters: any[] = []): any => ({ doc: (id: string) => doc(`${path}/${id}`), where: (field: string, op: string, value: any) => collection(path, [...filters, [field, value]]), get: async () => ({ docs: [...mocks.records].filter(([key, data]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, value]) => data[field] === value)).map(([key]) => snapshot(key)) }) });
  return { adminAuth: { getUser: async (uid: string) => ({ email: `${uid}@example.com` }) }, adminFirestore: { collection, runTransaction: (callback: any) => {
    const task = mocks.serial.then(async () => {
      const writes: (() => void)[] = [];
      const result = await callback({ get: (ref: any) => ref.get(), create: (ref: any, data: any) => { if (mocks.records.has(ref.path)) throw new Error('Already exists'); writes.push(() => mocks.records.set(ref.path, structuredClone(data))); }, set: (ref: any, data: any) => writes.push(() => mocks.records.set(ref.path, structuredClone(data))), update: (ref: any, data: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...structuredClone(data) })) });
      writes.forEach(write => write()); return result;
    }); mocks.serial = task.catch(() => {}); return task;
  } } };
});
vi.mock('../emailTemplates', async original => ({ ...await original<typeof import('../emailTemplates')>(), sendEmail: mocks.send }));
import { registerSupportRoutes } from '../supportRoutes';
import { supportQueue, canHandleTicket } from '../supportPolicy';
const routes = new Map<string, any>();
registerSupportRoutes({ get: (path: string, ...handlers: any[]) => routes.set(`GET ${path}`, handlers.at(-1)), post: (path: string, ...handlers: any[]) => routes.set(`POST ${path}`, handlers.at(-1)) } as unknown as Express);
const actor = (role = 'individual_learner', uid = 'learner', orgId?: string): AuthenticatedUser => ({ role: role as any, uid, orgId, email: `${uid}@example.com`, displayName: uid });
async function request(user: AuthenticatedUser, action = '', body: any = {}, id = '') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await routes.get(action ? 'POST /api/support/tickets/:id/:action' : 'POST /api/support/tickets')({ user, body, params: { id, action } }, res);
  return { res, ticket: res.json.mock.calls[0]?.[0]?.ticket, message: res.json.mock.calls[0]?.[0]?.message };
}
const create = (user = actor(), issueType = 'system', deploymentId?: string) => request(user, '', { subject: 'Help', initialMessage: 'Details', category: 'general', priority: 'medium', issueType, deploymentId });
const staff = actor('platform_support', 'staff');
const ticketData = (id: string) => mocks.records.get(`supportTickets/${id}`);
beforeEach(() => { mocks.records.clear(); mocks.send.mockReset().mockResolvedValue(undefined); mocks.serial = Promise.resolve(); mocks.records.set('platformStaff/staff', { email: 'staff@example.com', role: 'platform_support', status: 'active' }); });

test.each([
  ['individual_learner', 'system', 'platform_support'], ['individual_learner', 'lesson', 'creator:teacher'],
  ['individual_creator', 'system', 'platform_support'], ['individual_creator', 'lesson', 'platform_support'],
  ['organization_learner', 'system', 'organization_support:org'], ['organization_learner', 'lesson', 'creator:teacher'],
  ['organization_creator', 'system', 'organization_admin:org'], ['organization_creator', 'lesson', 'organization_admin:org'],
  ['organization_support', 'system', 'platform_support'],
])('routes %s %s to %s', (role, issue, queue) => expect(supportQueue(actor(role, 'user', 'org'), issue as any, 'teacher')).toBe(queue));

test('creation persists authenticated identity and emails requester and platform support', async () => {
  const { ticket } = await request(actor(), '', { subject: '<Help>', initialMessage: 'Details', category: 'general', priority: 'medium', issueType: 'system', userId: 'forged', queueKey: 'creator:forged', orgId: 'forged' });
  expect(ticket.userId).toBe('learner'); expect(ticket.orgId).toBe(''); expect(ticket.queueKey).toBe('platform_support'); expect(ticket.notificationStatus).toBe('sent');
  expect(mocks.send.mock.calls.map(call => call[0].to)).toEqual(['learner@example.com', 'staff@example.com']); expect(mocks.send.mock.calls[0][0].html).not.toContain('<Help>');
});
test('lesson routing uses stored creator and rejects cross-organization and inaccessible lessons', async () => {
  mocks.records.set('publishedVideoDeployments/lesson', { status: 'published', ownerUid: 'teacher', orgId: 'org', learnerVisibility: 'organization' });
  expect((await create(actor('organization_learner', 'learner', 'other'), 'lesson', 'lesson')).res.status).toHaveBeenCalledWith(403);
  const { ticket } = await create(actor('organization_learner', 'learner', 'org'), 'lesson', 'lesson'); expect(ticket.queueKey).toBe('creator:teacher');
  mocks.records.set('publishedVideoDeployments/private', { status: 'published', ownerUid: 'teacher', learnerVisibility: 'invite_only' });
  expect((await create(actor(), 'lesson', 'private')).res.status).toHaveBeenCalledWith(403);
});
test('two support members racing to claim yield one owner; other member cannot reply or resolve', async () => {
  const { ticket } = await create(); const other = actor('platform_support', 'other');
  const results = await Promise.all([request(staff, 'claim', {}, ticket.id), request(other, 'claim', {}, ticket.id)]);
  expect(results.filter(result => result.ticket)).toHaveLength(1); expect(results[1].res.status).toHaveBeenCalledWith(409);
  expect((await request(other, 'reply', { text: 'Conflicting reply' }, ticket.id)).res.status).toHaveBeenCalledWith(409);
  expect((await request(other, 'resolve', {}, ticket.id)).res.status).toHaveBeenCalledWith(409);
  expect(ticketData(ticket.id).status).toBe('in_progress');
});
test('release and lease expiry let another member claim; requester can reply while locked', async () => {
  const { ticket } = await create(); const other = actor('platform_support', 'other');
  await request(staff, 'claim', {}, ticket.id); expect((await request(actor(), 'reply', { text: 'More details' }, ticket.id)).ticket).toBeTruthy();
  await request(staff, 'release', {}, ticket.id); await request(other, 'claim', {}, ticket.id);
  ticketData(ticket.id).lock.expiresAt = Date.now() - 1; await request(staff, 'claim', {}, ticket.id); expect(ticketData(ticket.id).lock.uid).toBe('staff');
});
test('organization support shares the same exclusive lock enforcement', async () => {
  const { ticket } = await create(actor('organization_learner', 'learner', 'org'));
  const first = actor('organization_support', 'first', 'org'), second = actor('organization_support', 'second', 'org');
  const results = await Promise.all([request(first, 'claim', {}, ticket.id), request(second, 'claim', {}, ticket.id)]);
  expect(results.filter(result => result.ticket)).toHaveLength(1);
  expect((await request(second, 'resolve', {}, ticket.id)).res.status).toHaveBeenCalledWith(409);
  expect((await request(second, 'release', {}, ticket.id)).res.status).toHaveBeenCalledWith(409);
});
test('resolution requires claim and sends one resolution event; repeat resolve cannot send twice', async () => {
  const { ticket } = await create(); expect((await request(staff, 'resolve', {}, ticket.id)).res.status).toHaveBeenCalledWith(409);
  await request(staff, 'claim', {}, ticket.id); await request(staff, 'resolve', {}, ticket.id); expect(ticketData(ticket.id).lock).toBeNull();
  expect(mocks.send).toHaveBeenCalledTimes(4); await request(staff, 'resolve', {}, ticket.id); expect(mocks.send).toHaveBeenCalledTimes(4);
});
test('failed email remains retryable with same provider idempotency key', async () => {
  mocks.send.mockRejectedValueOnce(new Error('Offline')); const { ticket } = await create(); expect(ticket.notificationStatus).toBe('failed');
  const key = mocks.send.mock.calls[0][0].idempotencyKey; await request(actor(), 'retry-email', {}, ticket.id); expect(ticketData(ticket.id).notificationStatus).toBe('sent'); expect(mocks.send.mock.calls[1][0].idempotencyKey).toBe(key);
});
test('organization support creates a linked platform escalation, without exposing the original conversation', async () => {
  const { ticket } = await create(actor('organization_learner', 'learner', 'org')); const orgSupport = actor('organization_support', 'helper', 'org');
  await request(orgSupport, 'claim', {}, ticket.id); await request(orgSupport, 'escalate', { text: 'Cannot fix playback after retrying.' }, ticket.id);
  const child = ticketData(ticketData(ticket.id).escalationTicketId); expect(child.queueKey).toBe('platform_support'); expect(child.userId).toBe('helper'); expect(child.parentTicketId).toBe(ticket.id); expect(child.messages).toHaveLength(1);
  expect((await request(orgSupport, 'escalate', { text: 'Again' }, ticket.id)).res.status).toHaveBeenCalledWith(409);
  expect(canHandleTicket(actor('organization_support', 'other', 'other'), ticket)).toBe(false); expect(canHandleTicket(staff, ticket)).toBe(false);
});
test('unrelated users cannot read or mutate a ticket and creators only handle their own lesson queue', async () => {
  const { ticket } = await create(); expect((await request(actor('individual_learner', 'other'), 'reply', { text: 'Leak' }, ticket.id)).res.status).toHaveBeenCalledWith(404);
  const lesson = { ...ticket, queueKey: 'creator:teacher' }; expect(canHandleTicket(actor('individual_creator', 'teacher'), lesson)).toBe(true); expect(canHandleTicket(actor('individual_creator', 'other'), lesson)).toBe(false);
});
test('ticket listing includes only own requests and authorized queue', async () => {
  const { ticket } = await create(); const orgTicket = (await create(actor('organization_learner', 'orgLearner', 'org'))).ticket;
  const list = async (user: AuthenticatedUser) => { const res = { json: vi.fn(), status: vi.fn().mockReturnThis() }; await routes.get('GET /api/support/tickets')({ user }, res); return res.json.mock.calls[0][0].tickets; };
  expect((await list(staff)).map((item: any) => item.id)).toEqual([ticket.id]); expect((await list(actor('organization_support', 'helper', 'org'))).map((item: any) => item.id)).toEqual([orgTicket.id]); expect(await list(actor('organization_support', 'helper', 'other'))).toEqual([]);
});
