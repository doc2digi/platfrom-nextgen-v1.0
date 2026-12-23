import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { emptyOrganization } from './organizationDetails';
const navigation = vi.hoisted(() => vi.fn());
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: navigation }) }));
import { OrganizationDetail } from './OrganizationDetail';
const details = { ...emptyOrganization, name: 'Academy School', adminName: 'Admin', adminEmail: 'admin@example.com', city: 'Kolkata' };

test('view shows organization details with edit and delete actions', async () => {
  const request = vi.fn().mockResolvedValue({ details, invitationStatus: 'sent' });
  render(<OrganizationDetail id="school" editing={false} request={request}/>);
  expect(await screen.findByRole('heading', { name: 'Academy School' })).toBeVisible();
  expect(screen.getByText('Kolkata')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Edit organization' })).toHaveAttribute('href', '/admin/platform/organizations?organization=school&edit=1');
  fireEvent.click(screen.getByRole('button', { name: 'Delete organization' }));
  expect(screen.getByRole('button', { name: 'Confirm deletion' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Type the organization name to confirm'), { target: { value: 'Wrong school' } });
  expect(screen.getByRole('button', { name: 'Confirm deletion' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Type the organization name to confirm'), { target: { value: 'Academy School' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm deletion' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/organizations/school/delete', { confirmName: 'Academy School' }));
  expect(navigation).toHaveBeenCalledWith('/admin/platform/organizations?deleted=1', { replace: true });
});
test('edit loads the existing details and updates them without creating another organization', async () => {
  const request = vi.fn().mockResolvedValue({ details, invitationStatus: 'accepted' });
  render(<OrganizationDetail id="school" editing request={request}/>);
  const name = await screen.findByLabelText('Organization name *');
  expect(name).toHaveValue('Academy School');
  fireEvent.change(name, { target: { value: 'New school name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/organizations/school/update', expect.objectContaining({ name: 'New school name', adminEmail: 'admin@example.com' })));
});
