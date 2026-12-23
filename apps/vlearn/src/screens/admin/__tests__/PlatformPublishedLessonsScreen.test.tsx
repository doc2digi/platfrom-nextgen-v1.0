import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ lessons: vi.fn(), invalidate: vi.fn() }));
vi.mock('../../../../../../packages/infrastructure/src/client/platformAdminService', () => ({ fetchPlatformLessons: mocks.lessons, invalidatePlatformLessons: mocks.invalidate, deletePlatformDeployment: vi.fn(), updatePlatformDeployment: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../../../../../../packages/legacy-shared/src/components/PublishedLessonShareActions', () => ({ PublishedLessonShareActions: () => null }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'platform-admin' }, accountAccess: { role: 'platform_admin' } }) }));
vi.mock('../components/PlatformDeleteModal', () => ({ PlatformDeleteModal: () => null }));
import { PlatformPublishedLessonsScreen } from '../PlatformPublishedLessonsScreen';
const lesson = (id: string, title: string) => ({ deploymentId: id, title, publisherName: 'Instructor', publisherEmail: '', organizationId: '', visibility: 'invite_only', versionLabel: '1.0', publishedAt: 100 });
beforeEach(() => { mocks.lessons.mockReset(); mocks.invalidate.mockReset(); });
test('search reaches lessons beyond the first page and refresh requests fresh data', async () => {
  mocks.lessons.mockResolvedValueOnce({ lessons: [lesson('first', 'First lesson')], nextCursor: 'next' })
    .mockResolvedValueOnce({ lessons: [lesson('second', 'River lesson')], nextCursor: null })
    .mockResolvedValueOnce({ lessons: [lesson('second', 'Updated river lesson')], nextCursor: null });
  render(<PlatformPublishedLessonsScreen />);
  expect(await screen.findByRole('heading', { name: 'First lesson' })).toBeInTheDocument();
  expect(mocks.lessons).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByPlaceholderText('Search title or publisher'), { target: { value: 'river' } });
  expect(await screen.findByRole('heading', { name: 'River lesson' })).toBeInTheDocument();
  expect(mocks.lessons).toHaveBeenNthCalledWith(2, 'next');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh lessons' }));
  expect(await screen.findByRole('heading', { name: 'Updated river lesson' })).toBeInTheDocument();
  expect(mocks.lessons).toHaveBeenLastCalledWith(undefined, true);
});
test('failed pagination preserves the first page and allows retry', async () => {
  mocks.lessons.mockResolvedValueOnce({ lessons: [lesson('first', 'First lesson')], nextCursor: 'next' })
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce({ lessons: [lesson('second', 'Second lesson')], nextCursor: null });
  render(<PlatformPublishedLessonsScreen />);
  await screen.findByRole('heading', { name: 'First lesson' });
  fireEvent.click(screen.getByRole('button', { name: 'Load more lessons' }));
  await screen.findByText('Connection failed');
  expect(screen.getByRole('heading', { name: 'First lesson' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load more lessons' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Second lesson' })).toBeInTheDocument());
});
