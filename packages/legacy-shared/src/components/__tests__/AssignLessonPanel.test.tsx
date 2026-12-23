import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ assign: vi.fn(), list: vi.fn(), lookup: vi.fn() }));
vi.mock('../../../../infrastructure/src/client/lessonAssignmentService', () => ({ assignLesson: mocks.assign, listLessonAssignments: mocks.list, lookupAssignmentLearner: mocks.lookup }));
import { AssignLessonPanel } from '../AssignLessonPanel';
beforeEach(() => { vi.resetAllMocks(); mocks.list.mockResolvedValue({ assignments: [] }); mocks.lookup.mockResolvedValue({ uid: 'learner', name: 'Taylor Learner', email: 'learner@example.com', scope: 'individual', organizationId: null, organizationName: null, status: 'active' }); });
test('assigns an existing email and shows immediate access confirmation', async () => {
  mocks.assign.mockResolvedValue({ assigned: true, notificationStatus: 'sent', message: 'Lesson assigned and available on the learner dashboard.' });
  const user = userEvent.setup(); render(<AssignLessonPanel deploymentId="lesson" />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Find learner' })).toBeEnabled());
  await user.type(screen.getByRole('textbox', { name: 'Learner email' }), 'learner@example.com');
  await user.click(screen.getByRole('button', { name: 'Find learner' }));
  expect(await screen.findByText('Taylor Learner')).toBeVisible(); expect(mocks.assign).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Assign lesson' }));
  expect(mocks.assign).toHaveBeenCalledWith('lesson', 'learner@example.com', 'learner'); expect(await screen.findByRole('status')).toHaveTextContent('available on the learner dashboard');
});
test('failed notifications can be retried without inviting the learner', async () => {
  mocks.list.mockResolvedValue({ assignments: [{ id: 'assignment', learnerEmail: 'learner@example.com', notificationStatus: 'failed', assignedAt: 1 }] });
  mocks.assign.mockResolvedValue({ assigned: true, notificationStatus: 'sent', message: 'Lesson assigned and available on the learner dashboard.' });
  const user = userEvent.setup(); render(<AssignLessonPanel deploymentId="lesson" />);
  await user.click(await screen.findByRole('button', { name: 'Retry notification' }));
  expect(mocks.assign).toHaveBeenCalledWith('lesson', 'learner@example.com', undefined);
});
test('missing learner error keeps the entered email available for correction', async () => {
  mocks.lookup.mockRejectedValue(new Error('No existing learner has this email.'));
  const user = userEvent.setup(); render(<AssignLessonPanel deploymentId="lesson" />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Find learner' })).toBeEnabled());
  await user.type(screen.getByRole('textbox', { name: 'Learner email' }), 'missing@example.com'); await user.click(screen.getByRole('button', { name: 'Find learner' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No existing learner'); expect(screen.getByRole('textbox', { name: 'Learner email' })).toHaveValue('missing@example.com');
});

test('changing the email clears reviewed details and prevents assigning stale selection', async () => {
  const user = userEvent.setup(); render(<AssignLessonPanel deploymentId="lesson" />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Find learner' })).toBeEnabled());
  await user.type(screen.getByRole('textbox', { name: 'Learner email' }), 'learner@example.com');
  await user.click(screen.getByRole('button', { name: 'Find learner' }));
  expect(await screen.findByText('Taylor Learner')).toBeVisible();
  await user.clear(screen.getByRole('textbox', { name: 'Learner email' }));
  expect(screen.queryByRole('button', { name: 'Assign lesson' })).not.toBeInTheDocument(); expect(mocks.assign).not.toHaveBeenCalled();
});
