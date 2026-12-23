import { beforeEach, afterEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: { uid: 'admin', getIdToken: vi.fn().mockResolvedValue('token') } as any, fetch: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return state.user; } } }));
import { fetchPlatformLessons, invalidatePlatformLessons, updatePlatformDeployment } from '../platformAdminService';
const page = (id: string) => ({ ok: true, status: 200, json: async () => ({ lessons: [{ deploymentId: id }], nextCursor: null }) });
beforeEach(() => { invalidatePlatformLessons(); state.user = { uid: 'admin', getIdToken: vi.fn().mockResolvedValue('token') }; state.fetch.mockReset(); vi.stubGlobal('fetch', state.fetch); });
afterEach(() => vi.unstubAllGlobals());
test('concurrent requests share a flight and cached results refresh after mutation', async () => {
  state.fetch.mockResolvedValue(page('before'));
  const [first, second] = await Promise.all([fetchPlatformLessons(), fetchPlatformLessons()]);
  expect(first).toEqual(second);
  await fetchPlatformLessons();
  expect(state.fetch).toHaveBeenCalledTimes(1);
  await updatePlatformDeployment('before', { title: 'Changed', reason: 'Correction' });
  state.fetch.mockResolvedValue(page('after'));
  expect((await fetchPlatformLessons()).lessons[0].deploymentId).toBe('after');
  expect(state.fetch).toHaveBeenCalledTimes(3);
});
test('cursors, account changes, errors and explicit refresh do not reuse an incorrect page', async () => {
  state.fetch.mockResolvedValue(page('first'));
  await fetchPlatformLessons();
  await fetchPlatformLessons('cursor');
  state.user = { uid: 'other', getIdToken: async () => 'other-token' };
  await fetchPlatformLessons();
  await fetchPlatformLessons(undefined, true);
  expect(state.fetch).toHaveBeenCalledTimes(4);
  invalidatePlatformLessons();
  state.fetch.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }) });
  await expect(fetchPlatformLessons()).rejects.toThrow('unavailable');
  await expect(fetchPlatformLessons()).resolves.toBeDefined();
  expect(state.fetch).toHaveBeenCalledTimes(6);
});
test('cache expires and publication signals invalidate it', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  try {
    state.fetch.mockResolvedValue(page('lesson'));
    await fetchPlatformLessons();
    now.mockReturnValue(16_001);
    await fetchPlatformLessons();
    window.dispatchEvent(new Event('vlearn:published-lessons-changed'));
    await fetchPlatformLessons();
    expect(state.fetch).toHaveBeenCalledTimes(3);
  } finally { now.mockRestore(); }
});
