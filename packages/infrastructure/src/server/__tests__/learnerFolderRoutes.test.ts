import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ records: new Map<string, any>(), writes: [] as string[] }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {
  collection: (name: string) => ({ doc: (uid: string) => ({ path: `${name}/${uid}`, get: async () => ({ data: () => state.records.get(`${name}/${uid}`) }) }) }),
  runTransaction: async (work: any) => work({ get: (ref: any) => ref.get(), set: (ref: any, value: any) => { state.writes.push(ref.path); state.records.set(ref.path, value); } }),
} }));
import { registerLearnerFolderRoutes } from '../learnerFolderRoutes';
let read: any, write: any;
const response = () => ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() });
beforeEach(() => {
  state.records.clear(); state.writes = [];
  registerLearnerFolderRoutes({ get: (_path: string, ...handlers: any[]) => { read = handlers.at(-1); }, post: (_path: string, ...handlers: any[]) => { write = handlers.at(-1); } } as any);
});
test.each(['individual_learner', 'organization_learner', 'individual_creator', 'organization_creator', 'platform_admin', 'organization_admin', 'organization_support', 'platform_support'])('%s can organize only their own library and cannot target another uid', async role => {
  const req = { user: { uid: 'learner', role }, body: { action: 'create', name: '  Science  ', uid: 'victim' } };
  const res = response(); await write(req, res);
  expect(state.writes).toEqual(['learnerLibraryFolders/learner']);
  expect(res.json.mock.calls[0][0].folders[0].name).toBe('Science');
  const another = response(); await read({ user: { uid: 'victim', role } }, another);
  expect(another.json).toHaveBeenCalledWith({ folders: [], lessonFolders: {} });
});
test('guest cannot change library folder data', async () => {
  const res = response(); await write({ user: { uid: 'actor', role: 'guest' }, body: { action: 'create', name: 'Folder' } }, res);
  expect(res.status).toHaveBeenCalledWith(403); expect(state.writes).toEqual([]);
});
test('uses the authoritative account resolution for profile-based learners', async () => {
  const res = response(); await read({ user: { uid: 'learner', role: 'individual_creator' }, accountResolution: { role: 'individual_learner' } }, res);
  expect(res.json).toHaveBeenCalledWith({ folders: [], lessonFolders: {} });
});
test('moving lessons and deleting folders never touches lessons, assignments or progress', async () => {
  state.records.set('learnerLibraryFolders/learner', { folders: [{ id: 'science', name: 'Science' }], lessonFolders: {} });
  const user = { uid: 'learner', role: 'individual_learner' };
  await write({ user, body: { action: 'move', deploymentId: 'lesson', folderId: 'science' } }, response());
  expect(state.records.get('learnerLibraryFolders/learner').lessonFolders).toEqual({ lesson: 'science' });
  await write({ user, body: { action: 'delete', folderId: 'science' } }, response());
  expect(state.records.get('learnerLibraryFolders/learner')).toEqual({ folders: [], lessonFolders: {} });
  expect(state.writes.every(path => path === 'learnerLibraryFolders/learner')).toBe(true);
});
test('invalid mutations are rejected without writing data', async () => {
  for (const body of [{ action: 'create', name: '' }, { action: 'create', name: 'x'.repeat(61) }, { action: 'move', deploymentId: 'lesson', folderId: 'missing' }, { action: 'move', deploymentId: '../lesson', folderId: null }]) {
    const res = response(); await write({ user: { uid: 'learner', role: 'individual_learner' }, body }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  }
  expect(state.writes).toEqual([]);
});

test('renames persist and duplicate folder names are rejected', async () => {
  const user = { uid: 'learner', role: 'individual_learner' };
  state.records.set('learnerLibraryFolders/learner', { folders: [{ id: 'science', name: 'Science' }], lessonFolders: { lesson: 'science' } });
  await write({ user, body: { action: 'rename', folderId: 'science', name: 'Research' } }, response());
  const readBack = response(); await read({ user }, readBack);
  expect(readBack.json).toHaveBeenCalledWith({ folders: [{ id: 'science', name: 'Research' }], lessonFolders: { lesson: 'science' } });
  const duplicate = response(); await write({ user, body: { action: 'create', name: ' research ' } }, duplicate);
  expect(duplicate.status).toHaveBeenCalledWith(400);
});

test('folders accept three levels and promote contents when a parent is deleted', async () => {
  const user = {uid: 'learner', role: 'individual_learner'};
  const create = async (name: string, parentId?: string) => {
    const res = response();
    await write({user, body: {action: 'create', name, parentId}}, res);
    return res;
  };
  const root = (await create('Science')).json.mock.calls[0][0].folders[0];
  const child = (await create('Biology', root.id)).json.mock.calls[0][0].folders[1];
  const leaf = (await create('Cells', child.id)).json.mock.calls[0][0].folders[2];
  expect(leaf.parentId).toBe(child.id);
  expect((await create('Too deep', leaf.id)).status).toHaveBeenCalledWith(400);
  expect((await create('Missing parent', 'unknown')).status).toHaveBeenCalledWith(400);
  await write({user, body: {action: 'move', deploymentId: 'lesson', folderId: child.id}}, response());
  await write({user, body: {action: 'delete', folderId: child.id}}, response());
  expect(state.records.get('learnerLibraryFolders/learner')).toEqual({
    folders: [root, {...leaf, parentId: root.id}],
    lessonFolders: {lesson: root.id},
  });
});
