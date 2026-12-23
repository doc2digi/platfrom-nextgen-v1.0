import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/platformAdminService', () => ({ fetchPlatformTemplates: mocks.list, updatePlatformTemplate: mocks.update, deletePlatformTemplate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../components/PlatformDeleteModal', () => ({ PlatformDeleteModal: () => null }));
import { PlatformTemplateLibraryScreen } from '../PlatformTemplateLibraryScreen';
beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue([
    { id: 'creator', title: 'Build your first lesson', templateMeta: { audience: 'creator' } },
    { id: 'learner', title: 'Take your first lesson', templateMeta: { audience: 'learner' } },
  ]);
  mocks.update.mockResolvedValue({});
});

test('admin sees separate creator and learner example sets', async () => {
  render(<PlatformTemplateLibraryScreen />);
  expect(await screen.findByText('Build your first lesson')).toBeVisible();
  expect(screen.queryByText('Take your first lesson')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Learner examples' }));
  expect(screen.getByText('Take your first lesson')).toBeVisible();
  expect(screen.queryByText('Build your first lesson')).not.toBeInTheDocument();
});

test('admin can assign a lesson to the learner set with an audit reason', async () => {
  const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Prepared for new learners');
  render(<PlatformTemplateLibraryScreen />);
  const select = await screen.findByRole('combobox', { name: 'Example set for Build your first lesson' });
  fireEvent.change(select, { target: { value: 'learner' } });
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('creator', { audience: 'learner', reason: 'Prepared for new learners' }));
  prompt.mockRestore();
});
