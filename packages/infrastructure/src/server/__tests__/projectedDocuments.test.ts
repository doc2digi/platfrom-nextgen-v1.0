import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {
  collection: (name: string) => ({ doc: (id: string) => ({ path: `${name}/${id}` }) }),
  getAll: state.getAll,
} }));
import { projectedDocuments } from '../projectedDocuments';
beforeEach(() => state.getAll.mockReset().mockImplementation(async (...args: any[]) => args.filter(arg => arg.path).map(arg => ({ id: arg.path.split('/')[1], exists: false }))));
test('empty reads do no work and duplicate IDs share a projected read', async () => {
  expect(await projectedDocuments('lessons', [], ['title'])).toEqual([]);
  expect(state.getAll).not.toHaveBeenCalled();
  const docs = await projectedDocuments('lessons', ['one', 'one', '', 'missing'], ['title']);
  expect(state.getAll).toHaveBeenCalledWith({ path: 'lessons/one' }, { path: 'lessons/missing' }, { fieldMask: ['title'] });
  expect(docs).toEqual([{ id: 'one', exists: false }, { id: 'missing', exists: false }]);
});
test('large reads use sequential batches of at most 100 and preserve full documents when requested', async () => {
  await projectedDocuments('lessons', Array.from({ length: 205 }, (_, i) => String(i)));
  expect(state.getAll.mock.calls.map(call => call.length)).toEqual([100, 100, 5]);
});
