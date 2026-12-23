import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), signIn: vi.fn(), google: vi.fn(), refresh: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: {} }));
vi.mock('firebase/auth', () => ({ signInWithCustomToken: mocks.signIn }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ signInWithGoogle: mocks.google, refreshAccountProfile: mocks.refresh }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../components/HumanCheck', async () => { const { useEffect } = await import('react'); return { HumanCheck: ({ onToken }: any) => { useEffect(() => onToken(''), [onToken]); return null; } }; });
import { PasswordlessAuthScreen } from '../PasswordlessAuthScreen';
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); window.history.replaceState(null, '', '/auth/sign-in');
  mocks.fetch.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/request') ? { challengeId: 'challenge' } : { customToken: 'token' } }));
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());
test('email sign-in authenticates only after the one-time code is verified', async () => {
  const user = userEvent.setup(); render(<PasswordlessAuthScreen />);
  expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Email address'), 'learner@example.com');
  await user.click(screen.getByRole('button', { name: 'Email me a sign-in code' }));
  await screen.findByLabelText('Sign-in code'); expect(mocks.signIn).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Sign-in code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith(expect.anything(), 'token'));
  expect(mocks.signIn).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toMatchObject({ email: 'learner@example.com', intent: 'sign-in' });
});
test('registration requires agreement and sends a name rather than a password', async () => {
  const user = userEvent.setup(); render(<PasswordlessAuthScreen register />);
  expect(screen.getByRole('button', { name: 'Email me a sign-in code' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox')); await user.type(screen.getByLabelText('Your name'), 'New Creator');
  await user.type(screen.getByLabelText('Email address'), 'creator@example.com');
  await user.click(screen.getByRole('button', { name: 'Email me a sign-in code' }));
  expect(await screen.findByLabelText('Sign-in code')).toBeVisible();
  const payload = JSON.parse(mocks.fetch.mock.calls[0][1].body); expect(payload).toMatchObject({ displayName: 'New Creator', intent: 'register' }); expect(payload).not.toHaveProperty('password');
});
test('an invalid code keeps the form retryable and allows requesting a new code', async () => {
  const user = userEvent.setup(); render(<PasswordlessAuthScreen />);
  await user.type(screen.getByLabelText('Email address'), 'learner@example.com'); await user.click(screen.getByRole('button', { name: 'Email me a sign-in code' }));
  await user.type(await screen.findByLabelText('Sign-in code'), '123456');
  mocks.fetch.mockResolvedValue({ ok: false, json: async () => ({ message: 'Code expired. Request a new code.' }) });
  await user.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Code expired'); expect(mocks.signIn).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Send a new code or change email' })); expect(screen.getByLabelText('Email address')).toHaveValue('learner@example.com');
});
