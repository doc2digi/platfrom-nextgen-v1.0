import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ auth: { currentUser: null as any }, token: vi.fn() }));
vi.mock('../firebase', () => ({ auth: state.auth }));
vi.mock('../loadTiming', () => ({ traceLoadStage: (_name: string, work: () => unknown) => work() }));
import { fetchAssessmentSummaryPage, fetchAssessmentAttemptDetail } from '../assessmentAdminService';
const result = { attempts: [], nextCursor: null };
beforeEach(() => {
  vi.clearAllMocks(); state.token.mockResolvedValue('token');
  state.auth.currentUser = { uid: 'creator', getIdToken: state.token };
});
afterEach(() => vi.unstubAllGlobals());

test('concurrent summary requests share only in-flight work; completed pages authorize again', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => result }); vi.stubGlobal('fetch', fetch);
  expect(await Promise.all([fetchAssessmentSummaryPage(), fetchAssessmentSummaryPage()])).toEqual([result, result]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await fetchAssessmentSummaryPage(); expect(fetch).toHaveBeenCalledTimes(2);
});
test('authority-scope changes never join the previous workspace request', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => result }); vi.stubGlobal('fetch', fetch);
  await Promise.all([fetchAssessmentSummaryPage(undefined, 'organization_admin:one'), fetchAssessmentSummaryPage(undefined, 'organization_admin:two')]);
  expect(fetch).toHaveBeenCalledTimes(2);
});
test('401 refreshes once and retries the request', async () => {
  const fetch = vi.fn().mockResolvedValueOnce({ status: 401 }).mockResolvedValueOnce({ ok: true, json: async () => result }); vi.stubGlobal('fetch', fetch);
  await fetchAssessmentSummaryPage();
  expect(state.token).toHaveBeenCalledWith(true); expect(fetch).toHaveBeenCalledTimes(2);
});
test('signed-out accounts do not send a request', async () => {
  state.auth.currentUser = null; const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  await expect(fetchAssessmentSummaryPage()).rejects.toThrow('Sign in'); expect(fetch).not.toHaveBeenCalled();
});
test('a response from a previous account is discarded', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => {
    state.auth.currentUser = { uid: 'other' };
    return { ok: true, json: async () => result };
  }));
  await expect(fetchAssessmentSummaryPage()).rejects.toThrow('Account changed');
});
test('detail failures remain retryable and use a dedicated encoded URL', async () => {
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'FORBIDDEN' }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ attempt: { attemptId: 'one' } }) }); vi.stubGlobal('fetch', fetch);
  await expect(fetchAssessmentAttemptDetail('one')).rejects.toThrow('FORBIDDEN');
  expect(await fetchAssessmentAttemptDetail('one')).toEqual({ attemptId: 'one' });
  expect(fetch).toHaveBeenLastCalledWith('/api/admin/assessment-attempts/one', expect.anything());
});
