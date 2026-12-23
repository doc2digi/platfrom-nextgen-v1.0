import { beforeEach, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ records: new Map<string, any>(), verify: vi.fn(), fail: false }));
vi.mock('../firebaseRuntime', () => {
  const collection = (path: string, filters: [string, any][] = []): any => ({
    doc: (id: string) => ({
      collection: (name: string) => collection(`${path}/${id}/${name}`),
      get: async () => {
        if (state.fail) throw new Error('Database unavailable');
        return { exists: state.records.has(`${path}/${id}`), data: () => state.records.get(`${path}/${id}`) };
      },
    }),
    where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]]),
    limit: () => collection(path, filters),
    get: async () => ({ docs: [...state.records].filter(([key, value]) => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1 && filters.every(([field, expected]) => value[field] === expected)).map(([key, value]) => ({ id: key.split('/').pop(), data: () => value })) }),
  });
  return { adminAuth: { verifyIdToken: state.verify }, adminFirestore: { collection, collectionGroup: () => ({ where: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) }) } };
});
import { requireAuthenticatedUser } from '../auth';
import { authenticateServerUser } from '../rbacMiddleware';
import { getActiveOrganizationMembership } from '../organizationAccess';
import { preparePasswordlessUser } from '../passwordlessAuth';

const principal = { uid: 'member', email: 'member@example.com', orgId: 'org' };
const request = () => ({ headers: { authorization: 'Bearer already-issued-token' } }) as any;
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
beforeEach(() => {
  vi.clearAllMocks(); state.records.clear(); state.fail = false;
  state.verify.mockResolvedValue({ ...principal, role: 'organization_admin', email_verified: true, firebase: { sign_in_provider: 'custom' } });
  state.records.set('users/member', { ...principal, accountScope: 'organization', accountRole: 'organization_admin', accessStatus: 'active' });
  state.records.set('organizations/org', { name: 'Workspace' });
  state.records.set('organizations/org/memberAccess/member', { ...principal, status: 'active' });
  state.records.set('organizations/org/members/member', { email: principal.email, role: 'organization_admin', status: 'active' });
});

test.each([
  ['users/member', { ...principal, accountScope: 'organization', accessStatus: 'suspended' }, 'ACCOUNT_SUSPENDED'],
  ['platformTenantControls/org', { status: 'suspended' }, 'TENANT_SUSPENDED'],
  ['organizations/org/memberAccess/member', { ...principal, status: 'suspended' }, 'ORGANIZATION_ACCESS_SUSPENDED'],
  ['organizations/org/memberAccess/member', { ...principal, status: 'revoked' }, 'ORGANIZATION_ACCESS_SUSPENDED'],
])('existing tokens cannot bypass suspension at %s', async (path, record, code) => {
  await expect(requireAuthenticatedUser(request())).resolves.toMatchObject({ uid: 'member' });
  state.records.set(path, record);
  await expect(requireAuthenticatedUser(request())).rejects.toThrow(code);
  const res = response(), next = vi.fn();
  await authenticateServerUser(request(), res as any, next);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: code }));
  expect(next).not.toHaveBeenCalled();
  await expect(getActiveOrganizationMembership('org', principal)).rejects.toThrow(code);
  await expect(preparePasswordlessUser({ ...principal, emailVerified: true })).rejects.toThrow(code);
});

test('reactivation restores access with the same existing token', async () => {
  state.records.set('platformTenantControls/org', { status: 'suspended' });
  await expect(requireAuthenticatedUser(request())).rejects.toThrow('TENANT_SUSPENDED');
  state.records.set('platformTenantControls/org', { status: 'active' });
  const req = request(), next = vi.fn();
  await authenticateServerUser(req, response() as any, next);
  expect(next).toHaveBeenCalledOnce();
  expect(req.user).toMatchObject({ role: 'organization_admin', orgId: 'org' });
});

test('pending invitees without active membership can still authenticate to accept', async () => {
  state.records.delete('organizations/org/memberAccess/member');
  state.records.get('organizations/org/members/member').status = 'invited';
  await expect(requireAuthenticatedUser(request())).resolves.toMatchObject({ uid: 'member' });
  const req = request(), next = vi.fn();
  await authenticateServerUser(req, response() as any, next);
  expect(next).toHaveBeenCalledOnce();
  expect(req.user.role).toBe('individual_creator');
  expect(req.user.orgId).toBeUndefined();
});

test('suspended roster cannot fall back to personal RBAC access', async () => {
  state.records.get('organizations/org/members/member').status = 'suspended';
  const next = vi.fn(), res = response();
  await authenticateServerUser(request(), res as any, next);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(next).not.toHaveBeenCalled();
});

test('status lookup failures deny authentication', async () => {
  state.fail = true;
  await expect(requireAuthenticatedUser(request())).rejects.toThrow('Database unavailable');
  const next = vi.fn(), res = response();
  await authenticateServerUser(request(), res as any, next);
  expect(res.status).toHaveBeenCalledWith(503);
  expect(next).not.toHaveBeenCalled();
});
