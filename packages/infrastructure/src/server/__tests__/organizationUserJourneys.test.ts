import { createHash } from 'node:crypto';
import type { Express } from 'express';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), claims: vi.fn(), welcome: vi.fn(), beforeTransaction: null as null | (() => void) }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string): any => ({ id: path.split('/').pop(), ref: ref(path), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const ref = (path: string): any => ({
    path, get: async () => snapshot(path), collection: (name: string) => collection(`${path}/${name}`),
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
  const collectionGroup = (name: string) => ({
    where: (field: string, _op: string, expected: string) => {
      const get = async () => ({ docs: [...mocks.records].filter(([path, value]) => path.includes('/' + name + '/') && value[field] === expected).map(([path]) => snapshot(path)) });
      return { get, limit: () => ({ get }) };
    },
  });
  return { adminFirestore: { collection, collectionGroup, runTransaction: async (callback: any) => {
    const hook = mocks.beforeTransaction; mocks.beforeTransaction = null; hook?.();
    const writes: (() => unknown)[] = [];
    const result = await callback({ get: (target: any) => target.get(), set: (target: any, data: any, options?: any) => writes.push(() => target.set(data, options)), update: (target: any, data: any) => writes.push(() => target.update(data)) });
    await Promise.all(writes.map(write => write())); return result;
  } }, adminAuth: { getUser: async () => ({ customClaims: {} }), setCustomUserClaims: mocks.claims } };
});
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: () => vi.fn() }));
vi.mock('../accountWelcome', () => ({ sendInvitationWelcome: mocks.welcome }));
vi.mock('../emailTemplates', () => ({ organizationInviteEmail: (value: any) => value, sendEmail: vi.fn() }));
import { registerOrgRoutes } from '../orgRoutes';
import { registerRbacAndSessionRoutes } from '../rbacRoutes';

const handlers = new Map<string, any>();
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() });
const actor = (role = 'organization_admin') => ({ uid: role === 'organization_admin' ? 'admin' : 'creator', email: role === 'organization_admin' ? 'admin@example.com' : 'creator@example.com', role, orgId: 'org' });
const call = async (path: string, user: any, body: any = {}, params: any = { orgId: 'org' }, headers: any = {}) => {
  const res = response(); await handlers.get(path === '/api/org/:orgId' ? 'GET ' + path : path)({ user, body, params, headers: { ...(path === "/api/org/onboard" ? { "idempotency-key": "test-creation-key" } : {}), ...headers }, query: {}, protocol: 'http', get: () => 'localhost:3000' }, res); return res;
};
const payload = (res: ReturnType<typeof response>) => res.json.mock.calls.at(-1)?.[0];

test('discovery selects the opened token plus email across multiple pending organizations', async () => {
  const user = { uid: 'new', email: 'new@example.com', role: 'individual_creator' };
  mocks.records.set('organizations/second-org/members/old', { email: user.email, status: 'revoked', invitationTokenHash: createHash('sha256').update('opened-link').digest('hex') });
  for (const [orgId, token] of [['org', 'first-link'], ['second-org', 'opened-link']]) {
    mocks.records.set(`organizations/${orgId}`, { name: orgId });
    mocks.records.set(`organizations/${orgId}/members/new`, { email: user.email, role: 'organization_creator', status: 'invited', invitationExpiresAt: Date.now() + 60_000, invitationTokenHash: createHash('sha256').update(token).digest('hex') });
  }
  const discover = (token: string, email = user.email) => call('/api/org/invitations/pending', { ...user, email }, {}, {}, { 'x-organization-invite-token': token });
  expect(payload(await discover('opened-link')).invitation.orgId).toBe('second-org');
  expect(payload(await discover('first-link')).invitation.orgId).toBe('org');
  expect(payload(await discover('wrong-link')).invitation).toBeNull();
  expect(payload(await discover('opened-link', 'someone-else@example.com')).invitation).toBeNull();
  mocks.records.get('organizations/second-org/members/new').invitationExpiresAt = 1;
  expect(payload(await discover('opened-link')).invitation).toBeNull();
});

test('RBAC returns current roster role despite stale promoted or demoted middleware roles', async () => {
  const member = actor();
  mocks.records.get('organizations/org/members/admin').role = 'organization_creator';
  expect(payload(await call('/api/rbac/me', member)).accountAccess.role).toBe('organization_creator');
  mocks.records.get('organizations/org/members/admin').role = 'organization_admin';
  expect(payload(await call('/api/rbac/me', { ...member, role: 'individual_creator' })).accountAccess.role).toBe('organization_admin');
});
beforeEach(() => {
  vi.clearAllMocks(); handlers.clear(); mocks.records.clear();
  mocks.beforeTransaction = null;
  mocks.records.set('organizations/org', { id: 'org', name: 'Test Workspace', adminEmail: 'admin@example.com' });
  for (const [uid, role] of [['admin', 'organization_admin'], ['creator', 'organization_creator']]) {
    mocks.records.set(`organizations/org/members/${uid}`, { orgId: 'org', email: `${uid}@example.com`, role, status: 'active' });
    mocks.records.set(`organizations/org/memberAccess/${uid}`, { uid, orgId: 'org', status: 'active' });
  }
  mocks.welcome.mockResolvedValue(true);
  mocks.claims.mockResolvedValue(undefined);
  const route = (path: string, ...args: any[]) => handlers.set(path, args.at(-1));
  const app = { use: vi.fn(), get: (path: string, ...args: any[]) => { route(path, ...args); handlers.set('GET ' + path, args.at(-1)); }, post: route, patch: route, delete: route } as unknown as Express;
  registerOrgRoutes(app); registerRbacAndSessionRoutes(app);
});

test('retrying accepted membership succeeds without changing roster or claiming a second seat', async () => {
  const invite = payload(await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' }));
  const token = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
  const user = { uid: 'new', email: 'new@example.com', role: 'individual_creator' };
  expect(payload(await call('/api/org/invitations/:orgId/accept', user, { token }))).toMatchObject({ success: true, role: 'organization_creator', alreadyAccepted: false });
  const record = { ...mocks.records.get(`organizations/org/members/${invite.member.id}`) };
  const retried = payload(await call('/api/org/invitations/:orgId/accept', user, { token }));
  expect(retried).toMatchObject({ success: true, alreadyAccepted: true, role: 'organization_creator', orgId: 'org' });
  expect(mocks.records.get(`organizations/org/members/${invite.member.id}`)).toEqual(record);
  expect(payload(await call('/api/org/invitations/pending', user, {}, {}, { 'x-organization-invite-token': token })).invitation).toMatchObject({ status: 'accepted', orgId: 'org' });
  expect((await call('/api/org/invitations/:orgId/accept', { ...user, uid: 'different-identity' }, { token })).status).toHaveBeenCalledWith(404);
  expect(payload(await call('/api/org/invitations/pending', { ...user, uid: 'different-identity' }, {}, {}, { 'x-organization-invite-token': token })).invitation).toBeNull();
  mocks.records.get(`organizations/org/members/${invite.member.id}`).status = 'revoked';
  expect((await call('/api/org/invitations/:orgId/accept', user, { token })).status).toHaveBeenCalledWith(404);
});

test('a claim update failure after committing acceptance is safely recoverable', async () => {
  await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_learner' });
  const token = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
  const user = { uid: 'new', email: 'new@example.com', role: 'individual_learner' };
  mocks.claims.mockRejectedValueOnce(new Error('Auth temporarily unavailable'));
  expect((await call('/api/org/invitations/:orgId/accept', user, { token })).status).toHaveBeenCalledWith(503);
  expect(mocks.records.get('organizations/org/memberAccess/new').status).toBe('active');
  expect(payload(await call('/api/org/invitations/:orgId/accept', user, { token }))).toMatchObject({ success: true, alreadyAccepted: true, role: 'organization_learner' });
  mocks.records.get('organizations/org/memberAccess/new').status = 'suspended';
  expect((await call('/api/org/invitations/:orgId/accept', user, { token })).status).toHaveBeenCalledWith(403);
  mocks.records.get('organizations/org/memberAccess/new').status = 'active';
  mocks.records.set('platformTenantControls/org', { status: 'suspended' });
  expect((await call('/api/org/invitations/:orgId/accept', user, { token })).status).toHaveBeenCalledWith(403);
});

test('acceptance rechecks rotated tokens inside the transaction instead of committing a stale invitation', async () => {
  const result = payload(await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' }));
  const token = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
  mocks.beforeTransaction = () => { mocks.records.get(`organizations/org/members/${result.member.id}`).invitationTokenHash = createHash('sha256').update('replacement-link').digest('hex'); };
  expect((await call('/api/org/invitations/:orgId/accept', { uid: 'new', email: 'new@example.com' }, { token })).status).toHaveBeenCalledWith(403);
  expect(mocks.records.has('organizations/org/memberAccess/new')).toBe(false);
});

test('organization invitation stays pending until the matching user accepts the emailed token', async () => {
  const invited = await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', name: 'New User', role: 'organization_creator' });
  expect(payload(invited)).toMatchObject({ success: true, emailSent: true, member: { status: 'invited' } });
  const input = mocks.welcome.mock.calls[0][0];
  const token = new URL(input.signInUrl).searchParams.get('organizationInvite');
  const user = { uid: 'new', email: 'new@example.com', role: 'individual_creator' };
  const pending = await call('/api/org/invitations/pending', user);
  expect(payload(pending).invitation).toMatchObject({ orgId: 'org', role: 'organization_creator' });
  expect(mocks.records.has('organizations/org/memberAccess/new')).toBe(false);
  mocks.records.set('users/new', { accountScope: 'individual', accountRole: 'individual_creator', onboardingCompleted: false, pendingMembership: { orgId: 'org', role: 'organization_creator', invitationScope: 'organization:org' } });
  expect(payload(await call('/api/rbac/me', user)).accountAccess).toMatchObject({ scope: 'individual', role: 'individual_creator' });
  const accepted = await call('/api/org/invitations/:orgId/accept', user, { token });
  expect(payload(accepted)).toMatchObject({ success: true });
  expect(mocks.records.get('users/new')).toMatchObject({ onboardingCompleted: true, accountScope: 'organization', accountRole: 'organization_creator', orgId: 'org', pendingMembership: null });
  expect(mocks.claims).toHaveBeenCalledWith('new', expect.objectContaining({ role: 'organization_creator', orgId: 'org', persona: 'educator' }));
  expect(mocks.records.get('organizations/org/memberAccess/new')).toMatchObject({ status: 'active' });
  expect(payload(await call('/api/org/invitations/pending', user)).invitation).toBeNull();
});

test('organization creators can invite learners but cannot assign administrator access', async () => {
  expect((await call('/api/org/:orgId/invite', actor('organization_creator'), { email: 'new@example.com', role: 'organization_admin' })).status).toHaveBeenCalledWith(403);
  expect(payload(await call('/api/org/:orgId/invite', actor('organization_creator'), { email: 'learner@example.com', role: 'organization_learner' })).success).toBe(true);
});

test('an unaccepted provisioned learner can be invited again after revocation', async () => {
  mocks.records.set('users/pending', { email: 'pending@example.com', accountScope: 'individual', accountRole: 'individual_learner', onboardingCompleted: false, pendingMembership: { orgId: 'org', role: 'organization_learner' } });
  mocks.records.set('organizations/org/members/previous', { email: 'pending@example.com', status: 'revoked', role: 'organization_learner' });
  const result = await call('/api/org/:orgId/invite', actor(), { email: 'pending@example.com', name: 'Pending', role: 'organization_learner' });
  expect(payload(result)).toMatchObject({ success: true, member: { status: 'invited', role: 'organization_learner' } });
  const token = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
  const user = { uid: 'pending', email: 'pending@example.com', role: 'individual_learner' };
  const discovered = await call('/api/org/invitations/pending', user, {}, {}, { 'x-organization-invite-token': token });
  expect(payload(discovered).invitation.orgId).toBe('org');
  expect(payload(await call('/api/org/invitations/:orgId/accept', user, { token })).success).toBe(true);
});

test('duplicate pending invitations and personal-account learner conflicts are rejected', async () => {
  await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' });
  expect((await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' })).status).toHaveBeenCalledWith(409);
  mocks.records.set('users/personal', { email: 'personal@example.com', accountScope: 'individual' });
  expect(payload(await call('/api/org/:orgId/invite', actor(), { email: 'personal@example.com', role: 'organization_learner' })).error).toBe('PERSONAL_ACCOUNT_EMAIL_CONFLICT');
});

test('wrong invitation tokens and an existing different organization cannot be accepted', async () => {
  await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' });
  const user = { uid: 'new', email: 'new@example.com' };
  expect((await call('/api/org/invitations/:orgId/accept', user, { token: 'wrong' })).status).toHaveBeenCalledWith(403);
  mocks.records.set('users/new', { accountScope: 'organization', orgId: 'other' });
  expect((await call('/api/org/invitations/:orgId/accept', user, { token: 'wrong' })).status).toHaveBeenCalledWith(409);
  expect(mocks.records.has('organizations/org/memberAccess/new')).toBe(false);
});

test('expired invitations are removed from sign-in discovery', async () => {
  mocks.records.set('organizations/org/members/expired', { email: 'new@example.com', status: 'invited', invitationExpiresAt: 1, invitationTokenHash: createHash('sha256').update('old').digest('hex') });
  expect(payload(await call('/api/org/invitations/pending', { email: 'new@example.com' })).invitation).toBeNull();
  expect(mocks.records.get('organizations/org/members/expired').status).toBe('expired');
});

test('invitation delivery failure retains the pending member and exposes retry information', async () => {
  mocks.welcome.mockRejectedValue(new Error('Email provider unavailable'));
  const result = payload(await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' }));
  expect(result).toMatchObject({ success: true, emailSent: false, member: { status: 'invited' } });
  expect(mocks.records.get(`organizations/org/members/${result.member.id}`).invitationDeliveryStatus).toBe('failed');
});

test('self-created workspaces finish onboarding and activate the creating administrator', async () => {
  const result = payload(await call('/api/org/onboard', { uid: 'owner', email: 'owner@example.com', role: 'individual_creator' }, { name: 'New Workspace', type: 'corporate', allowedDomains: ['example.com'] }));
  expect(result.success).toBe(true);
  expect(mocks.records.get('users/owner')).toMatchObject({ accountRole: 'organization_admin', orgId: result.organization.id, onboardingCompleted: true });
  expect(mocks.records.get(`organizations/${result.organization.id}/memberAccess/owner`).status).toBe('active');
  expect(mocks.claims).toHaveBeenCalledWith('owner', { role: 'organization_admin', orgId: result.organization.id, persona: 'educator' });
});

test('platform-created workspaces keep the nominated administrator invited and the platform actor separate', async () => {
  const platform = { uid: 'platform', email: 'platform@example.com', isPlatformAdmin: true, role: 'platform_admin' };
  const result = payload(await call('/api/org/onboard', platform, { name: 'New Workspace', type: 'corporate', adminEmail: 'owner@example.com', adminName: 'Owner' }));
  expect(result).toMatchObject({ success: true, platformAdmin: true, emailSent: true });
  const member = [...mocks.records].find(([path]) => path.startsWith(`organizations/${result.organization.id}/members/`))?.[1];
  expect(member).toMatchObject({ email: 'owner@example.com', role: 'organization_admin', status: 'invited' });
  expect(mocks.records.has('users/platform')).toBe(false);
  expect(mocks.records.has(`organizations/${result.organization.id}/memberAccess/platform`)).toBe(false);
});

test('resending rotates the invitation token and revoking prevents acceptance', async () => {
  const first = payload(await call('/api/org/:orgId/invite', actor(), { email: 'new@example.com', role: 'organization_creator' }));
  const firstUrl = mocks.welcome.mock.calls[0][0].signInUrl;
  const params = { orgId: 'org', memberId: first.member.id };
  await call('/api/org/:orgId/members/:memberId/invitation/resend', actor(), {}, params);
  const nextUrl = mocks.welcome.mock.calls[1][0].signInUrl;
  expect(nextUrl).not.toBe(firstUrl);
  const user = { uid: 'new', email: 'new@example.com' };
  expect((await call('/api/org/invitations/:orgId/accept', user, { token: new URL(firstUrl).searchParams.get('organizationInvite') })).status).toHaveBeenCalledWith(403);
  await call('/api/org/:orgId/members/:memberId/invitation/revoke', actor(), {}, params);
  expect(mocks.records.get(`organizations/org/members/${first.member.id}`).status).toBe('revoked');
  expect((await call('/api/org/invitations/:orgId/accept', user, { token: new URL(nextUrl).searchParams.get('organizationInvite') })).status).toHaveBeenCalledWith(404);
});

test('nominated admin email and stale admin claims grant no tenant authority before acceptance', async () => {
  const result = payload(await call('/api/org/:orgId/invite', actor(), { email: 'nominated@example.com', role: 'organization_admin' }));
  mocks.records.get('organizations/org').adminEmail = 'nominated@example.com';
  mocks.records.set('users/nominated', { accountScope: 'organization', accountRole: 'organization_admin', orgId: 'org' });
  const nominated = { uid: 'nominated', email: 'nominated@example.com', role: 'organization_admin', orgId: 'org' };
  expect(payload(await call('/api/rbac/me', nominated)).accountAccess.scope).toBe('individual');
  for (const path of ['/api/org/:orgId', '/api/org/:orgId/members', '/api/org/active']) {
    expect((await call(path, nominated)).status).toHaveBeenCalledWith(403);
  }
  expect((await call('/api/org/:orgId/invite', nominated, { email: 'unauthorized@example.com', role: 'organization_admin' })).status).toHaveBeenCalledWith(403);
  expect((await call('/api/org/:orgId/members/:memberId/credit-allocation', nominated, { creditAllocation: 10 }, { orgId: 'org', memberId: result.member.id })).status).toHaveBeenCalledWith(403);
  const token = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
  expect(payload(await call('/api/org/invitations/:orgId/accept', nominated, { token })).success).toBe(true);
  expect(payload(await call('/api/rbac/me', nominated)).accountAccess.role).toBe('organization_admin');
  expect(payload(await call('/api/org/:orgId/members', nominated)).members).toBeDefined();
});

test('an active access record alone cannot promote an invited roster member', async () => {
  mocks.records.get('organizations/org/members/admin').status = 'invited';
  expect((await call('/api/org/:orgId/members', actor())).status).toHaveBeenCalledWith(403);
  expect(payload(await call('/api/rbac/me', actor())).accountAccess.scope).toBe('individual');
});

test('active roster membership without active UID access grants no tenant authority', async () => {
  mocks.records.delete('organizations/org/memberAccess/admin');
  expect((await call('/api/org/:orgId/members', actor())).status).toHaveBeenCalledWith(403);
});


test('workspace retries reconcile failed claims without creating another tenant or resetting settings', async () => {
  const user = { uid: 'owner', email: 'owner@example.com', role: 'individual_creator' };
  const input = { name: 'Retry Workspace', type: 'corporate' };
  mocks.claims.mockRejectedValueOnce(new Error('Auth unavailable'));
  expect((await call('/api/org/onboard', user, input)).status).toHaveBeenCalledWith(503);
  const orgId = mocks.records.get('users/owner').orgId;
  expect(mocks.records.get('users/owner').onboardingCompleted).toBe(true);
  mocks.records.get(`organizations/${orgId}`).name = 'Edited after creation';
  expect(payload(await call('/api/org/onboard', user, input)).organization).toMatchObject({ id: orgId, name: 'Edited after creation' });
  expect([...mocks.records.keys()].filter(p => /^organizations\/[^/]+$/.test(p))).toHaveLength(2);
  expect((await call('/api/org/onboard', user, { ...input, name: 'Different' })).status).toHaveBeenCalledWith(409);
  expect((await call('/api/org/onboard', user, input, {}, { 'idempotency-key': 'different-attempt' })).status).toHaveBeenCalledWith(409);
});

test('platform workspace retries do not duplicate invitations even after provisioning creates a profile', async () => {
  const user = { uid: 'platform', email: 'platform@example.com', isPlatformAdmin: true };
  const input = { name: 'Nominated Workspace', type: 'corporate', adminEmail: 'owner@example.com' };
  const first = payload(await call('/api/org/onboard', user, input));
  mocks.records.set('users/owner', { email: 'owner@example.com', pendingMembership: { orgId: first.organization.id } });
  expect(payload(await call('/api/org/onboard', user, input)).organization.id).toBe(first.organization.id);
  expect(mocks.welcome).toHaveBeenCalledTimes(1);
});

test('workspace transaction failure leaves no organization or promoted profile', async () => {
  mocks.beforeTransaction = () => { throw new Error('Firestore unavailable'); };
  expect((await call('/api/org/onboard', { uid: 'owner', email: 'owner@example.com' }, { name: 'Atomic', type: 'corporate' })).status).toHaveBeenCalledWith(500);
  expect(mocks.records.has('users/owner')).toBe(false);
  expect([...mocks.records.keys()].filter(p => /^organizations\/[^/]+$/.test(p))).toHaveLength(1);
});


for (const status of ['expired', 'revoked']) {
  test(`re-inviting a ${status} teammate reuses their record and rotates the token`, async () => {
    const first = payload(await call('/api/org/:orgId/invite', actor(), { email: 'returning@example.com', role: 'organization_creator' }));
    const path = `organizations/org/members/${first.member.id}`;
    const oldToken = new URL(mocks.welcome.mock.calls[0][0].signInUrl).searchParams.get('organizationInvite');
    Object.assign(mocks.records.get(path), { status, invitationRevokedAt: 1, acceptedByUid: 'old-identity', acceptedInvitationTokenHash: 'old-receipt', creditAllocation: 20, creditUsed: 7 });
    const second = payload(await call('/api/org/:orgId/invite', actor(), { email: ' RETURNING@EXAMPLE.COM ', name: 'Returning teammate', role: 'organization_learner' }));
    expect(second).toMatchObject({ success: true, member: { id: first.member.id, status: 'invited', email: 'returning@example.com', role: 'organization_learner', creditAllocation: 20, creditUsed: 7 } });
    expect([...mocks.records.keys()].filter(path => path.startsWith('organizations/org/members/'))).toHaveLength(3);
    const refreshed = mocks.records.get(path);
    expect(refreshed.invitationRevokedAt).toBeUndefined();
    expect(refreshed.acceptedByUid).toBeUndefined();
    expect(refreshed.acceptedInvitationTokenHash).toBeUndefined();
    const token = new URL(mocks.welcome.mock.calls[1][0].signInUrl).searchParams.get('organizationInvite');
    expect(token).not.toBe(oldToken);
    const user = { uid: 'returning', email: 'returning@example.com' };
    expect(payload(await call('/api/org/invitations/pending', user, {}, {}, { 'x-organization-invite-token': token })).invitation.memberId).toBe(first.member.id);
    expect((await call('/api/org/invitations/:orgId/accept', user, { token: oldToken })).status).toHaveBeenCalledWith(403);
    expect(payload(await call('/api/org/invitations/:orgId/accept', user, { token })).success).toBe(true);
    expect(mocks.records.get(path).status).toBe('active');
  });
}

test('an invitation whose expiry passed is reusable without a prior discovery visit', async () => {
  const first = payload(await call('/api/org/:orgId/invite', actor(), { email: 'expired@example.com', role: 'organization_creator' }));
  mocks.records.get(`organizations/org/members/${first.member.id}`).invitationExpiresAt = 1;
  mocks.records.set('platformTenantControls/org', { seatLimit: 3 });
  const next = payload(await call('/api/org/:orgId/invite', actor(), { email: 'expired@example.com', role: 'organization_creator' }));
  expect(next).toMatchObject({ success: true, member: { id: first.member.id } });
  expect(mocks.records.get('organizations/org').stats.activeInstructors).toBe(2);
  expect(payload(await call('/api/org/:orgId/seat-availability', actor()))).toMatchObject({ used: 3, available: 0 });
});

test('a historical inactive duplicate cannot hide active, pending, or suspended membership', async () => {
  const email = 'duplicate@example.com';
  mocks.records.set('organizations/org/members/older', { email, status: 'revoked' });
  for (const status of ['active', 'invited', 'suspended']) {
    mocks.records.set('organizations/org/members/current', { email, status, invitationExpiresAt: Date.now() + 60_000 });
    const result = await call('/api/org/:orgId/invite', actor(), { email, role: 'organization_creator' });
    expect(result.status).toHaveBeenCalledWith(409);
    expect(payload(result).error).toBe(status === 'suspended' ? 'MEMBER_SUSPENDED' : 'DUPLICATE_ORGANIZATION_INVITATION');
  }
  expect(mocks.welcome).not.toHaveBeenCalled();
});

test('transaction duplicate checks catch membership created after invitation validation', async () => {
  mocks.beforeTransaction = () => mocks.records.set('organizations/org/members/concurrent', { email: 'concurrent@example.com', status: 'invited', invitationExpiresAt: Date.now() + 60_000 });
  const result = await call('/api/org/:orgId/invite', actor(), { email: 'concurrent@example.com', role: 'organization_creator' });
  expect(result.status).toHaveBeenCalledWith(409);
  expect(mocks.welcome).not.toHaveBeenCalled();
  expect([...mocks.records.keys()].filter(path => path.startsWith('organizations/org/members/'))).toHaveLength(3);
});

test('discovery and acceptance select the valid legacy pending record after older expired records', async () => {
  const email = 'legacy@example.com';
  for (const [id, token, expiresAt] of [['expired', 'old-token', 1], ['valid', 'valid-token', Date.now() + 60_000]] as const) {
    mocks.records.set(`organizations/org/members/${id}`, { id, orgId: 'org', email, status: 'invited', role: 'organization_creator', invitationExpiresAt: expiresAt, invitationTokenHash: createHash('sha256').update(token).digest('hex') });
  }
  const user = { uid: 'legacy', email };
  expect(payload(await call('/api/org/invitations/pending', user)).invitation.memberId).toBe('valid');
  expect(mocks.records.get('organizations/org/members/expired').status).toBe('expired');
  expect(payload(await call('/api/org/invitations/:orgId/accept', user, { token: 'valid-token' })).success).toBe(true);
  expect(mocks.records.get('organizations/org/members/valid').status).toBe('active');
  expect(mocks.records.get('organizations/org/members/expired').status).toBe('expired');
});

test('LMS metadata changes require an organization administrator', async () => {
  const res = await call('/api/org/:orgId/lms-metadata', actor('organization_creator'), {
    clientId: 'client', deploymentId: 'deployment', issuerUrl: '', keysetUrl: '',
  });
  expect(res.status).toHaveBeenCalledWith(403);
});

test.each(['http://lms.example.edu', 'https://user:password@lms.example.edu', 'invalid'])('LMS metadata rejects unsafe issuer URL %s', async issuerUrl => {
  const res = await call('/api/org/:orgId/lms-metadata', actor(), {
    clientId: 'client', deploymentId: 'deployment', issuerUrl, keysetUrl: '',
  });
  expect(res.status).toHaveBeenCalledWith(400);
});

test('saving LMS metadata preserves activation flags', async () => {
  const original = { enabled: false, gradeSyncEnabled: false };
  mocks.records.get('organizations/org').ltiConfig = original;
  const res = await call('/api/org/:orgId/lms-metadata', actor(), {
    clientId: ' client ', deploymentId: 'deployment', issuerUrl: 'https://lms.example.edu', keysetUrl: '',
    enabled: true, gradeSyncEnabled: true,
  });
  expect(payload(res).success).toBe(true);
  expect(mocks.records.get('organizations/org').ltiConfig).toEqual(original);
  expect(mocks.records.get('organizations/org')['ltiConfig.clientId']).toBe('client');
});
