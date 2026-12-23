import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ auth: { currentUser: null as any }, fetch: vi.fn() }));
vi.mock('../../../../packages/infrastructure/src/client/firebase', () => ({ auth: state.auth }));
import { listStudioCourses, loadStudioCourse } from './courseReads';
beforeEach(() => {
  state.auth.currentUser = { uid: 'teacher', getIdToken: async () => 'verified-token' };
  state.fetch.mockReset(); vi.stubGlobal('fetch', state.fetch);
});
afterEach(() => vi.unstubAllGlobals());

test('loads the course list through the authenticated API with a request deadline', async () => {
  state.fetch.mockResolvedValue(Response.json({ courses: [{ id: 'course', title: 'Lesson plan' }] }));
  expect(await listStudioCourses('teacher')).toEqual([{ id: 'course', title: 'Lesson plan' }]);
  expect(state.fetch).toHaveBeenCalledWith('/api/studio/courses', expect.objectContaining({
    headers: { Authorization: 'Bearer verified-token' }, signal: expect.any(AbortSignal),
  }));
});
test('opening a course uses the same API rather than a browser Firestore listener', async () => {
  state.fetch.mockResolvedValue(Response.json({ course: { id: 'course', revision: 4, nodes: [] } }));
  expect(await loadStudioCourse('teacher', 'course')).toMatchObject({ id: 'course', revision: 4 });
  expect(state.fetch.mock.calls[0][0]).toBe('/api/studio/courses/course');
});
test('does not read courses for another signed-in author', async () => {
  await expect(listStudioCourses('other-author')).rejects.toThrow('Sign in');
  expect(state.fetch).not.toHaveBeenCalled();
});
test('an account switch during a request cannot populate the previous author workspace', async () => {
  state.fetch.mockImplementation(async () => { state.auth.currentUser = { uid: 'other' }; return Response.json({ courses: [] }); });
  await expect(listStudioCourses('teacher')).rejects.toThrow('account changed');
});
test('timeouts show a retryable message instead of the Firestore server/cache error', async () => {
  state.fetch.mockRejectedValue(new DOMException('Timeout', 'TimeoutError'));
  await expect(listStudioCourses('teacher')).rejects.toThrow('too long');
});
test('server failures and malformed responses cannot masquerade as an empty course library', async () => {
  state.fetch.mockResolvedValueOnce(Response.json({ message: 'Please sign in again.' }, { status: 401 }));
  await expect(listStudioCourses('teacher')).rejects.toThrow('Please sign in again.');
  state.fetch.mockResolvedValueOnce(Response.json({}));
  await expect(listStudioCourses('teacher')).rejects.toThrow('course list');
});
