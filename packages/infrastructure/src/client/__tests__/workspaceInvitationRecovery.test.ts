import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ uid: 'owner', fetchMembers: vi.fn(), inviteMember: vi.fn(), resendMemberInvitation: vi.fn() }));
vi.mock('../firebase', () => ({ auth: { get currentUser() { return { uid: mocks.uid }; } } }));
vi.mock('../organizationService', () => ({ OrganizationService: mocks }));
import { getWorkspaceInvitationFailures, inviteWorkspaceTeammates, retryWorkspaceInvitation } from '../workspaceInvitationRecovery';
const teammate = (email: string) => ({ email, name: email, department: 'General' });
beforeEach(() => { vi.resetAllMocks(); sessionStorage.clear(); mocks.uid = 'owner'; mocks.fetchMembers.mockResolvedValue([]); });

test('each invitation finishes independently and only failures remain for retry', async () => {
  mocks.inviteMember.mockImplementation(async (_org: string, item: any) => {
    if (item.email === 'throws@example.com') throw new Error('Network failure');
    if (item.email === 'fails@example.com') return { success: false, error: 'Seat limit reached' };
    return { success: true, emailSent: true };
  });
  await inviteWorkspaceTeammates('org', 'Workspace', ['throws@example.com', 'fails@example.com', 'works@example.com'].map(teammate));
  expect(mocks.inviteMember).toHaveBeenCalledTimes(3);
  expect(getWorkspaceInvitationFailures('org').map(item => item.email).sort()).toEqual(['fails@example.com', 'throws@example.com']);
  mocks.inviteMember.mockResolvedValue({ success: true, emailSent: true });
  await retryWorkspaceInvitation(getWorkspaceInvitationFailures('org')[0]);
  expect(getWorkspaceInvitationFailures('org')).toHaveLength(1);
});

test('email delivery failure retries the saved member instead of duplicating it', async () => {
  mocks.inviteMember.mockResolvedValue({ success: true, emailSent: false, member: { id: 'member', invitationDeliveryStatus: 'failed' } });
  await inviteWorkspaceTeammates('org', 'Workspace', [teammate('resend@example.com')]);
  const item = getWorkspaceInvitationFailures('org')[0];
  expect(item.error).toMatch(/email could not be delivered/);
  mocks.fetchMembers.mockResolvedValue([{ id: 'member', email: item.email, status: 'invited', invitationDeliveryStatus: 'failed' }]);
  mocks.resendMemberInvitation.mockResolvedValue({ success: false, error: 'Email unavailable' });
  expect(await retryWorkspaceInvitation(item)).toBe(false);
  expect(getWorkspaceInvitationFailures('org')[0].error).toBe('Email unavailable');
  mocks.resendMemberInvitation.mockResolvedValue({ success: true, member: { invitationDeliveryStatus: 'sent' } });
  expect(await retryWorkspaceInvitation(item)).toBe(true);
  expect(mocks.inviteMember).toHaveBeenCalledTimes(1);
  expect(mocks.resendMemberInvitation).toHaveBeenCalledWith('org', 'member');
  expect(getWorkspaceInvitationFailures('org')).toEqual([]);
});

test('lost responses reconcile sent invitations or active members without sending again', async () => {
  mocks.inviteMember.mockRejectedValue(new Error('Response lost'));
  await inviteWorkspaceTeammates('org', 'Workspace', [teammate('lost@example.com')]);
  const item = getWorkspaceInvitationFailures('org')[0];
  mocks.fetchMembers.mockResolvedValue([{ id: 'member', email: item.email, status: 'invited', invitationDeliveryStatus: 'sent' }]);
  expect(await retryWorkspaceInvitation(item)).toBe(true);
  mocks.fetchMembers.mockResolvedValue([{ id: 'member', email: item.email, status: 'active' }]);
  expect(await retryWorkspaceInvitation(item)).toBe(true);
  expect(mocks.inviteMember).toHaveBeenCalledTimes(1);
  expect(mocks.resendMemberInvitation).not.toHaveBeenCalled();
});

test('recovery survives remounts and is isolated by account and organization', async () => {
  mocks.inviteMember.mockResolvedValue({ success: false, error: 'Unavailable' });
  await inviteWorkspaceTeammates('org', 'Workspace', [teammate('team@example.com')]);
  expect(getWorkspaceInvitationFailures('other')).toEqual([]);
  mocks.uid = 'different-user';
  expect(getWorkspaceInvitationFailures()).toEqual([]);
  mocks.uid = 'owner';
  expect(getWorkspaceInvitationFailures('org')).toHaveLength(1);
});
