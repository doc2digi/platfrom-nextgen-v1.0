import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ platform: false, navigate: vi.fn(), refresh: vi.fn(), onboardOrganization: vi.fn(), finishOnboardingAttempt: vi.fn(), fetchMembers: vi.fn(), inviteMember: vi.fn(), resendMemberInvitation: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ email: 'owner@example.com', displayName: 'Owner', isSuperAdmin: mocks.platform, refreshAccountProfile: mocks.refresh }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: { currentUser: { uid: 'owner' } } }));
vi.mock('../../../../../../packages/infrastructure/src/client/organizationService', () => ({ OrganizationService: mocks }));
import { OrgOnboardingWizardScreen } from '../OrgOnboardingWizardScreen';
import { WorkspaceInvitationRecovery } from '../components/WorkspaceInvitationRecovery';
import { getWorkspaceInvitationFailures, inviteWorkspaceTeammates } from '../../../../../../packages/infrastructure/src/client/workspaceInvitationRecovery';
beforeEach(() => {
  vi.resetAllMocks(); sessionStorage.clear(); mocks.platform = false;
  mocks.onboardOrganization.mockResolvedValue({ success: true, organization: { id: 'org', name: 'Workspace' } });
  mocks.fetchMembers.mockResolvedValue([]);
  mocks.refresh.mockResolvedValue(undefined);
});

test('a failed optional teammate does not prevent other invites or entering the created workspace', async () => {
  mocks.inviteMember.mockImplementation(async (_org: string, item: any) => item.email === 'failed@example.com' ? { success: false, error: 'Seat limit reached' } : { success: true, emailSent: true });
  const user = userEvent.setup();
  render(<OrgOnboardingWizardScreen />);
  expect(screen.getByRole('heading', { name: 'Set up a team' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Team details' })).toBeVisible();
  expect(screen.queryByText('Workspace identity')).not.toBeInTheDocument();
  await user.type(screen.getByPlaceholderText('e.g. Acme Learning Academy'), 'Workspace');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  for (const email of ['failed@example.com', 'sent@example.com']) {
    await user.type(screen.getByPlaceholderText('name@organization.com'), email);
    await user.click(screen.getByRole('button', { name: 'Add' }));
  }
  await user.click(screen.getByRole('button', { name: 'Create team' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/admin'));
  expect(mocks.inviteMember).toHaveBeenCalledTimes(2);
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(mocks.finishOnboardingAttempt).toHaveBeenCalledOnce();
  expect(getWorkspaceInvitationFailures('org')).toMatchObject([{ email: 'failed@example.com', error: 'Seat limit reached' }]);
});

test('workspace retry actions retain updated errors and remove only recovered teammates', async () => {
  mocks.inviteMember.mockResolvedValue({ success: false, error: 'Email unavailable' });
  await inviteWorkspaceTeammates('org', 'Workspace', [{ email: 'failed@example.com', name: 'Teammate', department: 'General' }]);
  const recovered = vi.fn();
  const user = userEvent.setup();
  render(<WorkspaceInvitationRecovery orgId="org" onRecovered={recovered} />);
  expect(screen.getByText(/Your workspace is ready/)).toBeInTheDocument();
  mocks.inviteMember.mockResolvedValueOnce({ success: false, error: 'Try again later' });
  await user.click(screen.getByRole('button', { name: 'Retry invitation for failed@example.com' }));
  expect(await screen.findByText('Try again later')).toBeInTheDocument();
  mocks.inviteMember.mockResolvedValueOnce({ success: true, emailSent: true });
  await user.click(screen.getByRole('button', { name: 'Retry invitation for failed@example.com' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Teammate invitations needing attention' })).not.toBeInTheDocument());
  expect(recovered).toHaveBeenCalledOnce();
});


test('platform creation completes and returns to organizations with failed invitation recovery available', async () => {
  mocks.platform = true;
  mocks.inviteMember.mockResolvedValue({ success: false, error: 'Email unavailable' });
  const user = userEvent.setup();
  render(<OrgOnboardingWizardScreen />);
  await user.type(screen.getByPlaceholderText('e.g. Acme Learning Academy'), 'Workspace');
  await user.type(screen.getByPlaceholderText('e.g. Priya Sharma'), 'Nominated Admin');
  await user.type(screen.getByPlaceholderText('admin@organization.com'), 'admin@example.com');
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  await user.type(screen.getByPlaceholderText('name@organization.com'), 'failed@example.com');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await user.click(screen.getByRole('button', { name: 'Create team' }));
  expect(await screen.findByTestId('organization-created-success')).toBeInTheDocument();
  expect(mocks.refresh).not.toHaveBeenCalled();
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/admin/platform/organizations'), { timeout: 5000 });
  render(<WorkspaceInvitationRecovery />);
  expect(screen.getByText(/failed@example\.com.*Workspace/)).toBeInTheDocument();
}, 10_000);
