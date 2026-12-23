import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ update: vi.fn(), invite: vi.fn() }));
vi.mock('../../../infrastructure/src/client/lessonSharingService', () => ({ updateLessonSharing: mocks.update, inviteLessonRecipients: mocks.invite }));
vi.mock('./AssignLessonPanel', () => ({ AssignLessonPanel: ({ deploymentId }: any) => <p>Assign existing version {deploymentId}</p> }));
import { PublishedLessonShareActions } from './PublishedLessonShareActions';
beforeEach(() => { vi.clearAllMocks(); mocks.update.mockResolvedValue({ visibility: 'free_platform' }); });
test('restricted link requires explicit enabling and keeps the same deployment URL', async () => {
  const changed = vi.fn(); const user = userEvent.setup();
  render(<PublishedLessonShareActions deploymentId="existing" title="Lesson" visibility="invite_only" onSharingChanged={changed} />);
  await user.click(screen.getByRole('button', { name: 'Share link' }));
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox', { name: 'Lesson URL' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Enable public link' }));
  expect(await screen.findByRole('textbox', { name: 'Lesson URL' })).toHaveValue(`${window.location.origin}/embed/existing`);
  expect(mocks.update).toHaveBeenCalledWith('existing', 'free_platform');
  expect(changed).toHaveBeenCalledWith('free_platform');
});
test('invitations target the current version and keep only failed recipients for retry', async () => {
  mocks.invite.mockResolvedValue({ results: [{ email: 'one@example.com', status: 'sent' }, { email: 'two@example.com', status: 'failed' }] });
  const user = userEvent.setup();
  render(<PublishedLessonShareActions deploymentId="existing" title="Lesson" visibility="invite_only" />);
  await user.click(screen.getByRole('button', { name: 'Invite by email' }));
  await user.type(screen.getByRole('textbox', { name: 'Email addresses' }), 'one@example.com, two@example.com');
  await user.click(screen.getByRole('button', { name: 'Send invitations' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Email addresses' })).toHaveValue('two@example.com'));
  expect(mocks.invite).toHaveBeenCalledWith('existing', ['one@example.com', 'two@example.com'], 7);
  expect(mocks.update).not.toHaveBeenCalled();
});
test('assignment reuses the existing scoped learner picker', async () => {
  const user = userEvent.setup();
  render(<PublishedLessonShareActions deploymentId="existing" title="Lesson" visibility="invite_only" />);
  await user.click(screen.getByRole('button', { name: 'Assign lesson' }));
  expect(screen.getByText('Assign existing version existing')).toBeVisible();
  expect(mocks.update).not.toHaveBeenCalled();
});


test('compact share button retains invitation and assignment options inside the dialog', async () => {
  const user = userEvent.setup();
  render(<PublishedLessonShareActions compact deploymentId="existing" title="Lesson" visibility="invite_only" />);
  expect(screen.queryByRole('button', { name: 'Invite by email' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /^Share$/ }));
  await user.click(screen.getByRole('button', { name: 'Invite by email' }));
  expect(screen.getByRole('textbox', { name: 'Email addresses' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Assign to users' }));
  expect(screen.getByText('Assign existing version existing')).toBeVisible();
});
