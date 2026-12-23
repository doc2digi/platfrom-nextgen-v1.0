import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mock = vi.hoisted(() => ({ user: null as any, fetch: vi.fn(), preload: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return mock.user; } } }));
vi.mock('../lessonPlayerPreload', () => ({ preloadLessonPlayer: mock.preload }));
import { getLearnerLibrary, startLibraryLesson } from '../learnerLibraryService';
import { takeOpenedLesson } from '../lessonOpening';
const result = { sessionId: 'session', deploymentId: 'lesson', deployment: { id: 'lesson', learnerEvidence: { currentTime: 30 } } };
beforeEach(() => { vi.clearAllMocks(); mock.user = { uid: 'learner', getIdToken: vi.fn().mockResolvedValue('token') }; vi.stubGlobal('fetch', mock.fetch); mock.fetch.mockResolvedValue({ ok: true, json: async () => result }); });
afterEach(() => { vi.unstubAllGlobals(); takeOpenedLesson('', '', ''); });
test('hands authorized runtime and progress to the player without a second deployment request', async () => {
  await expect(startLibraryLesson('lesson')).resolves.toEqual({ sessionId: 'session', deploymentId: 'lesson' });
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toEqual(result.deployment);
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toBeUndefined();
  expect(mock.fetch).toHaveBeenCalledTimes(1);
  expect(mock.preload).toHaveBeenCalledTimes(1);
});
test('deduplicates only concurrent starts and authorizes a later revisit again', async () => {
  let resolve!: (response: any) => void;
  mock.fetch.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const first = startLibraryLesson('lesson'); const second = startLibraryLesson('lesson');
  expect(first).toBe(second);
  await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(1));
  resolve({ ok: true, json: async () => result }); await Promise.all([first, second]);
  await startLibraryLesson('lesson'); expect(mock.fetch).toHaveBeenCalledTimes(2);
});
test('old API responses retain normal player lookup compatibility', async () => {
  mock.fetch.mockResolvedValue({ ok: true, json: async () => ({ sessionId: 'session', deploymentId: 'lesson' }) });
  await startLibraryLesson('lesson'); expect(takeOpenedLesson('learner', 'session', 'lesson')).toBeUndefined();
});
test('rejects an account change during opening and does not hand over previous-account data', async () => {
  mock.fetch.mockImplementation(async () => { mock.user = { uid: 'other' }; return { ok: true, json: async () => result }; });
  await expect(startLibraryLesson('lesson')).rejects.toThrow('account changed');
  expect(takeOpenedLesson('other', 'session', 'lesson')).toBeUndefined();
});
test('failed authorization and mismatched lessons never hand over runtime', async () => {
  mock.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Access denied' }) });
  await expect(startLibraryLesson('lesson')).rejects.toThrow('Access denied');
  mock.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ ...result, deployment: { id: 'other' } }) });
  await expect(startLibraryLesson('lesson')).rejects.toThrow('Unable to confirm');
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toBeUndefined();
});

test('library shares pending loads only within the same account and view, and refreshes completed loads', async () => {
  mock.fetch.mockResolvedValue({ ok: true, json: async () => ({ enrolled: [], discoverable: [] }) });
  const first = getLearnerLibrary(); const duplicate = getLearnerLibrary();
  expect(first).toBe(duplicate);
  const personal = getLearnerLibrary({ personalOnly: true });
  await Promise.all([first, duplicate, personal]);
  expect(mock.fetch).toHaveBeenCalledTimes(2);
  expect(mock.fetch).toHaveBeenCalledWith('/api/learner/library?view=personal', expect.anything());
  await getLearnerLibrary(); expect(mock.fetch).toHaveBeenCalledTimes(3);
});

test('library discards previous-account results and allows retry after failure', async () => {
  mock.fetch.mockImplementationOnce(async () => { mock.user = { uid: 'other' }; return { ok: true, json: async () => ({ enrolled: [], discoverable: [] }) }; });
  await expect(getLearnerLibrary()).rejects.toThrow('account changed');
  mock.user = { uid: 'learner', getIdToken: async () => 'token' };
  mock.fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Try again' }) });
  await expect(getLearnerLibrary()).rejects.toThrow('Try again');
  mock.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ enrolled: [], discoverable: [] }) });
  await expect(getLearnerLibrary()).resolves.toEqual({ enrolled: [], discoverable: [] });
});
