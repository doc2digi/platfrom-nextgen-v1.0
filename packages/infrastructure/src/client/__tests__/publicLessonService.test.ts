import { beforeEach, expect, test, vi } from 'vitest';
vi.mock('../firebase', () => ({ auth: { currentUser: null } }));
import { startPublicGuestLesson } from '../publicLessonService';
beforeEach(() => { vi.unstubAllGlobals(); });

test('concurrent starts share one request and a later reopen makes a fresh request', async () => {
  let resolve!: (value: Response) => void;
  const fetcher = vi.fn(() => new Promise<Response>(done => { resolve = done; }));
  vi.stubGlobal('fetch', fetcher);
  const first = startPublicGuestLesson('lesson', 'human-token');
  const second = startPublicGuestLesson('lesson', 'human-token');
  expect(second).toBe(first);
  await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  resolve(new Response(JSON.stringify({ sessionId: 'guest', expiresAt: 100, deployment: { id: 'lesson' } })));
  expect((await second).sessionId).toBe('guest');
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'guest', deployment: { id: 'lesson' } })));
  await startPublicGuestLesson('lesson');
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('a failed start releases the request and preserves status for expired-session recovery', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Security check required' }), { status: 403 })).mockResolvedValueOnce(new Response(JSON.stringify({ sessionId: 'new-guest' })));
  vi.stubGlobal('fetch', fetcher);
  await expect(startPublicGuestLesson('expired')).rejects.toMatchObject({ status: 403 });
  await expect(startPublicGuestLesson('expired', 'fresh-token')).resolves.toMatchObject({ sessionId: 'new-guest' });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
