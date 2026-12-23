import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
const state = vi.hoisted(() => ({ projects: [] as any[], role: 'individual_creator', navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/ProjectProvider', () => ({ useProjects: () => ({ projects: state.projects, selectedProjectId: 'test-project-001', updateProject: vi.fn() }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: state.navigate, match: {} }), projectRoutes: { overview: (id: string) => `/app/projects/${id}`, learn: (id: string) => `/app/projects/${id}/learn` } }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'creator' }, accountAccess: { role: state.role, effectiveRole: state.role, scope: state.role.startsWith('organization_') ? 'organization' : 'individual', permissions: {} } }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/deploymentService', () => ({ listProjectDeployments: async () => [], createPublishedDeployment: vi.fn(), archivePublishedDeployment: vi.fn() }));
import { ShareExportScreen } from '../ShareExportScreen';
beforeEach(() => { state.projects = [createTestProject()]; state.role = 'individual_creator'; state.navigate.mockReset(); });

test('lesson file import and export are available on the publish and export screen', () => {
  render(<ShareExportScreen />);
  const transfers = within(screen.getByRole('region', { name: 'Lesson import and export' }));
  expect(transfers.getByRole('button', { name: 'Export lesson' })).toBeVisible();
  expect(transfers.getByLabelText('Import lesson')).toHaveAttribute('type', 'file');
});

test('publishing summary follows destination, audience and version without publishing', async () => {
  const user = userEvent.setup(); render(<ShareExportScreen />);
  const summary = within(screen.getByRole('complementary', { name: 'Publication summary' }));
  expect(summary.getByRole('button', { name: /^Publish$/ })).toBeEnabled();
  expect(summary.getByText('Invited learners')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Google Classroom/ }));
  expect(screen.getByRole('button', { name: /Google Classroom/ })).toHaveAttribute('aria-pressed', 'true');
  expect(summary.getByText('Publish to Google Classroom')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Free platform lesson/ }));
  expect(summary.getByText('Individual learners')).toBeVisible();
  await user.clear(screen.getByRole('textbox', { name: 'Version' })); await user.type(screen.getByRole('textbox', { name: 'Version' }), '2.0');
  expect(summary.getByText('2.0')).toBeVisible();
});
test('organization delivery options are disclosed and selecting an LMS updates the publish action', async () => {
  state.role = 'organization_creator'; const user = userEvent.setup(); render(<ShareExportScreen />);
  await user.click(screen.getByText('LMS packages & website embeds'));
  await user.click(screen.getByRole('button', { name: /Moodle/ }));
  expect(screen.getByRole('button', { name: /Publish & download SCORM/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Moodle/ })).toHaveAttribute('aria-pressed', 'true');
});
test('incomplete lessons disable publishing and show setup guidance', () => {
  state.projects = [createTestProject({ duration: 0 })]; render(<ShareExportScreen />);
  expect(screen.getByRole('button', { name: /^Publish$/ })).toBeDisabled();
  expect(screen.getByText(/Publishing is unavailable until/)).toBeVisible();
});
