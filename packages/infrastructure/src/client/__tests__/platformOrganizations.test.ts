import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: null as any, fetch: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return state.user; } } }));
import { fetchPlatformOrganizations } from '../platformAdminService';
const payload = { organizations: [{ id: 'org' }] };
beforeEach(() => { state.user = { uid: 'admin', getIdToken: vi.fn().mockResolvedValue('token') }; state.fetch.mockReset(); vi.stubGlobal('fetch', state.fetch); });
afterEach(() => vi.unstubAllGlobals());
test('concurrent requests share only in-flight work and subsequent loads fetch fresh controls', async () => {
  state.fetch.mockResolvedValue({ ok: true, json: async () => payload });
  await Promise.all([fetchPlatformOrganizations(), fetchPlatformOrganizations()]);
  expect(state.fetch).toHaveBeenCalledTimes(1);
  expect(state.fetch.mock.calls[0][0]).toBe('/api/platform/organizations');
  await fetchPlatformOrganizations(); expect(state.fetch).toHaveBeenCalledTimes(2);
});
test('account changes discard previous responses and unauthenticated requests do no work', async () => {
  state.fetch.mockImplementationOnce(async () => { state.user = { uid: 'other' }; return { ok: true, json: async () => payload }; });
  await expect(fetchPlatformOrganizations()).rejects.toThrow('Account changed');
  state.user = null; await expect(fetchPlatformOrganizations()).rejects.toThrow('Sign in');
  expect(state.fetch).toHaveBeenCalledTimes(1);
});
test('401 refreshes the token once and retries', async () => {
  state.fetch.mockResolvedValueOnce({ status: 401 }).mockResolvedValueOnce({ ok: true, json: async () => payload });
  expect(await fetchPlatformOrganizations()).toEqual(payload.organizations);
  expect(state.user.getIdToken).toHaveBeenCalledWith(true);
});
