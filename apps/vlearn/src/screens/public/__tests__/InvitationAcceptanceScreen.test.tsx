import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ discover: vi.fn(), accept: vi.fn(), refresh: vi.fn(), clear: vi.fn(), navigate: vi.fn(), signOut: vi.fn(), pending: null as any, loading: false, authenticated: true, onboarding: false }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ pendingInvitation: mocks.pending, clearPendingInvitation: mocks.clear, refreshAccountProfile: mocks.refresh, accountAccess: { role: 'individual_creator' }, isLoading: mocks.loading, isAuthenticated: mocks.authenticated, needsOnboarding: mocks.onboarding, signOut: mocks.signOut }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/organizationService', () => ({ OrganizationService: { getPendingInvitation: mocks.discover, acceptInvitation: mocks.accept } }));
import { InvitationAcceptanceScreen } from '../InvitationAcceptanceScreen';

beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear();
  mocks.pending = { orgId: 'first', memberId: 'first-member', organizationName: 'First organization', role: 'organization_creator' };
  mocks.loading = false; mocks.authenticated = true; mocks.onboarding = false;
  sessionStorage.setItem('vlearn.organizationInviteToken', 'old-link');
  window.history.replaceState(null, '', '/auth/invitation?organizationInvite=opened-link');
  mocks.discover.mockResolvedValue({ orgId: 'second', memberId: 'second-member', organizationName: 'Opened organization', role: 'organization_creator' });
  mocks.refresh.mockResolvedValue({ accountScope: 'organization', accountRole: 'organization_creator', orgId: 'second' });
  mocks.accept.mockResolvedValue({ orgId: 'second', role: 'organization_creator', alreadyAccepted: false });
});

test.each([
  ['organization_creator', '/app/org/home'],
  ['organization_learner', '/app/org/learn'],
  ['organization_admin', '/app/org/admin'],
])('successful acceptance sends %s directly to %s without another sign-in', async (role, destination) => {
  mocks.discover.mockResolvedValue({ orgId: 'second', organizationName: 'Opened organization', role });
  mocks.accept.mockResolvedValue({ orgId: 'second', role, alreadyAccepted: false });
  mocks.refresh.mockResolvedValue({ accountScope: 'organization', accountRole: role, orgId: 'second' });
  render(<InvitationAcceptanceScreen />);
  await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(destination));
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(screen.queryByText('No pending invitation')).not.toBeInTheDocument();
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBeNull();
});

test('profile refresh failure after acceptance preserves recovery and opens the assigned workspace on retry', async () => {
  mocks.refresh.mockRejectedValueOnce(new Error('Profile unavailable'));
  render(<InvitationAcceptanceScreen />);
  await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
  expect(await screen.findByText('Invitation accepted')).toBeVisible();
  expect(await screen.findByRole('button', { name: 'Retry and open workspace' })).toBeVisible();
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBe('opened-link');
  await userEvent.click(screen.getByRole('button', { name: 'Retry and open workspace' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/home'));
  expect(mocks.accept).toHaveBeenCalledTimes(2);
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBeNull();
});

test('reopening an accepted link offers workspace recovery without showing another pending invitation', async () => {
  mocks.discover.mockResolvedValue({ orgId: 'second', role: 'organization_creator', status: 'accepted' });
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Invitation accepted')).toBeVisible();
  expect(screen.queryByText('Join First organization')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Open workspace' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/home'));
  expect(mocks.accept).toHaveBeenCalledWith('second', 'opened-link');
});

test('an ambiguous failed acceptance response can be retried using the same invitation token', async () => {
  mocks.accept.mockRejectedValueOnce(new Error('Connection lost'));
  render(<InvitationAcceptanceScreen />);
  await userEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
  expect(await screen.findByText('Connection lost')).toBeVisible();
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBe('opened-link');
  await userEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
  expect(await screen.findByText('Invitation accepted')).toBeVisible();
  expect(mocks.accept).toHaveBeenNthCalledWith(2, 'second', 'opened-link');
});

test('a resolved direct visit without an invitation shows recovery actions instead of loading forever', async () => {
  sessionStorage.clear(); mocks.pending = null;
  window.history.replaceState(null, '', '/auth/invitation');
  render(<InvitationAcceptanceScreen />);
  expect(screen.getByText('No pending invitation')).toBeVisible();
  expect(screen.queryByText(/Checking your/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign in with invited email' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'How to get a new invitation' }));
  expect(screen.getByRole('status')).toHaveTextContent('administrator to resend');
  expect(mocks.accept).not.toHaveBeenCalled();
});

test('waits for authentication hydration and stops loading when discovery returns empty', async () => {
  mocks.loading = true; mocks.discover.mockResolvedValue(null);
  const { rerender } = render(<InvitationAcceptanceScreen />);
  expect(screen.getByRole('status')).toHaveTextContent('Checking your');
  expect(mocks.discover).not.toHaveBeenCalled();
  mocks.loading = false;
  rerender(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Invitation unavailable')).toBeVisible();
  expect(screen.queryByText(/Checking your/)).not.toBeInTheDocument();
});

test('switching email signs out first and preserves the invitation for sign-in', async () => {
  mocks.discover.mockResolvedValue(null);
  render(<InvitationAcceptanceScreen />);
  await screen.findByText('Invitation unavailable');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in with invited email' }));
  expect(mocks.signOut).toHaveBeenCalledOnce();
  expect(mocks.navigate).toHaveBeenCalledWith('/auth/sign-in');
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBe('opened-link');
});

test('back clears the unusable invitation and returns first-time users to setup', async () => {
  mocks.discover.mockResolvedValue(null); mocks.onboarding = true;
  render(<InvitationAcceptanceScreen />);
  await screen.findByText('Invitation unavailable');
  await userEvent.click(screen.getByRole('button', { name: 'Back to account setup' }));
  expect(mocks.clear).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBeNull();
  expect(mocks.navigate).toHaveBeenCalledWith('/auth/setup');
});

test('failed discovery exits loading and can be retried', async () => {
  mocks.discover.mockRejectedValueOnce(new Error('Unavailable'));
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Unable to check your invitation. Please try again.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(await screen.findByText('Join Opened organization')).toBeVisible();
  expect(mocks.discover).toHaveBeenCalledTimes(2);
});

test('signed-out users get a sign-in action without running authenticated discovery', async () => {
  mocks.authenticated = false; mocks.pending = null;
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Sign in to review your invitation')).toBeVisible();
  expect(mocks.discover).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Sign in with invited email' }));
  expect(mocks.signOut).not.toHaveBeenCalled();
  expect(mocks.navigate).toHaveBeenCalledWith('/auth/sign-in');
});

test('displays and accepts the opened invitation rather than an earlier discovered organization or stored token', async () => {
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Join Opened organization')).toBeVisible();
  expect(screen.queryByText('Join First organization')).not.toBeInTheDocument();
  expect(mocks.discover).toHaveBeenCalledWith('opened-link');
  await userEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
  await waitFor(() => expect(mocks.accept).toHaveBeenCalledWith('second', 'opened-link'));
  expect(await screen.findByText('Invitation accepted')).toBeVisible();
  expect(sessionStorage.getItem('vlearn.organizationInviteToken')).toBeNull();
});

test('an unmatched token shows unavailable instead of another pending invitation', async () => {
  mocks.discover.mockResolvedValue(null);
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Invitation unavailable')).toBeVisible();
  expect(screen.queryByText('Join First organization')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
  expect(mocks.accept).not.toHaveBeenCalled();
});

test('uses the stored opened token after sign-in navigation removes the query', async () => {
  window.history.replaceState(null, '', '/auth/invitation');
  render(<InvitationAcceptanceScreen />);
  expect(await screen.findByText('Join Opened organization')).toBeVisible();
  expect(mocks.discover).toHaveBeenCalledWith('old-link');
});
