import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { ProjectsScreen } from '../ProjectsScreen';
import { ProjectActionsModal } from '../../../components/project/ProjectActionsModal';

test('renders projects search screen', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProjectsScreen />, {
    projects: [createTestProject({ title: 'Customer Security Training' })],
  });
  expect(screen.getByTestId('projects-screen')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/search lessons by title or topic/i)).toBeVisible();
  await user.type(screen.getByPlaceholderText(/search lessons by title or topic/i), 'security');
  expect(screen.getByText(/customer security training/i, { selector: 'strong' })).toBeVisible();
});

test('renders promoted templates for creators', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProjectsScreen />, {
    templates: [createTestProject({ id: 'tpl-test-project', title: 'Admin Onboarding Template' })],
  });

  await user.click(screen.getByRole('button', { name: /browse example lessons\s*\(1\)/i }));
  expect(screen.getByText(/admin onboarding template/i, { selector: 'strong' })).toBeVisible();
});

test.each([
  ['Add to learner video lesson library', 'learner'],
  ['Add to creator examples', 'creator'],
])('promotion action %s selects its audience', async (label, audience) => {
  const project = createTestProject();
  const promote = vi.fn();
  const noop = () => {};
  render(<ProjectActionsModal project={project} isOpen onClose={noop} onOpenEdit={noop} onPlayAsLearner={noop}
    onShare={noop} onDuplicate={noop} onRequestDelete={noop} onPromoteTemplate={promote} />);
  await userEvent.setup().click(screen.getByRole('button', { name: new RegExp(label, 'i') }));
  expect(promote).toHaveBeenCalledWith(project.id, audience);
});
