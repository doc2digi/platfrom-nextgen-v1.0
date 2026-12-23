import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AcademyCourseLibrary } from './AcademyCourseLibrary';

const state = vi.hoisted(() => ({
  user: { uid: 'learner', getIdToken: vi.fn(async () => 'membership-token') },
  role: 'organization_learner',
}));
vi.mock('../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({
  useAuth: () => ({ user: state.user, accountAccess: { role: state.role, orgId: 'school', permissions: { canUseLearnerMode: true } } }),
}));
vi.mock('./AcademyCourseCatalogue', () => ({
  AcademyCourseCatalogue: ({ discovery }: { discovery: React.ReactNode }) => <>{discovery}<h2>Python courses</h2></>,
}));
afterEach(() => vi.unstubAllGlobals());

test('switches between public and authenticated organization course libraries', async () => {
  const fetch = vi.fn(async (url: string, _options?: RequestInit) => ({ ok: true, json: async () => ({
    courses: [{ id: 'course', authorId: 'teacher', title: url.endsWith('/organization') ? 'School course' : 'Public course',
      description: '', subject: '', grade: '', language: '' }],
  }) }));
  vi.stubGlobal('fetch', fetch);
  render(<AcademyCourseLibrary/>);
  expect(await screen.findByRole('heading', { name: 'Public course' })).toBeVisible();
  expect(fetch.mock.calls[0][1]).toMatchObject({ headers: undefined });
  fireEvent.click(screen.getByRole('button', { name: 'Organization courses' }));
  expect(await screen.findByRole('heading', { name: 'School course' })).toBeVisible();
  expect(fetch.mock.lastCall?.[1]).toMatchObject({ headers: { Authorization: 'Bearer membership-token' } });
  expect(screen.getByRole('link', { name: 'Open course' })).toHaveAttribute('href', '/app/course?library=organization&author=teacher&course=course');
  expect(screen.queryByRole('heading', { name: 'Python courses' })).toBeNull();
});
