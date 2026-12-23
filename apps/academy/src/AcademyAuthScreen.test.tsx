import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ google: vi.fn(), token: vi.fn(), navigate: vi.fn(), fetch: vi.fn() }));
vi.mock('../../../packages/infrastructure/src/client/firebase', () => ({ auth: {} }));
vi.mock('firebase/auth', () => ({ signInWithCustomToken: mocks.token }));
vi.mock('../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ signInWithGoogle: mocks.google }) }));
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../vlearn/src/screens/public/components/HumanCheck', async () => {
  const { useEffect } = await import('react');
  return { HumanCheck: ({ onToken }: any) => { useEffect(() => onToken(''), [onToken]); return null; } };
});
import { AcademyAuthScreen } from './AcademyAuthScreen';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockImplementation(async (path: string) => Response.json(path.endsWith('/request') ? { challengeId: 'challenge' } : { customToken: 'academy-token' }));
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

test('Academy branding and illustration retain Google and Home actions', async () => {
  const home = vi.fn(); const user = userEvent.setup();
  const { container } = render(<AcademyAuthScreen onHome={home}/>);
  expect(container.querySelector('.auth-screen--academy')).not.toBeNull();
  expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(screen.getByRole('complementary', { name: 'Academy overview' }).querySelector('svg.academy-hero-image')).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Continue with Google' }));
  expect(mocks.google).toHaveBeenCalledOnce();
  await user.click(screen.getByRole('button', { name: 'Home' }));
  expect(home).toHaveBeenCalledOnce();
});

test('Academy email flow shows the inbox state and exchanges the verified code', async () => {
  const user = userEvent.setup(); render(<AcademyAuthScreen/>);
  await user.type(screen.getByLabelText('Email address'), 'learner@example.com');
  await user.click(screen.getByRole('button', { name: 'Email me a sign-in code' }));
  expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  expect(mocks.token).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Sign-in code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await waitFor(() => expect(mocks.token).toHaveBeenCalledWith(expect.anything(), 'academy-token'));
});

test('Academy registration keeps consent gating and account navigation', async () => {
  const user = userEvent.setup(); render(<AcademyAuthScreen register/>);
  expect(screen.getByRole('heading', { name: 'Join Academy' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox'));
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/auth/sign-in');
});
