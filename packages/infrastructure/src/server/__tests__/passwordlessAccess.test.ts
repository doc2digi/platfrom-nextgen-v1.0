import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), getProfile: vi.fn(), membership: vi.fn() }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: mocks.membership }));
vi.mock('../firebaseRuntime', () => ({ adminAuth: { verifyIdToken: mocks.verify }, adminFirestore: { collection: () => ({ doc: () => ({ get: mocks.getProfile }) }) } }));
import { requireAuthenticatedUser } from '../auth';
import { authenticateServerUser } from '../rbacMiddleware';
beforeEach(() => { vi.clearAllMocks(); mocks.membership.mockResolvedValue(null); mocks.verify.mockResolvedValue({ uid: 'admin', email_verified: true, role: 'platform_admin', firebase: { sign_in_provider: 'custom' } }); mocks.getProfile.mockResolvedValue({ data: () => ({ passwordChangeRequired: true }) }); });
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
test('rejects password sessions even for platform administrators', async () => {
  mocks.verify.mockResolvedValue({ uid: 'admin', email_verified: true, role: 'platform_admin', firebase: { sign_in_provider: 'password' } });
  const res = response(), next = vi.fn(); await authenticateServerUser({ headers: { authorization: 'Bearer token' } } as any, res as any, next);
  expect(res.status).toHaveBeenCalledWith(401); expect(next).not.toHaveBeenCalled();
  await expect(requireAuthenticatedUser({ headers: { authorization: 'Bearer token' } } as any)).rejects.toThrow('PASSWORD_AUTH_DISABLED');
});
test('passwordless sessions are not blocked by obsolete password-change flags', async () => {
  const next = vi.fn(); await authenticateServerUser({ headers: { authorization: 'Bearer token' } } as any, response() as any, next); expect(next).toHaveBeenCalledOnce();
  await expect(requireAuthenticatedUser({ headers: { authorization: 'Bearer token' } } as any)).resolves.toMatchObject({ uid: 'admin' });
});
test('unverified identities cannot access authenticated routes', async () => {
  mocks.verify.mockResolvedValue({ uid: 'admin', role: 'platform_admin', email_verified: false });
  const res = response(), next = vi.fn(); await authenticateServerUser({ headers: { authorization: 'Bearer token' } } as any, res as any, next); expect(res.status).toHaveBeenCalledWith(401); expect(next).not.toHaveBeenCalled();
});

test.each([
  ['organization_admin', 'organization_creator'],
  ['individual_creator', 'organization_admin'],
])('middleware replaces stale %s claim with active %s membership', async (claim, role) => {
  mocks.verify.mockResolvedValue({ uid: 'member', email: 'member@example.com', email_verified: true, role: claim, firebase: { sign_in_provider: 'custom' } });
  mocks.membership.mockResolvedValue({ orgId: 'current-org', role });
  const req = { headers: { authorization: 'Bearer stale-token' } } as any;
  const next = vi.fn();
  await authenticateServerUser(req, response() as any, next);
  expect(next).toHaveBeenCalledOnce();
  expect(req.user).toMatchObject({ role, orgId: 'current-org' });
});
