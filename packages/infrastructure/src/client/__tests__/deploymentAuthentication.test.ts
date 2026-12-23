import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ user: null as any, fetch: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return mocks.user; } } }));
import { getPublishedDeployment } from '../deploymentService';
beforeEach(() => { mocks.user = null; vi.clearAllMocks(); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => vi.unstubAllGlobals());
test('never sends a protected deployment request without a signed-in user', async () => {
  await expect(getPublishedDeployment('lesson', 'session')).rejects.toThrow('Sign in to open this lesson.');
  expect(mocks.fetch).not.toHaveBeenCalled();
});
test('sends the restored account token and enrollment session', async () => {
  mocks.user = { getIdToken: async () => 'identity-token' };
  mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 'lesson' }) });
  await expect(getPublishedDeployment('lesson', 'session')).resolves.toEqual({ id: 'lesson' });
  expect(mocks.fetch).toHaveBeenCalledWith('/api/deployments/lesson', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer identity-token', 'X-Learner-Session-Id': 'session' }) }));
});
