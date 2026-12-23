import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
const remove = vi.hoisted(() => vi.fn());
vi.mock('../../../infrastructure/src/client/deploymentService', () => ({ deletePublishedLesson: remove }));
import { DeletePublishedLessonButton } from './DeletePublishedLessonButton';
beforeEach(() => { remove.mockReset(); remove.mockResolvedValue(undefined); });
test('deletion requires confirmation and a reason before removing the version', async () => {
  const deleted = vi.fn(); const user = userEvent.setup();
  render(<DeletePublishedLessonButton deploymentId="version" title="Lesson" onDeleted={deleted} />);
  await user.click(screen.getByRole('button', { name: 'Delete lesson' }));
  expect(remove).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeDisabled();
  expect(screen.getByText(/original editor project remains available/)).toBeVisible();
  await user.type(screen.getByRole('textbox', { name: 'Reason for deletion' }), 'Outdated release');
  await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
  expect(remove).toHaveBeenCalledWith('version', 'Outdated release');
  expect(deleted).toHaveBeenCalledOnce();
});
test('server refusal keeps the lesson available and explains the error', async () => {
  remove.mockRejectedValue(new Error('You cannot delete this lesson.'));
  const deleted = vi.fn(); const user = userEvent.setup();
  render(<DeletePublishedLessonButton deploymentId="version" title="Lesson" onDeleted={deleted} />);
  await user.click(screen.getByRole('button', { name: 'Delete lesson' }));
  await user.type(screen.getByRole('textbox', { name: 'Reason for deletion' }), 'Old release');
  await user.click(screen.getByRole('button', { name: 'Delete permanently' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('You cannot delete this lesson.');
  expect(deleted).not.toHaveBeenCalled();
});
