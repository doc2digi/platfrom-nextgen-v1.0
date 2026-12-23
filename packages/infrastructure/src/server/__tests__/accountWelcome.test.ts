import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ records: new Map<string, any>(), users: new Map<string, any>(), claims: vi.fn(), send: vi.fn(), remove: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({
  adminFirestore: { collection: (name: string) => ({ doc: (id: string) => ({
    get: async () => ({ data: () => state.records.get(`${name}/${id}`) }),
    create: async (data: any) => state.records.set(`${name}/${id}`, data),
    set: async (data: any) => state.records.set(`${name}/${id}`, { ...state.records.get(`${name}/${id}`), ...data }),
  }) }) },
  adminAuth: {
    getUserByEmail: async (email: string) => { const user = state.users.get(email); if (!user) throw { code: 'auth/user-not-found' }; return user; },
    createUser: async (data: any) => { if (state.users.has(data.email)) throw {code:'auth/email-already-exists'}; const user = { ...data, uid: 'invitee' }; state.users.set(data.email, user); return user; },
    getUser: async () => [...state.users.values()][0],
    setCustomUserClaims: state.claims, deleteUser: state.remove,
  },
}));
vi.mock('../emailTemplates', () => ({ sendEmail: state.send, passwordlessWelcomeEmail: (input: any) => input }));
import { sendInvitationWelcome } from '../accountWelcome';
const input = { email: 'invitee@example.com', name: 'Invitee', role: 'organization_creator' as const, orgId: 'org', invitationScope: 'organization:org', signInUrl: 'https://example.com/auth/invitation?token=secure' };
beforeEach(() => { vi.clearAllMocks(); state.records.clear(); state.users.clear(); state.send.mockResolvedValue(undefined); state.records.set('organizations/org', { name: 'Workspace' }); });

test.each(['organization_admin', 'organization_creator', 'organization_support', 'organization_learner'] as const)('provisioning %s records pending intent without active organization authority', async role => {
  expect(await sendInvitationWelcome({ ...input, role })).toBe(true);
  const personalRole = role === 'organization_learner' ? 'individual_learner' : 'individual_creator';
  expect(state.claims).toHaveBeenCalledWith('invitee', { role: personalRole, persona: role === 'organization_learner' ? 'student' : 'educator' });
  const profile = state.records.get('users/invitee');
  expect(profile).toMatchObject({ accountRole: personalRole, accountScope: 'individual', onboardingCompleted: false, subscriptionTier: 'free', pendingMembership: { orgId: 'org', role, invitationScope: 'organization:org' } });
  expect(profile.orgId).toBeUndefined();
  expect(state.records.has('organizations/org/memberAccess/invitee')).toBe(false);
  expect(state.send).toHaveBeenCalledWith(expect.objectContaining({ pendingInvitation: true, role, organizationName: 'Workspace', signInUrl: input.signInUrl }));
});

test('existing accounts retain their current profile and claims', async () => {
  state.users.set(input.email, { uid: 'existing' });
  const profile = { accountRole: 'individual_learner', credits: 40, onboardingCompleted: true };
  state.records.set('users/existing', profile);
  expect(await sendInvitationWelcome(input)).toBe(false);
  expect(state.records.get('users/existing')).toEqual(profile);
  expect(state.claims).not.toHaveBeenCalled();
});

test('individual lesson invitees retain completed personal learner onboarding', async () => {
  await sendInvitationWelcome({ ...input, orgId: undefined, role: 'individual_learner', invitationScope: 'lesson:one' });
  expect(state.records.get('users/invitee')).toMatchObject({ accountRole: 'individual_learner', accountScope: 'individual', onboardingCompleted: true });
  expect(state.records.get('users/invitee').pendingMembership).toBeUndefined();
});

test('delivery failure preserves a pending profile without activating it', async () => {
  state.send.mockRejectedValue(new Error('Mail unavailable'));
  await expect(sendInvitationWelcome(input)).rejects.toThrow('Welcome email delivery failed');
  expect(state.records.get('users/invitee')).toMatchObject({ welcomeEmailStatus: 'failed', accountScope: 'individual', onboardingCompleted: false });
  expect(state.remove).not.toHaveBeenCalled();
});
