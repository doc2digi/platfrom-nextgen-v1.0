import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ load: vi.fn(), status: vi.fn(), remove: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: state.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/platformAdminService', () => ({ fetchPlatformOrganizations: state.load, updatePlatformTenantStatus: state.status, deletePlatformOrganization: state.remove }));
vi.mock('../components/WorkspaceInvitationRecovery', () => ({ WorkspaceInvitationRecovery: () => null }));
vi.mock('../components/PlatformDeleteModal', () => ({ PlatformDeleteModal: ({ open, onConfirm }: any) => open ? <button onClick={() => void onConfirm('Confirmed reason')}>Confirm test deletion</button> : null }));
import { PlatformOrganizationsScreen } from '../PlatformOrganizationsScreen';
const org = { id: 'org', name: 'Example Workspace', type: 'corporate', adminEmail: 'admin@example.test', allowedDomains: [], createdAt: 100, updatedAt: 100, integrations: { ltiConfigured: false, webhookConfigured: false }, control: { status: 'active', seatLimit: 20, creditBalance: 10, creditsGranted: 10, creditsConsumed: 0, updatedAt: 100 } };
beforeEach(() => { vi.clearAllMocks(); state.load.mockResolvedValue([org]); state.status.mockResolvedValue(undefined); state.remove.mockResolvedValue(undefined); });

test('dedicated summaries preserve search and workspace navigation', async () => {
  render(<PlatformOrganizationsScreen />);
  expect(await screen.findByRole('heading', { name: org.name })).toBeVisible();
  fireEvent.change(screen.getByPlaceholderText('Search organization or admin'), { target: { value: 'missing' } });
  expect(screen.getByText('No organizations match your search')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  fireEvent.click(screen.getByRole('button', { name: 'Manage workspace' }));
  expect(state.navigate).toHaveBeenCalledWith('/app/org/admin?orgId=org');
});
test('status changes reload summaries after a confirmed reason', async () => {
  vi.spyOn(window, 'prompt').mockReturnValue('Requested suspension');
  render(<PlatformOrganizationsScreen />);
  await screen.findByRole('heading', { name: org.name });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'suspended' } });
  await waitFor(() => expect(state.status).toHaveBeenCalledWith('org', 'suspended', 'Requested suspension'));
  await waitFor(() => expect(state.load).toHaveBeenCalledTimes(2));
  vi.mocked(window.prompt).mockRestore();
});
test('deletion reloads the list and preserves the empty-workspace state', async () => {
  render(<PlatformOrganizationsScreen />);
  await screen.findByRole('heading', { name: org.name });
  state.load.mockResolvedValue([]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm test deletion' }));
  expect(await screen.findByTestId('organizations-first-workspace')).toBeVisible();
  expect(state.remove).toHaveBeenCalledWith('org', 'Confirmed reason');
});
test('failed loading can retry through the dedicated endpoint', async () => {
  state.load.mockRejectedValueOnce(new Error('Unavailable'));
  render(<PlatformOrganizationsScreen />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Try loading again' }));
  expect(await screen.findByRole('heading', { name: org.name })).toBeVisible();
});
