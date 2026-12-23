import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), active: vi.fn(), profile: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminAuth: { verifyIdToken: mocks.verify }, adminFirestore: { collection: () => ({ doc: () => ({ get: mocks.profile }), where: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) }) } }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: vi.fn() }));
vi.mock('../accountStatus', () => ({ assertAccountActive: mocks.active, AccountAccessError: class extends Error {} }));
import { resolveActiveOrganizationMembership } from '../organizationAccess';
import { AccountAccessError } from '../accountStatus';
import { authenticateServerUser } from '../rbacMiddleware';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.verify.mockResolvedValue({ uid: 'admin', email: 'admin@example.com', email_verified: true, role: 'platform_admin' });
  mocks.profile.mockResolvedValue({ data: () => ({ accessStatus: 'active' }) });
  mocks.active.mockResolvedValue(undefined);
});
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
test('every authorized request still checks revocation and current account status', async () => {
  for (let i = 0; i < 2; i++) {
    const req: any = { headers: { authorization: 'Bearer token' } }; const next = vi.fn();
    await authenticateServerUser(req, response() as any, next);
    expect(next).toHaveBeenCalled();
    expect(req.auditActor).toMatchObject({ uid: 'admin' });
  }
  expect(mocks.verify).toHaveBeenCalledTimes(2);
  expect(mocks.verify).toHaveBeenCalledWith('token', true);
  expect(mocks.active).toHaveBeenCalledTimes(2);
});
test('revoked tokens and suspended accounts remain blocked', async () => {
  const next = vi.fn(); const revoked = response();
  mocks.verify.mockRejectedValueOnce(new Error('revoked'));
  await authenticateServerUser({ headers: { authorization: 'Bearer token' } } as any, revoked as any, next);
  expect(revoked.status).toHaveBeenCalledWith(401);
  const suspended = response();
  mocks.active.mockRejectedValueOnce(new AccountAccessError('ACCOUNT_SUSPENDED'));
  await authenticateServerUser({ headers: { authorization: 'Bearer token' } } as any, suspended as any, next);
  expect(suspended.status).toHaveBeenCalledWith(403);
  expect(next).not.toHaveBeenCalled();
});


test('request-local resolution preserves profile learner access and is rebuilt on every request', async () => {
  mocks.verify.mockResolvedValue({ uid: 'learner', email: 'learner@example.com', email_verified: true });
  mocks.profile.mockResolvedValue({ data: () => ({ persona: 'student', accountScope: 'individual' }) });
  vi.mocked(resolveActiveOrganizationMembership).mockResolvedValue(null);
  for (let i = 0; i < 2; i++) {
    const req: any = { headers: { authorization: 'Bearer token' } };
    const next = vi.fn();
    await authenticateServerUser(req, response() as any, next);
    expect(next).toHaveBeenCalled();
    expect(req.accountResolution).toEqual({ role: 'individual_learner', orgId: undefined });
  }
  expect(resolveActiveOrganizationMembership).toHaveBeenCalledTimes(2);
  expect(mocks.verify).toHaveBeenCalledTimes(2);
});

test('Academy uses the local profile even when Firebase carries a VLearn administrator claim', async () => {
  vi.stubEnv('COGVERSE_PRODUCT','academy');
  vi.stubEnv('PLATFORM_ADMIN_EMAILS','');
  try {
    mocks.profile.mockResolvedValue({ data: () => ({accountRole:'individual_learner',persona:'student'}) });
    vi.mocked(resolveActiveOrganizationMembership).mockResolvedValue(null);
    const req: any = {headers:{authorization:'Bearer token'}};
    const next = vi.fn();
    await authenticateServerUser(req,response() as any,next);
    expect(next).toHaveBeenCalledOnce();
    expect(req.accountResolution.role).toBe('individual_learner');
    expect(req.user.isPlatformAdmin).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
test('VLearn also resolves its own profile rather than granting a shared identity administrator claim', async () => {
  vi.stubEnv('COGVERSE_PRODUCT', 'vlearn'); vi.stubEnv('PLATFORM_ADMIN_EMAILS', '');
  try {
    mocks.profile.mockResolvedValue({ data: () => ({ accountRole: 'individual_learner', persona: 'student' }) });
    vi.mocked(resolveActiveOrganizationMembership).mockResolvedValue(null);
    const req: any = { headers: { authorization: 'Bearer token' } };
    await authenticateServerUser(req, response() as any, vi.fn());
    expect(req.accountResolution.role).toBe('individual_learner');
    expect(req.user.isPlatformAdmin).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

test('Academy ignores VLearn bootstrap administrators and never promotes preferences to roles', async () => {
  vi.stubEnv('COGVERSE_PRODUCT', 'academy');
  vi.stubEnv('PLATFORM_ADMIN_EMAILS', 'admin@example.com');
  vi.stubEnv('ACADEMY_PLATFORM_ADMIN_EMAILS', '');
  try {
    vi.mocked(resolveActiveOrganizationMembership).mockResolvedValue(null);
    for (const profile of [undefined, { persona: 'educator' }, { accountRole: 'unknown' }, { accountRole: 'organization_creator', orgId: 'missing' }]) {
      mocks.profile.mockResolvedValue({ data: () => profile });
      const req: any = { headers: { authorization: 'Bearer token' } };
      const next = vi.fn();
      await authenticateServerUser(req, response() as any, next);
      expect(next).toHaveBeenCalledOnce();
      expect(req.accountResolution.role).toBe('individual_learner');
    }
  } finally { vi.unstubAllEnvs(); }
});

test('Academy resolves all eight roles from its own profile and active membership', async () => {
  vi.stubEnv('COGVERSE_PRODUCT', 'academy');
  vi.stubEnv('ACADEMY_PLATFORM_ADMIN_EMAILS', '');
  try {
    for (const role of ['platform_admin', 'platform_support', 'organization_admin', 'organization_creator', 'organization_support', 'organization_learner', 'individual_creator', 'individual_learner'] as const) {
      const organization = role.startsWith('organization_');
      mocks.profile.mockResolvedValue({ data: () => ({ accountRole: role, persona: 'student', orgId: organization ? 'school' : undefined }) });
      vi.mocked(resolveActiveOrganizationMembership).mockResolvedValue(organization ? { role, orgId: 'school', memberId: 'member', name: 'School' } : null);
      const req: any = { headers: { authorization: 'Bearer token' } };
      await authenticateServerUser(req, response() as any, vi.fn());
      expect(req.accountResolution).toEqual({ role, orgId: organization ? 'school' : undefined });
    }
  } finally { vi.unstubAllEnvs(); }
});
