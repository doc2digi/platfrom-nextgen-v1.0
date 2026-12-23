import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ persona: vi.fn(), complete: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({
  displayName: 'New Creator', setPersona: mocks.persona, completeOnboarding: mocks.complete,
}) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
import { FirstLoginSetupScreen } from '../FirstLoginSetupScreen';
beforeEach(() => { vi.resetAllMocks(); });

test('team workspace choice opens the wizard and leaves completion to workspace creation', async () => {
  render(<FirstLoginSetupScreen />);
  await userEvent.click(screen.getByRole('button', { name: /Set up a team/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/onboard'));
  expect(mocks.persona).toHaveBeenCalledWith('educator');
  expect(mocks.complete).not.toHaveBeenCalled();
});

test('a failed choice displays the save error and permits retry', async () => {
  mocks.persona.mockRejectedValueOnce(new Error('Unable to save your choice.'));
  render(<FirstLoginSetupScreen />);
  await userEvent.click(screen.getByRole('button', { name: /Set up a team/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save your choice.');
  expect(mocks.navigate).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Set up a team/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/onboard'));
});

test('learning is the first choice and setup waits for an explicit action', () => {
  render(<FirstLoginSetupScreen />);
  expect(screen.getAllByRole('button')[0]).toHaveAccessibleName('Start learning Continue as learner');
  expect(mocks.persona).not.toHaveBeenCalled();
  expect(mocks.complete).not.toHaveBeenCalled();
});

test('learner choice saves the learner persona and completion before opening learning', async () => {
  let finish!: () => void;
  mocks.complete.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<FirstLoginSetupScreen />);
  await userEvent.click(screen.getByRole('button', { name: /Continue as learner/ }));
  await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith('student'));
  expect(mocks.persona).toHaveBeenCalledWith('student');
  expect(mocks.navigate).not.toHaveBeenCalled();
  screen.getAllByRole('button').forEach(button => expect(button).toBeDisabled());
  finish();
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/learn'));
});

test('the personal creator path remains available below learning', async () => {
  render(<FirstLoginSetupScreen />);
  await userEvent.click(screen.getByRole('button', { name: /Continue as creator/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/home'));
  expect(mocks.persona).toHaveBeenCalledWith('educator');
  expect(mocks.complete).toHaveBeenCalledWith('educator');
});

test('a learner completion failure stays on setup and allows retry', async () => {
  mocks.complete.mockRejectedValueOnce(new Error('Could not finish setup.'));
  render(<FirstLoginSetupScreen />);
  await userEvent.click(screen.getByRole('button', { name: /Continue as learner/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not finish setup.');
  expect(mocks.navigate).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: /Continue as learner/ }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/learn'));
});
