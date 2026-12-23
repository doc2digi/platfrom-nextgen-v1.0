import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
const mocks = vi.hoisted(() => ({ role: 'platform_support', ticket: {} as any, getTickets: vi.fn(), action: vi.fn(), create: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'agent' }, displayName: 'Agent', email: 'agent@example.com', accountAccess: { role: mocks.role, orgId: mocks.role.startsWith('organization_') ? 'org' : undefined } }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/organizationService', () => ({ OrganizationService: { getCurrentOrganization: async () => null } }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ getLearnerLibrary: async () => ({ enrolled: [{ deploymentId: 'lesson', title: 'Algebra lesson' }], discoverable: [] }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/supportService', () => ({ SupportService: { getKnowledgeArticles: () => [], getTickets: mocks.getTickets, action: mocks.action, createTicket: mocks.create } }));
import { SupportCenterScreen } from '../SupportCenterScreen';
beforeEach(() => {
  mocks.role = 'platform_support';
  mocks.ticket = { id: 'ticket', ticketNumber: 'TKT-123', userId: 'learner', userName: 'Learner', subject: 'Playback issue', category: 'video_playback', queueKey: 'platform_support', orgId: '', status: 'open', messages: [], lock: null };
  mocks.getTickets.mockReset().mockImplementation(async () => [mocks.ticket]);
  mocks.action.mockReset().mockImplementation(async (_id, action) => { if (action === 'claim') mocks.ticket = { ...mocks.ticket, lock: { uid: 'agent', name: 'Agent', expiresAt: Date.now() + 300000 } }; return mocks.ticket; });
  mocks.create.mockReset().mockResolvedValue({ ...mocks.ticket, notificationStatus: 'sent' });
});
test('support must claim before replying or resolving', async () => {
  render(<SupportCenterScreen />); fireEvent.click(screen.getByRole('tab', { name: /Support inbox/ }));
  await screen.findByRole('button', { name: 'Claim ticket' }); expect(screen.getByLabelText('Reply')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Claim ticket' }));
  await screen.findByRole('button', { name: 'Resolve ticket' }); expect(screen.getByLabelText('Reply')).toBeEnabled(); expect(mocks.action).toHaveBeenCalledWith('ticket', 'claim', undefined);
});
test('another support member sees who locked the ticket and cannot claim or reply', async () => {
  mocks.ticket.lock = { uid: 'other', name: 'Other agent', expiresAt: Date.now() + 300000 };
  render(<SupportCenterScreen />); fireEvent.click(screen.getByRole('tab', { name: /Support inbox/ }));
  expect(await screen.findByRole('button', { name: 'Claim ticket' })).toBeDisabled(); expect(screen.getByLabelText('Reply')).toBeDisabled(); expect(screen.getByText(/Other agent.*ticket locked/)).toBeInTheDocument();
});
test('learner lesson ticket sends selected lesson and issue type', async () => {
  mocks.role = 'individual_learner'; render(<SupportCenterScreen />);
  fireEvent.click(screen.getByRole('button', { name: 'Contact support' }));
  fireEvent.change(screen.getByLabelText('Issue type'), { target: { value: 'lesson' } });
  await screen.findByRole('option', { name: 'Algebra lesson' });
  fireEvent.change(screen.getByLabelText('Lesson'), { target: { value: 'lesson' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Explain equation' } });
  fireEvent.change(screen.getByLabelText(/Details/), { target: { value: 'Please explain step two.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send to support' }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ issueType: 'lesson', deploymentId: 'lesson', subject: 'Explain equation' })));
});
