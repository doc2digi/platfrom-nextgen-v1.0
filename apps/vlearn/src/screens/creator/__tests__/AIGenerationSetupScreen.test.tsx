import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { AIGenerationSetupScreen } from '../AIGenerationSetupScreen';

test('renders ai generation setup screen with mock elements', () => {
  renderWithProviders(<AIGenerationSetupScreen />, { projects: [createTestProject()] });
  expect(screen.getByTestId('ai-generation-setup-screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^generate$/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /quiz/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /blanks/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /true\/false/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /balanced/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /intermediate/i })).toBeVisible();
  expect(screen.getByLabelText(/or paste transcript text/i)).toBeVisible();
  expect(screen.getByRole('button', { name: /use pasted transcript/i })).toBeDisabled();
  expect(screen.getByRole('button', { name: /remove transcript/i })).toBeVisible();
});

test('uses the direct video source and project duration in the preview card', () => {
  const project = createTestProject({ duration: 46 });

  renderWithProviders(<AIGenerationSetupScreen />, { projects: [project] });

  expect(screen.getByLabelText(/video preview/i)).toHaveAttribute('src', project.videoUrl);
  expect(screen.getByText('00:46')).toBeVisible();
});

test('saves pasted transcript text and supports removing it', async () => {
  const user = userEvent.setup();
  const project = createTestProject({ transcript: [] });
  renderWithProviders(<AIGenerationSetupScreen />, { projects: [project] });

  await user.type(screen.getByLabelText(/or paste transcript text/i), '0:06 First caption.\n0:10 Second caption.');
  await user.click(screen.getByRole('button', { name: /use pasted transcript/i }));

  expect(await screen.findByText(/saved 2 timed captions from pasted text/i)).toBeVisible();
  expect(screen.getByText(/saved transcript: 2 timed captions ready/i)).toBeVisible();
  expect(screen.getByLabelText(/or paste transcript text/i)).toHaveValue('0:06 First caption.\n0:10 Second caption.');

  await user.click(screen.getByRole('button', { name: /remove transcript/i }));
  expect(await screen.findByText(/transcript removed/i)).toBeVisible();
  expect(screen.queryByRole('button', { name: /remove transcript/i })).not.toBeInTheDocument();
});
