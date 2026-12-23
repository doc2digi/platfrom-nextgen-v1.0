import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { PublicLessonLibraryScreen } from '../PublicLessonLibraryScreen';

const list = vi.hoisted(() => vi.fn());
vi.mock('../../../../../../packages/infrastructure/src/client/publicLessonService', () => ({ listPublicLessons: list }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));

test('guests can browse, search and open public lessons', async () => {
  const first = { id: 'oceans', title: 'Understanding oceans', description: 'Ocean science', author: 'Teacher', durationSeconds: 180, thumbnailUrl: '' };
  list.mockResolvedValueOnce({ lessons: [first], next: 'oceans' })
    .mockResolvedValueOnce({ lessons: [{ ...first, id: 'space', title: 'Space science' }], next: null });
  const user = userEvent.setup();
  render(<PublicLessonLibraryScreen/>);
  expect(await screen.findByRole('link', { name: 'Start Understanding oceans' })).toHaveAttribute('href', '/embed/oceans');
  await user.click(screen.getByRole('button', { name: 'Load more video lessons' }));
  expect(await screen.findByRole('link', { name: 'Start Space science' })).toHaveAttribute('href', '/embed/space');
  expect(list).toHaveBeenLastCalledWith('oceans');
  await user.type(screen.getByRole('searchbox'), 'space');
  expect(screen.queryByRole('link', { name: 'Start Understanding oceans' })).toBeNull();
});
