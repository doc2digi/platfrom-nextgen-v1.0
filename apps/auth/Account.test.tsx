import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@cogverse/auth-client', () => ({ brokerRequest: state.request }));
vi.mock('@cogverse/firebase', () => ({ firebaseApp: {} }));
import { Account } from './Account';
beforeEach(() => {
  history.replaceState({}, '', '/account?product=academy');
  state.request.mockReset().mockImplementation(async (body: { action: string }) => body.action === 'profile' ?
    { profile: { uid: 'person', email: 'person@example.com', displayName: 'Shared Name', photoURL: '', phoneNumber: '' } } : body.action === 'billing' ?
      { contact: { name: '', email: 'person@example.com', address: '', country: '', taxId: '' }, products: [{ product: 'academy', billingUrl: 'https://academy.cogverseai.com/app/account/billing', accounts: [{ key: 'academy:individual:person', kind: 'individual', credits: 20, planId: 'free', status: 'free' }] }] } : {});
});
test('central settings keep the product context and show subscriptions only for an existing product', async () => {
  render(<Account/>);
  expect(await screen.findByLabelText('Name')).toHaveValue('Shared Name');
  expect(await screen.findByRole('link', { name: 'Manage this product’s billing' })).toHaveAttribute('href', 'https://academy.cogverseai.com/app/account/billing');
  expect(screen.getByRole('link', { name: 'Return to Academy' })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Return to VLearn' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New shared name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
  await waitFor(() => expect(state.request).toHaveBeenCalledWith({ action: 'update-profile', profile: { displayName: 'New shared name', photoURL: '', phoneNumber: '' } }));
});
test('global sign-out is explicit and clears the displayed account', async () => {
  render(<Account/>);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out of all products' }));
  await waitFor(() => expect(state.request).toHaveBeenCalledWith({ action: 'logout' }));
  expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeVisible();
});
