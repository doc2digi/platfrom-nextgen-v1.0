import type { Express } from 'express';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), claims: vi.fn(), welcome: vi.fn(), create: vi.fn(), deleteIdentity:vi.fn(), organizations: vi.fn(), directory: vi.fn(), invitations: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string): any => ({ id: path.split('/').pop(), updateTime:{isEqual:()=>true}, ref: ref(path), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const ref = (path: string): any => ({
    path, delete: async () => mocks.records.delete(path), get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`),
    set: async (data: any, options?: any) => mocks.records.set(path, options?.merge ? { ...mocks.records.get(path), ...data } : data),
    update: async (data: any) => mocks.records.set(path, { ...mocks.records.get(path), ...data }),
  });
  const collection = (path: string, filters: any[] = [], limit = Infinity): any => ({
    doc: (id: string) => ref(`${path}/${id}`),
    where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]], limit),
    limit: (value: number) => collection(path, filters, value),
    get: async () => {
      const docs = [...mocks.records].filter(([key, data]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, value]) => data[field] === value)).slice(0, limit).map(([key]) => snapshot(key));
      return { docs, empty: !docs.length };
    },
  });
  return { adminFirestore: { collection, runTransaction: async (callback: any) => {
    const writes: (() => unknown)[] = [];
    const result = await callback({ get: (target: any) => target.get(), set: (target: any, data: any, options?: any) => writes.push(() => target.set(data, options)), update: (target: any, data: any) => writes.push(() => target.update(data)) });
    await Promise.all(writes.map(write => write())); return result;
  } }, adminAuth: { createUser: mocks.create, getUserByEmail: async () => ({uid:'new'}), deleteUser: mocks.deleteIdentity, getUser: async () => ({ email: 'new@example.com', displayName: 'New User', customClaims: {} }), setCustomUserClaims: mocks.claims } };
});
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: () => vi.fn() }));
vi.mock('../accountWelcome', () => ({ sendCreatedUserWelcome: mocks.welcome }));
vi.mock('../emailTemplates', () => ({ organizationInviteEmail: (value: any) => value, sendEmail: vi.fn() }));
vi.mock('../credits', () => ({ adjustCredits: vi.fn() }));
vi.mock('../entitlements', () => ({ configuredPlans: vi.fn() }));
vi.mock('../paymentCredentials', () => ({ paymentConfig: vi.fn(), paymentSettingsSummary: vi.fn(), savePaymentSettings: vi.fn() }));
vi.mock('../aiSharedStore', () => ({ consumeSharedRateLimit: vi.fn() }));
vi.mock('../platformUserDirectory', () => ({ platformUserDirectory: mocks.directory, platformActiveInvitations: mocks.invitations, platformUserSummaries: vi.fn() }));
vi.mock('../platformOrganizationSummaries', () => ({ platformOrganizationSummaries: mocks.organizations }));
import { registerPlatformRoutes } from '../platformRoutes';

const handlers = new Map<string, any>();
const response = () => ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
const actor = { uid: 'platform', email: 'platform@example.com', role: 'platform_admin', isPlatformAdmin: true };
const call = async (body: any, user: any = actor, path = '/api/platform/users') => {
  const res = response(); await handlers.get(path)({ user, body, params: {} }, res); return res;
};
const payload = (res: ReturnType<typeof response>) => res.json.mock.calls.at(-1)?.[0];
const input = { email: 'new@example.com', displayName: 'New User', accountRole: 'organization_creator', orgId: 'org', reason: 'Requested by organization' };
beforeEach(() => {
  vi.clearAllMocks(); handlers.clear(); mocks.records.clear();
  vi.stubEnv('RESEND_API_KEY', 'test-key'); vi.stubEnv('RESEND_FROM_EMAIL', 'test@example.com');
  mocks.records.set('organizations/org', { id: 'org', name: 'Test Workspace' });
  mocks.welcome.mockResolvedValue(true); mocks.organizations.mockResolvedValue([]); mocks.directory.mockResolvedValue({ users: [], organizations: [] }); mocks.invitations.mockResolvedValue([]);
  mocks.create.mockImplementation(async (data: any) => ({ ...data, uid: 'new' }));
  const route = (path: string, ...args: any[]) => handlers.set(path, args.at(-1));
  registerPlatformRoutes({ use: vi.fn(), get: (path: string, ...args: any[]) => { if (['/api/platform/lessons', '/api/platform/organizations', '/api/platform/user-directory', '/api/platform/invitations'].includes(path)) route(path, ...args); }, post: route, patch: vi.fn(), delete:(path:string,...args:any[])=>route('DELETE '+path,...args) } as unknown as Express);
});
afterEach(() => vi.unstubAllEnvs());

test('platform-created organization users receive active membership and completed onboarding', async () => {
  const result = await call(input);
  expect(result.status).toHaveBeenCalledWith(201);
  expect(payload(result)).toMatchObject({ uid: 'new', emailSent: true });
  expect(mocks.records.get('users/new')).toMatchObject({ accountScope: 'organization', accountRole: 'organization_creator', onboardingCompleted: true });
  expect(mocks.records.get('organizations/org/memberAccess/new')).toMatchObject({ status: 'active' });
  expect(mocks.welcome).toHaveBeenCalledWith('new');
});

test('platform-created individual learners receive no organization membership', async () => {
  await call({ ...input, accountRole: 'individual_learner', orgId: null });
  expect(mocks.records.get('users/new')).toMatchObject({ accountScope: 'individual', persona: 'student', accountRole: 'individual_learner', onboardingCompleted: true });
  expect(mocks.records.has('organizations/org/memberAccess/new')).toBe(false);
});

test('failed welcome delivery does not undo successful account creation', async () => {
  mocks.welcome.mockResolvedValue(false);
  const result = await call(input);
  expect(result.status).toHaveBeenCalledWith(201);
  expect(payload(result).emailSent).toBe(false);
  expect(mocks.records.has('users/new')).toBe(true);
});

test('organization administrators cannot use platform user creation', async () => {
  const result = await call(input, { uid: 'org-admin', role: 'organization_admin' });
  expect(result.status).toHaveBeenCalledWith(403);
  expect(mocks.records.has('users/new')).toBe(false);
});


test.each(['/api/platform/users', '/api/platform/support-staff'])('%s provisions support identity, profile, claims, audit and the standard welcome', async path => {
  const body = path.endsWith('support-staff') ? { email: ' NEW@EXAMPLE.COM ', name: 'New User', reason: 'Support operator requested', accountRole: 'platform_admin' } : { ...input, accountRole: 'platform_support', orgId: null };
  const result = await call(body, actor, path);
  expect(result.status).toHaveBeenCalledWith(201);
  expect(payload(result)).toMatchObject({ uid: 'new', emailSent: true });
  expect(mocks.create).toHaveBeenCalledWith({ email: 'new@example.com', displayName: 'New User' });
  expect(mocks.claims).toHaveBeenCalledWith('new', { role: 'platform_support', persona: 'educator' });
  expect(mocks.records.get('users/new')).toMatchObject({ accountScope: 'platform', accountRole: 'platform_support', orgId: null, onboardingCompleted: true, accessStatus: 'active' });
  expect([...mocks.records].find(([key]) => key.startsWith('platformAuditEvents/'))?.[1]).toMatchObject({ action: 'user.created', changes: { uid: 'new', accountRole: 'platform_support' } });
  expect([...mocks.records.keys()].some(key => key.startsWith('platformStaff/'))).toBe(false);
  expect(mocks.welcome).toHaveBeenCalledWith('new');
  if (path.endsWith('support-staff')) expect(payload(result).staff).toMatchObject({ id: 'new', role: 'platform_support', status: 'active' });
});

test('the support compatibility route requires a reason, email delivery configuration, and platform authority', async () => {
  const input = { email: 'new@example.com', name: 'Support', reason: 'Requested by platform' };
  const path = '/api/platform/support-staff';
  expect((await call({ ...input, reason: '' }, actor, path)).status).toHaveBeenCalledWith(400);
  expect((await call({ ...input, orgId: 'org' }, actor, path)).status).toHaveBeenCalledWith(400);
  expect((await call(input, { uid: 'support', role: 'platform_support' }, path)).status).toHaveBeenCalledWith(403);
  vi.stubEnv('RESEND_API_KEY', '');
  expect((await call(input, actor, path)).status).toHaveBeenCalledWith(503);
  expect(mocks.create).not.toHaveBeenCalled();
  expect(mocks.records.has('users/new')).toBe(false);
});

test('support welcome failure retains the created account and duplicate identity returns conflict', async () => {
  const input = { email: 'new@example.com', name: 'Support', reason: 'Requested by platform' };
  const path = '/api/platform/support-staff';
  mocks.welcome.mockResolvedValue(false);
  expect(payload(await call(input, actor, path))).toMatchObject({ uid: 'new', emailSent: false });
  mocks.create.mockRejectedValueOnce(Object.assign(new Error('Already registered'), { code: 'auth/email-already-exists' }));
  const duplicate = await call(input, actor, path);
  expect(duplicate.status).toHaveBeenCalledWith(409);
  expect(payload(duplicate).message).toMatch(/Edit that account/);
  expect(mocks.records.get('users/new').accountRole).toBe('platform_support');
  expect(mocks.welcome).toHaveBeenCalledTimes(1);
});

test('lesson summaries reject non-admin users and invalid cursors before data reads', async () => {
  const handler = handlers.get('/api/platform/lessons');
  const denied = response();
  await handler({ user: { uid: 'learner', email: 'learner@example.com', isPlatformAdmin: false }, query: {} }, denied);
  expect(denied.status).toHaveBeenCalledWith(403);
  const invalid = response();
  await handler({ user: actor, query: { cursor: 'invalid' } }, invalid);
  expect(invalid.status).toHaveBeenCalledWith(400);
});

test('organization summaries require platform access and return private responses', async () => {
  const handler = handlers.get('/api/platform/organizations');
  const denied = response();
  await handler({ user: { uid: 'learner', email: 'learner@example.com' } }, denied);
  expect(denied.status).toHaveBeenCalledWith(403); expect(mocks.organizations).not.toHaveBeenCalled();
  const allowed = response(); await handler({ user: actor }, allowed);
  expect(allowed.json).toHaveBeenCalledWith({ organizations: [] });
  expect(allowed.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});

test.each(['/api/platform/user-directory', '/api/platform/invitations'])('%s rejects non-admin requests and keeps successful data private', async path => {
  const handler = handlers.get(path);
  const denied = response(); await handler({ user: { uid: 'learner', email: 'learner@example.com' } }, denied);
  expect(denied.status).toHaveBeenCalledWith(403);
  expect(mocks.directory).not.toHaveBeenCalled(); expect(mocks.invitations).not.toHaveBeenCalled();
  const allowed = response(); await handler({ user: actor }, allowed);
  expect(allowed.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});

test('only platform admins can revoke pending invitations and accepted access is preserved', async () => {
  const handler = handlers.get('/api/platform/invitations/:type/:id/revoke');
  const path = 'publishedVideoInvites/invite';
  mocks.records.set(path, {status: 'sent'});
  const request = {params: {type: 'lesson', id: 'invite'}, body: {reason: 'Wrong recipient'}};
  const denied = response();
  await handler({...request, user: {uid: 'learner', email: 'learner@example.com'}}, denied);
  expect(denied.status).toHaveBeenCalledWith(403);
  expect(mocks.records.get(path).status).toBe('sent');
  await handler({...request, user: actor}, response());
  expect(mocks.records.get(path).status).toBe('revoked');
  mocks.records.set(path, {status: 'redeemed', learnerUid: 'learner'});
  const accepted = response();
  await handler({...request, user: actor}, accepted);
  expect(accepted.status).toHaveBeenCalledWith(409);
  expect(mocks.records.get(path)).toEqual({status: 'redeemed', learnerUid: 'learner'});
});

test('removing a VLearn profile blocks VLearn access and keeps the shared identity', async () => {
  mocks.records.set('users/new',{uid:'new',email:'new@example.com',accountRole:'individual_learner'});
  const res=response();
  await handlers.get('DELETE /api/platform/users/:uid')({user:actor,params:{uid:'new'},body:{reason:'Product account removal'}},res);
  expect(payload(res)).toEqual({success:true});
  expect(mocks.records.get('users/new')).toEqual({uid:'new',accessStatus:'suspended',removedAt:expect.any(Number)});
  expect(mocks.deleteIdentity).not.toHaveBeenCalled();
});
