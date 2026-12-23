import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ route: '/admin/platform/users' }));
vi.mock('../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'admin', getIdToken: async () => 'token' }, accountAccess: { role: 'platform_admin', scope: 'platform' } }) }));
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ route: state.route, navigate: vi.fn() }) }));
import { AcademyAccess } from './AcademyAccess';
const records = [
  { uid: 'learner', displayName: 'Learner One', email: 'learner@example.com', role: 'individual_learner', status: 'active' },
  { uid: 'teacher', displayName: 'Teacher One', email: 'teacher@example.com', role: 'individual_creator', status: 'active' },
  { uid: 'org-teacher', displayName: 'Teacher Two', email: 'org@example.com', role: 'organization_creator', orgId: 'school', status: 'active' },
  { uid: 'admin', displayName: 'Admin One', email: 'admin@example.com', role: 'platform_admin', status: 'active' },
];
beforeEach(() => {
  state.route = '/admin/platform/users';
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ users: records, organizations: [{ id: 'school', name: 'School' }], canManage: true, nextCursor: null })));
});
afterEach(() => vi.unstubAllGlobals());
test('navigation opens the organization details page and directory filters use Academy teacher labels', async () => {
  render(<AcademyAccess/>);
  expect(screen.getByRole('link', { name: 'Create organization' })).toHaveAttribute('href', '/admin/platform/organizations/new');
  expect(await screen.findByText('Teacher One')).toBeVisible();
  expect(screen.getByText('Teacher Two')).toBeVisible();
  expect(screen.queryByText('Admin One')).not.toBeInTheDocument();
  expect(screen.queryByText(/creator/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Individual teachers' }));
  expect(screen.getByText('Teacher One')).toBeVisible();
  expect(screen.queryByText('Teacher Two')).not.toBeInTheDocument();
  expect(screen.queryByText('Learner One')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Organization teachers' }));
  expect(screen.getByText('Teacher Two')).toBeVisible();
  expect(screen.queryByText('Teacher One')).not.toBeInTheDocument();
});
test('the directory follows pagination so people beyond the first page are included', async () => {
  const fetch = vi.fn(async (url: string) => Response.json({ users: url.includes('cursor=') ? records.slice(1) : records.slice(0, 1), organizations: [], canManage: true, nextCursor: url.includes('cursor=') ? null : 'learner' }));
  vi.stubGlobal('fetch', fetch);
  render(<AcademyAccess/>);
  expect(await screen.findByText('Teacher One')).toBeVisible();
  expect(screen.getByText('Learner One')).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);
});
test('the dedicated organization route renders details instead of the people table', async () => {
  state.route = '/admin/platform/organizations/new';
  render(<AcademyAccess/>);
  expect(screen.getByLabelText('Contact email *')).toBeVisible();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});
