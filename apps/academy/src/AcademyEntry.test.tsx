import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { buildAccountAccess } from '../../../packages/domain/src/auth/accountAccess';

const state = vi.hoisted(() => ({ auth: {} as any, route: '/auth/sign-in', navigate: vi.fn() }));
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: vi.fn() }) }));
vi.mock('../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => state.auth, AuthProvider: () => null }));
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ route: state.route, navigate: state.navigate }), RouterProvider: () => null }));
vi.mock('./AcademyNavigation', () => ({ AcademyNavigation: ({ workspace }: { workspace: boolean }) => <header data-testid="navigation" data-workspace={String(workspace)}/> }));
import { Academy } from '../main';

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  state.navigate.mockReset();
  state.route = '/setup';
  state.auth = { user: { uid: 'new-member' }, needsOnboarding: true, isLoading: false,
    hydrationError: null, error: null, displayName: 'Alex',
    accountAccess: buildAccountAccess({ role: 'individual_learner', persona: 'student' }),
    completeOnboarding: vi.fn().mockResolvedValue(undefined), signOut: vi.fn() };
});

test('first sign-in moves profile choice to the canonical setup URL', () => {
  state.route = '/auth/sign-in';
  sessionStorage.setItem('academy.authReturn', '/app/python-lab?lesson=first');
  const { container } = render(<Academy/>);
  expect(screen.getByRole('heading', { name: /Make Academy your own/ })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continue as learner' })).toBeEnabled();
  expect(container.querySelector('.academy .academy-workspace-content .academy-profile-setup')).not.toBeNull();
  expect(container.querySelector('.academy--signed-in')).toBeNull();
  expect(state.navigate).toHaveBeenCalledWith('/setup', { replace: true });
  expect(sessionStorage.getItem('academy.authReturn')).toBe('/app/python-lab?lesson=first');
});

test('teacher choice saves before navigating to the canonical dashboard', async () => {
  sessionStorage.setItem('academy.authReturn', '/app/studio?course=first');
  const view = render(<Academy/>);
  fireEvent.click(screen.getByRole('button', { name: 'Continue as teacher' }));
  await waitFor(() => expect(state.auth.completeOnboarding).toHaveBeenCalledWith('educator'));
  expect(state.navigate).not.toHaveBeenCalled();
  state.auth.needsOnboarding = false;
  view.rerender(<Academy/>);
  expect(state.navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  expect(sessionStorage.getItem('academy.authReturn')).toBeNull();
});

test('completed accounts without a return path open the implemented dashboard', () => {
  state.auth.needsOnboarding = false;
  render(<Academy/>);
  expect(state.navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
});

test('account loading always renders a spinner with its status message', () => {
  state.auth.needsOnboarding = false; state.auth.isLoading = true;
  render(<Academy/>);
  expect(screen.getByRole('status').querySelector('.academy-loading-icon')).not.toBeNull();
});

test.each(['/dashboard', '/app/home'])('signed-in dashboard at %s groups content and footer beside workspace navigation', route => {
  state.route = route; state.auth.needsOnboarding = false;
  const { container } = render(<Academy/>);
  expect(screen.getByRole('heading', { name: 'Welcome, Alex' })).toBeVisible();
  expect(screen.getByTestId('navigation')).toHaveAttribute('data-workspace', 'true');
  const shell = container.querySelector('.academy--signed-in')!;
  expect(shell.children).toHaveLength(2);
  expect(shell.querySelector('.academy-workspace-content .academy-portal-footer')).not.toBeNull();
  if (route === '/dashboard') expect(state.navigate).not.toHaveBeenCalled();
  else expect(state.navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
});

test.each([false, true])('the Academy root is AI marketing when signed in is %s', signedIn => {
  state.route = '/'; state.auth.needsOnboarding = false;
  if (!signedIn) state.auth.user = null;
  render(<Academy/>);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Understand AI.');
  expect(screen.getByRole('link', { name: 'Explore courses' })).toHaveAttribute('href', '/app/courses');
  expect(state.navigate).not.toHaveBeenCalled();
});

test('the course library shows the clean-slate empty state and links to authoring', () => {
  state.route = '/app/courses'; state.auth.user = null; state.auth.needsOnboarding = false;
  render(<Academy/>);
  expect(screen.getByRole('heading', { name: 'Your course library is empty' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Open Course Authoring Studio' })).toHaveAttribute('href', '/app/studio');
});

test('old catalogue links redirect to /app/courses', () => {
  state.route = '/'; state.auth.user = null; state.auth.needsOnboarding = false;
  window.history.replaceState(null, '', '/?catalog=1');
  render(<Academy/>);
  expect(state.navigate).toHaveBeenCalledWith('/app/courses', { replace: true });
});

test('failed setup keeps the profile choice available and does not navigate', async () => {
  state.auth.completeOnboarding.mockRejectedValue(new Error('Unavailable'));
  render(<Academy/>);
  fireEvent.click(screen.getByRole('button', { name: 'Continue as learner' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('save your profile');
  expect(state.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Continue as learner' })).toBeEnabled();
});

test('setup requires sign-in and sends completed profiles to the dashboard', () => {
  state.auth.user = null; state.auth.needsOnboarding = false;
  const view = render(<Academy/>);
  expect(state.navigate).toHaveBeenCalledWith('/auth/sign-in', { replace: true });
  state.navigate.mockClear();
  state.auth.user = { uid: 'existing-member' };
  view.rerender(<Academy/>);
  expect(state.navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
});

test.each(['/app/studio'])('signed-out %s shows its dedicated welcome page', route => {
  state.route = route; state.auth.user = null; state.auth.needsOnboarding = false;
  render(<Academy/>);
  expect(screen.queryByRole('heading', { name: 'Pick up where you left off.' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Sign in to open/ }));
  expect(state.navigate).toHaveBeenCalledWith('/auth/sign-in');
});
