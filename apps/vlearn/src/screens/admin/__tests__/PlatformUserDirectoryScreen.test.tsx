import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, vi } from 'vitest';
import { PlatformUserDirectoryScreen } from '../PlatformUserDirectoryScreen';
import { createPlatformUser, fetchPlatformUserDirectory, fetchPlatformInvitations, revokePlatformInvitation, updatePlatformUser } from '../../../../../../packages/infrastructure/src/client/platformAdminService';

vi.mock('../../../../../../packages/infrastructure/src/client/platformAdminService', () => ({
  fetchPlatformUserDirectory: vi.fn(),
  fetchPlatformInvitations: vi.fn(),
  revokePlatformInvitation: vi.fn(),
  createPlatformUser: vi.fn().mockResolvedValue({ uid: 'new-user', emailSent: true }),
  updatePlatformUser: vi.fn().mockResolvedValue(undefined),
  deletePlatformUser: vi.fn(),
  resendPlatformUserWelcome: vi.fn(),
}));

const organizations = [{ id: 'org-1', name: 'Test Academy' }];
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchPlatformUserDirectory).mockResolvedValue({ users: [], organizations });
  vi.mocked(fetchPlatformInvitations).mockResolvedValue([]);
});

test('creates an organization user with selected role and organization', async () => {
  const user = userEvent.setup();
  render(<PlatformUserDirectoryScreen />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create user' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: 'Create user' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText('Full name'), 'New Teacher');
  await user.type(dialog.getByLabelText('Email'), 'teacher@example.com');
  await user.selectOptions(dialog.getByLabelText('Role'), 'organization_creator');
  expect(dialog.getByRole('button', { name: 'Create user' })).toBeDisabled();
  await user.selectOptions(dialog.getByLabelText('Organization'), 'org-1');
  await user.type(dialog.getByLabelText('Reason'), 'New staff member');
  await user.click(dialog.getByRole('button', { name: 'Create user' }));
  await waitFor(() => expect(createPlatformUser).toHaveBeenCalledWith({ displayName: 'New Teacher', email: 'teacher@example.com', accountRole: 'organization_creator', orgId: 'org-1', reason: 'New staff member' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('assigns an existing personal user to an organization', async () => {
  vi.mocked(fetchPlatformUserDirectory).mockResolvedValue({ organizations, users: [{ uid: 'user-1', email: 'learner@example.com', displayName: 'Learner', accountRole: 'individual_learner', accountScope: 'individual', orgId: null, persona: 'student', status: 'active', credits: 0, createdAt: null }] });
  const user = userEvent.setup();
  render(<PlatformUserDirectoryScreen />);
  await user.click(await screen.findByRole('button', { name: 'Edit access' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText('Role'), 'organization_learner');
  await user.selectOptions(dialog.getByLabelText('Organization'), 'org-1');
  await user.type(dialog.getByLabelText('Reason'), 'Enrolled at academy');
  await user.click(dialog.getByRole('button', { name: 'Save access' }));
  await waitFor(() => expect(updatePlatformUser).toHaveBeenCalledWith('user-1', { accountRole: 'organization_learner', orgId: 'org-1', reason: 'Enrolled at academy' }));
});


test('creates platform support through the user action without organization assignment', async () => {
  vi.mocked(fetchPlatformUserDirectory).mockResolvedValue({ users: [], organizations });
  const user = userEvent.setup();
  render(<PlatformUserDirectoryScreen />);
  await user.click(await screen.findByRole('button', { name: 'Create user' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText('Full name'), 'Support Agent');
  await user.type(dialog.getByLabelText('Email'), 'support@example.com');
  await user.selectOptions(dialog.getByLabelText('Role'), 'platform_support');
  expect(dialog.queryByLabelText('Organization')).not.toBeInTheDocument();
  expect(dialog.getByText(/Platform support receives a welcome email/)).toBeInTheDocument();
  await user.type(dialog.getByLabelText('Reason'), 'New support operator');
  await user.click(dialog.getByRole('button', { name: 'Create user' }));
  await waitFor(() => expect(createPlatformUser).toHaveBeenCalledWith({ displayName: 'Support Agent', email: 'support@example.com', accountRole: 'platform_support', orgId: null, reason: 'New support operator' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('slow invitations do not block user controls or the directory', async () => {
  let finish!: (invitations: []) => void;
  vi.mocked(fetchPlatformInvitations).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<PlatformUserDirectoryScreen />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Create user' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Refresh directory' })).toBeEnabled();
  expect(screen.getAllByText('Loading invitations...').length).toBeGreaterThan(0);
  finish([]);
  expect(await screen.findByText('No invitations.')).toBeVisible();
});

test('invitation errors are independent and retry without reloading users', async () => {
  vi.mocked(fetchPlatformInvitations).mockRejectedValueOnce(new Error('Invitations unavailable'));
  render(<PlatformUserDirectoryScreen />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Invitations unavailable');
  expect(screen.getByRole('button', { name: 'Create user' })).toBeEnabled();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Retry invitations' }));
  expect(await screen.findByText('No invitations.')).toBeVisible();
  expect(fetchPlatformUserDirectory).toHaveBeenCalledTimes(1);
});


test('shows invitation status and revokes a sent invitation from the Users page', async () => {
  const invitation = {id: 'invite', type: 'lesson' as const, name: 'Student', email: 'student@example.com', organizationId: '', organizationName: 'Personal lesson', status: 'sent', createdAt: 1, role: 'individual_learner'};
  vi.mocked(fetchPlatformInvitations).mockResolvedValueOnce([invitation]).mockResolvedValueOnce([{...invitation, status: 'revoked'}]);
  vi.mocked(revokePlatformInvitation).mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<PlatformUserDirectoryScreen />);
  expect(await screen.findByText('sent')).toBeVisible();
  await user.click(screen.getByRole('button', {name: 'Delete invitation'}));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText('Reason for revocation'), 'Sent in error');
  await user.click(dialog.getByRole('button', {name: 'Revoke invitation'}));
  expect(await screen.findByText('revoked')).toBeVisible();
  expect(revokePlatformInvitation).toHaveBeenCalledWith(invitation, 'Sent in error');
  expect(screen.queryByRole('button', {name: 'Delete invitation'})).not.toBeInTheDocument();
});
