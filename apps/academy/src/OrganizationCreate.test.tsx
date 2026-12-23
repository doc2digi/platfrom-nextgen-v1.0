import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { OrganizationCreate } from './OrganizationCreate';

test('organization details are submitted before returning to the organization list', async () => {
  const create = vi.fn().mockResolvedValue({ id: 'school' });
  const done = vi.fn();
  render(<OrganizationCreate create={create} done={done}/>);
  fireEvent.change(screen.getByLabelText('Organization name *'), { target: { value: 'Academy School' } });
  fireEvent.change(screen.getByLabelText('Contact name *'), { target: { value: 'Administrator' } });
  fireEvent.change(screen.getByLabelText('Contact email *'), { target: { value: 'admin@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create organization' }));
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Academy School', type: 'School', adminEmail: 'admin@example.com', country: 'India' }));
});
test('a failed creation preserves entered details and displays the server error', async () => {
  const done = vi.fn();
  render(<OrganizationCreate create={vi.fn().mockRejectedValue(new Error('Creation unavailable'))} done={done}/>);
  fireEvent.change(screen.getByLabelText('Organization name *'), { target: { value: 'Academy School' } });
  fireEvent.change(screen.getByLabelText('Contact name *'), { target: { value: 'Administrator' } });
  fireEvent.change(screen.getByLabelText('Contact email *'), { target: { value: 'admin@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create organization' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Creation unavailable');
  expect(screen.getByLabelText('Organization name *')).toHaveValue('Academy School');
  expect(done).not.toHaveBeenCalled();
});
