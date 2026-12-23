import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: null as any, fetch: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return state.user; } } }));
import { fetchPlatformUserDirectory, fetchPlatformInvitations } from '../platformAdminService';
beforeEach(() => { state.user = { uid: 'admin', getIdToken: vi.fn().mockResolvedValue('token') }; state.fetch.mockReset(); vi.stubGlobal('fetch', state.fetch); });
afterEach(() => vi.unstubAllGlobals());
test('directory flights deduplicate while invitations remain independent and completed lists refresh', async () => {
  state.fetch.mockImplementation(async path => ({ ok: true, json: async () => path.endsWith('/invitations') ? { invitations: [] } : { users: [], organizations: [] } }));
  await Promise.all([fetchPlatformUserDirectory(), fetchPlatformUserDirectory(), fetchPlatformInvitations()]);
  expect(state.fetch.mock.calls.map(call => call[0]).sort()).toEqual(['/api/platform/invitations', '/api/platform/user-directory']);
  await fetchPlatformUserDirectory(); expect(state.fetch).toHaveBeenCalledTimes(3);
});
test('previous-account responses are discarded and signed-out requests never reach the API', async () => {
  state.fetch.mockImplementationOnce(async () => { state.user = { uid: 'other' }; return { ok: true, json: async () => ({}) }; });
  await expect(fetchPlatformUserDirectory()).rejects.toThrow('Account changed');
  state.user = null; await expect(fetchPlatformInvitations()).rejects.toThrow('Sign in');
  expect(state.fetch).toHaveBeenCalledTimes(1);
});
test('token failures refresh once and failed invitations can be retried', async () => {
  state.fetch.mockResolvedValueOnce({ status: 401 }).mockResolvedValueOnce({ ok: true, json: async () => ({ users: [], organizations: [] }) });
  await fetchPlatformUserDirectory(); expect(state.user.getIdToken).toHaveBeenCalledWith(true);
  state.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ invitations: [] }) });
  await expect(fetchPlatformInvitations()).rejects.toThrow('Unavailable'); expect(await fetchPlatformInvitations()).toEqual([]);
});
