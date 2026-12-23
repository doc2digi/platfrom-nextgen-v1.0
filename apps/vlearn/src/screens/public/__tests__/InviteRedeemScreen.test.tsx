import { takeOpenedLesson } from '../../../../../../packages/infrastructure/src/client/lessonOpening';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ user: null as any, fetch: vi.fn(), navigate: vi.fn(), refresh: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: { get currentUser() { return mocks.user; } } }));
vi.mock('firebase/auth', () => ({ signInWithCustomToken: mocks.signIn, signOut: mocks.signOut }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: mocks.user, isLoading: false, refreshAccountProfile: mocks.refresh }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
import { InviteRedeemScreen } from '../InviteRedeemScreen';
const ok = (value: any) => ({ ok: true, json: async () => value });
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); mocks.user = null;
  window.history.replaceState(null, '', '/invite/invitation?challenge=iac_valid&verification=secret');
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/metadata') ? ok({ title: 'Invited lesson', author: 'Teacher', email: 'l***@example.com', duration: 120 }) : url.endsWith('/redeem') ? ok({ customToken: 'token', sessionId: 'session', deploymentId: 'lesson' }) : ok({ challengeId: 'iac_fresh', email: 'l***@example.com' }));
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());
test('requests a fresh code and opens the lesson without asking for the email again', async () => {
  const user = userEvent.setup(); render(<InviteRedeemScreen token="invitation" />);
  await user.click(await screen.findByRole('button', { name: 'Send verification code' }));
  await user.type(await screen.findByLabelText('Six-digit verification code'), '123456');
  expect(window.location.search).toBe('');
  await user.click(screen.getByRole('button', { name: 'Verify email and start learning' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/embed/lesson', { replace: true }));
  expect(mocks.signIn).toHaveBeenCalledWith(expect.anything(), 'token');
  expect(sessionStorage.getItem('vlearn_active_learner_session_lesson')).toBe('session');
  expect(JSON.parse(mocks.fetch.mock.calls.find(call => call[0].endsWith('/redeem'))![1].body)).toEqual({ challengeId: 'iac_fresh', code: '123456' });
});
test('uses existing identity and offers switching for a different email', async () => {
  mocks.user = { email: 'other@example.com', getIdToken: async () => 'existing' };
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/metadata') ? ok({ title: 'Lesson', author: 'Teacher', email: 'l***@example.com', duration: 0 }) : ({ ok: false, json: async () => ({ message: 'Sign in with the invited email.' }) }));
  const user = userEvent.setup(); render(<InviteRedeemScreen token="invitation" />);
  await user.click(await screen.findByRole('button', { name: 'Start or continue lesson' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Sign in with the invited email.');
  expect(mocks.signIn).not.toHaveBeenCalled(); expect(mocks.navigate).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Use another account' })); expect(mocks.signOut).toHaveBeenCalled();
});
test('offers a replacement code after expiry', async () => {
  const original = mocks.fetch.getMockImplementation()!;
  mocks.fetch.mockImplementation(async (...args: any[]) => args[0].endsWith('/redeem') ? ({ ok: false, json: async () => ({ message: 'This code has expired.' }) }) : original(...args));
  const user = userEvent.setup(); render(<InviteRedeemScreen token="invitation" />);
  await user.click(await screen.findByRole('button', { name: 'Send verification code' }));
  await user.type(await screen.findByLabelText('Six-digit verification code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify email and start learning' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('expired');
  await user.click(screen.getByRole('button', { name: 'Send a new code' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Check your inbox'); expect(mocks.navigate).not.toHaveBeenCalled();
});

test('opens the invited lesson automatically for an already verified matching account', async () => {
  mocks.user = { uid: 'learner', email: 'learner@example.com', getIdToken: async () => 'existing' };
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/metadata') ? ok({ title: 'Lesson', author: 'Teacher', email: 'l***@example.com', signedInMatches: true, duration: 0 }) : ok({ sessionId: 'session', deploymentId: 'lesson', deployment: { id: 'lesson', manifest: { project: { title: 'Lesson' } } } }));
  render(<InviteRedeemScreen token="invitation" />);
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/embed/lesson', { replace: true }));
  expect(takeOpenedLesson('learner', 'session', 'lesson')).toMatchObject({ id: 'lesson' });
  expect(mocks.signIn).not.toHaveBeenCalled();
  expect(mocks.fetch.mock.calls.filter(call => call[0].endsWith('/redeem'))).toHaveLength(1);
});

test('accepted invitation shows an explicit open action instead of accepting again', async () => {
  mocks.user = { uid: 'learner', email: 'learner@example.com', getIdToken: async () => 'existing' };
  mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/metadata') ? ok({ title: 'Lesson', author: 'Teacher', email: 'l***@example.com', signedInMatches: true, status: 'redeemed', duration: 0 }) : ok({ sessionId: 'session', deploymentId: 'lesson' }));
  render(<InviteRedeemScreen token="invitation" />);
  expect(await screen.findByRole('heading', { name: 'Invitation already accepted' })).toBeVisible();
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(mocks.fetch.mock.calls.some(call => call[0].endsWith('/redeem'))).toBe(false);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Open lesson' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/embed/lesson', { replace: true }));
});
