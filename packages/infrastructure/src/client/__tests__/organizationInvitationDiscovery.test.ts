import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { currentUser: { uid: 'owner', getIdToken: async () => 'identity-token' } }, db: {} }));
import { OrganizationService } from '../organizationService';
beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ invitation: { orgId: 'matched' } }) }); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => vi.unstubAllGlobals());

test('discovery carries the newly opened token with authenticated identity, replacing an old saved token', async () => {
  sessionStorage.setItem('vlearn.organizationInviteToken', 'previous-link');
  window.history.replaceState(null, '', '/auth/sign-in?organizationInvite=opened-link');
  await OrganizationService.getPendingInvitation();
  expect(mocks.fetch).toHaveBeenCalledWith('/api/org/invitations/pending', { headers: { Authorization: 'Bearer identity-token', 'X-Organization-Invite-Token': 'opened-link' } });
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBe('opened-link');
  window.history.replaceState(null, '', '/auth/invitation');
  await OrganizationService.getPendingInvitation();
  expect(mocks.fetch.mock.lastCall?.[1].headers['X-Organization-Invite-Token']).toBe('opened-link');
});

test('ordinary sign-in without an opened link keeps email discovery and carries no invitation secret', async () => {
  window.history.replaceState(null, '', '/auth/sign-in');
  await OrganizationService.getPendingInvitation();
  expect(mocks.fetch).toHaveBeenCalledWith('/api/org/invitations/pending', { headers: { Authorization: 'Bearer identity-token' } });
});

test('failed discovery is an error rather than a missing invitation', async () => {
  mocks.fetch.mockResolvedValue({ ok: false, status: 503 });
  await expect(OrganizationService.getPendingInvitation('opened-link')).rejects.toThrow('Unable to check your invitation');
});

test('acceptance exposes the effective role and an already-accepted result for workspace recovery', async () => {
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ success: true, orgId: 'org', role: 'organization_learner', alreadyAccepted: true }) });
  await expect(OrganizationService.acceptInvitation('org', 'original-link')).resolves.toEqual({ orgId: 'org', role: 'organization_learner', alreadyAccepted: true });
});


test('creation retries retain the same key through server failure and profile refresh, then clear it after completion', async () => {
  const input = { name: 'Workspace', type: 'corporate' as const };
  mocks.fetch.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ message: 'Retry safely' }) });
  expect((await OrganizationService.onboardOrganization(input)).success).toBe(false);
  const key = mocks.fetch.mock.lastCall?.[1].headers['Idempotency-Key'];
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ success: true, organization: { id: 'same-org' } }) });
  await OrganizationService.onboardOrganization(input);
  await OrganizationService.onboardOrganization(input);
  expect(mocks.fetch.mock.lastCall?.[1].headers['Idempotency-Key']).toBe(key);
  OrganizationService.finishOnboardingAttempt();
  await OrganizationService.onboardOrganization(input);
  expect(mocks.fetch.mock.lastCall?.[1].headers['Idempotency-Key']).not.toBe(key);
});
