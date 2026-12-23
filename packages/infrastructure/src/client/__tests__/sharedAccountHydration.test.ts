import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ auth: { currentUser: null as any }, remember: vi.fn() }));
vi.mock('../firebase', () => ({ auth: state.auth, rememberSharedProfile: state.remember, DEFAULT_INITIAL_CREDITS: 20 }));
import { fetchCurrentAccountAccess } from '../rbacService';
const local = { uid: 'person', accountRole: 'individual_learner', persona: 'student', credits: 20, displayName: 'Legacy name' };
beforeEach(() => { state.auth.currentUser = { uid: 'person', getIdToken: async () => 'token' }; state.remember.mockReset(); });
afterEach(() => vi.unstubAllGlobals());
test('shared common fields replace cache fields without changing the product role or credits', async () => {
  const callback = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (path: string) => Response.json(path.startsWith('/api/rbac') ?
    { profile: local, accountAccess: { role: 'individual_learner' } } : { profile: { displayName: 'Shared name', photoURL: '', phoneNumber: '1234567', accountRole: 'platform_admin', credits: 9999 } })));
  expect(await fetchCurrentAccountAccess(callback)).toMatchObject({ role: 'individual_learner' });
  expect(callback).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Shared name', accountRole: 'individual_learner', credits: 20 }));
});
test('an account switch during a shared-profile request cannot populate another user cache', async () => {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path.startsWith('/api/rbac')) return Response.json({ profile: local, accountAccess: { role: 'individual_learner' } });
    state.auth.currentUser = { uid: 'other', getIdToken: async () => 'other-token' };
    return Response.json({ profile: { displayName: 'First user' } });
  }));
  const callback = vi.fn();
  await expect(fetchCurrentAccountAccess(callback)).rejects.toThrow('Account changed');
  expect(state.remember).not.toHaveBeenCalled();
  expect(callback).not.toHaveBeenCalled();
});
