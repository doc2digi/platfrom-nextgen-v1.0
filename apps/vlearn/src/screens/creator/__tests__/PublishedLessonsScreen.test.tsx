import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ role: 'individual_creator', list: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ accountAccess: { role: mocks.role, scope: mocks.role.startsWith('organization_') ? 'organization' : 'individual' } }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/deploymentService', () => ({ listCreatorPublishedLessons: mocks.list }));
vi.mock('../../../../../../packages/legacy-shared/src/components/AssignLessonPanel', () => ({ AssignLessonPanel: ({ deploymentId }: any) => <div>Assign existing learner to {deploymentId}</div> }));
import { PublishedLessonsScreen } from '../PublishedLessonsScreen';
beforeEach(() => { vi.clearAllMocks(); mocks.role = 'individual_creator'; mocks.list.mockResolvedValue([{ deploymentId: 'deployment', projectId: 'project', title: 'Released lesson', publisherName: 'Creator', versionLabel: '2.0', visibility: 'invite_only', publishedAt: 1000, assessmentEnabled: true, canManage: true }]); });
test('creator can search, preview, manage and assign a published lesson', async () => {
  render(<PublishedLessonsScreen />);
  expect(await screen.findByRole('heading', { name: 'Released lesson' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/embed/deployment');
  fireEvent.click(screen.getByRole('button', { name: 'Manage publication' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/app/projects/project/share');
  fireEvent.click(screen.getByRole('button', { name: 'Assign lesson' }));
  expect(screen.getByRole('dialog', { name: 'Assign Released lesson' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Search published lessons' }), { target: { value: 'missing' } });
  expect(screen.getByText('No published lessons match your search.')).toBeVisible();
});
test('organization admins can share colleague publications without owner-only project editing', async () => {
  mocks.role = 'organization_admin'; mocks.list.mockResolvedValue([{ deploymentId: 'other', title: 'Colleague lesson', publisherName: 'Colleague', versionLabel: '1.0', visibility: 'organization', publishedAt: 1000, canManage: false, canShare: true }]);
  render(<PublishedLessonsScreen />);
  expect(await screen.findByRole('heading', { name: 'Colleague lesson' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Assign lesson' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Share link' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Invite by email' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Manage publication' })).not.toBeInTheDocument();
});
test('failed loading offers refresh recovery', async () => {
  mocks.list.mockRejectedValueOnce(new Error('Unable to load lessons.')).mockResolvedValueOnce([]);
  render(<PublishedLessonsScreen />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load lessons.');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByText('No published lessons yet. Publish a lesson to see it here.')).toBeVisible();
});
