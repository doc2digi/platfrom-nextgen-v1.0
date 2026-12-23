import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ focus: vi.fn(), navigate: vi.fn(), signOut: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({
  displayName: 'Sample Creator', email: 'creator@example.com', persona: 'educator', credits: 20,
  userProfile: { uid: 'creator', displayName: 'Sample Creator', fullName: 'Sample Creator', fullNameConfirmed: true, subscriptionTier: 'free' },
  accountAccess: { role: 'individual_creator', effectiveRole: 'individual_creator', scope: 'individual', permissions: { canManageBilling: true } },
  setPersona: mocks.focus, signOut: mocks.signOut, refreshAccountProfile: vi.fn(),
}) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/legacy-shared/src/components/brand/BrandAssetsModal', () => ({ BrandAssetsModal: () => null }));
import { AccountScreen } from '../AccountScreen';
beforeEach(() => { vi.clearAllMocks(); mocks.focus.mockResolvedValue(undefined); });

test('profile is the default and unsaved details survive section changes', async () => {
  const user = userEvent.setup(); render(<AccountScreen />);
  expect(screen.getByRole('heading', { name: 'Account settings' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Updated Creator' } });
  expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled();
  await user.click(screen.getByRole('tab', { name: 'Workspace' }));
  expect(screen.getByRole('heading', { name: 'Workspace access' })).toBeVisible();
  expect(screen.queryByRole('form', { name: 'Account details' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('tab', { name: 'Profile' }));
  expect(screen.getByLabelText('Display name')).toHaveValue('Updated Creator');
});

test('creator focus requires an explicit save and confirms success', async () => {
  const user = userEvent.setup(); render(<AccountScreen />);
  await user.click(screen.getByRole('tab', { name: 'Preferences' }));
  await user.click(screen.getByRole('button', { name: /Corporate Trainer/ }));
  expect(mocks.focus).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save creator focus' }));
  expect(mocks.focus).toHaveBeenCalledWith('corporate');
  expect(await screen.findByRole('status')).toHaveTextContent('Creator preferences saved.');
});

test('account tabs support keyboard navigation and billing opens its existing route', async () => {
  const user = userEvent.setup(); render(<AccountScreen />);
  screen.getByRole('tab', { name: 'Profile' }).focus();
  await user.keyboard('{End}');
  expect(screen.getByRole('tab', { name: 'Workspace' })).toHaveFocus();
  expect(screen.getByRole('tab', { name: 'Workspace' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('button', { name: 'Manage credits' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/app/account/billing');
});
