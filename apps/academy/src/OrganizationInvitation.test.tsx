import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: null as any, refresh: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: state.user, refreshAccountProfile: state.refresh, signOut: vi.fn() }) }));
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: state.navigate }) }));
import { OrganizationInvitation } from './OrganizationInvitation';
beforeEach(() => {
  history.replaceState({}, '', '/auth/invitation#invite=invitation.token');
  state.user = null; state.refresh.mockReset().mockResolvedValue(undefined); state.navigate.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); history.replaceState({}, '', '/'); });
test('the invite link asks the recipient to sign in before granting access', () => {
  const signIn = vi.fn();
  render(<OrganizationInvitation signIn={signIn} busy={false} error=""/>);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(signIn).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Accept invitation & join' })).not.toBeInTheDocument();
});
test('inspecting an invitation does not accept it until the recipient confirms', async () => {
  state.user = { uid: 'member', email: 'member@example.com', getIdToken: async () => 'token' };
  const fetch = vi.fn(async (_path: string) => Response.json({ organizationName: 'Academy School', accepted: false }));
  vi.stubGlobal('fetch', fetch);
  render(<OrganizationInvitation signIn={vi.fn()} busy={false} error=""/>);
  const join = await screen.findByRole('button', { name: 'Accept invitation & join' });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe('/api/academy-invitations/inspect');
  fireEvent.click(join);
  await waitFor(() => expect(state.navigate).toHaveBeenCalledWith('/app/org/admin', { replace: true }));
  expect(state.refresh).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[1][0]).toBe('/api/academy-invitations/accept');
});
test('a rejected invitation shows the server message without changing the role or navigating', async () => {
  state.user = { uid: 'member', email: 'wrong@example.com', getIdToken: async () => 'token' };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'Sign in with the invited email.' }, { status: 403 })));
  render(<OrganizationInvitation signIn={vi.fn()} busy={false} error=""/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Sign in with the invited email.');
  expect(state.navigate).not.toHaveBeenCalled();
  expect(state.refresh).not.toHaveBeenCalled();
});
