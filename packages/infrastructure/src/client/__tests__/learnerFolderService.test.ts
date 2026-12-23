import { afterEach, expect, test, vi } from 'vitest';
vi.mock('../firebase', () => ({ auth: { currentUser: { uid: 'learner', getIdToken: async () => 'token' } } }));
import { learnerFolders } from '../learnerFolderService';
afterEach(() => vi.unstubAllGlobals());

test('HTML fallback shows a useful folder-service message instead of a JSON parsing error', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<!doctype html><html></html>', { headers: { 'Content-Type': 'text/html' } })));
  await expect(learnerFolders()).rejects.toThrow('The folder service is unavailable. Refresh the page and try again.');
});
test('malformed JSON and invalid success payloads show a recoverable message', async () => {
  for (const body of ['<!doctype html>', '{}']) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'application/json' } })));
    await expect(learnerFolders()).rejects.toThrow('The folder service is unavailable.');
  }
});
test('valid folder data is returned and server validation messages are preserved', async () => {
  const state = { folders: [{ id: 'science', name: 'Science' }], lessonFolders: {} };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } })));
  await expect(learnerFolders()).resolves.toEqual(state);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'A folder with this name already exists.' }), { status: 400, headers: { 'Content-Type': 'application/json' } })));
  await expect(learnerFolders({ action: 'create', name: 'Science' })).rejects.toThrow('A folder with this name already exists.');
});
