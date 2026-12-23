import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { buildAccountAccess, type AccountRole } from '../../../../../../packages/domain/src/auth/accountAccess';
const mocks = vi.hoisted(() => ({ role: 'individual_creator' as AccountRole, route: '/app/home', navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ accountAccess: buildAccountAccess({ role: mocks.role, orgId: mocks.role.startsWith('organization_') ? 'org' : undefined }), persona: 'educator', displayName: 'Creator', email: 'creator@example.com', signOut: vi.fn() }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ route: mocks.route, navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/organizationService', () => ({ OrganizationService: { getCurrentOrganization: async () => ({ name: 'Workspace' }) } }));
import { RoleSidebar } from '../RoleSidebar';
import { AuthHeader } from '../AuthHeader';
import { CreatorTabBar } from '../CreatorTabBar';
beforeEach(() => { vi.clearAllMocks(); mocks.role = 'individual_creator'; mocks.route = '/app/home'; });

test('collapsed profile shows only the avatar and keeps account actions available', async () => {
  mocks.role = 'individual_learner';
  const user = userEvent.setup();
  render(<RoleSidebar />);
  const profile = screen.getByRole('button', { name: 'User account menu' });
  expect(profile.querySelector('.auth-header__profile-copy')).not.toBeNull();
  await user.click(screen.getByRole('button', { name: 'Hide navigation menu' }));
  expect(profile.querySelector('.auth-header__profile-copy')).toBeNull();
  expect(profile.querySelector('.auth-header__profile-chevron')).toBeNull();
  expect(profile).toHaveTextContent('C');
  expect(profile).toHaveStyle({ justifyContent: 'center', minHeight: '44px' });
  await user.click(profile);
  expect(screen.getByRole('menu')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'My Profile' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/app/account');
  await user.click(screen.getByRole('button', { name: 'Show navigation menu' }));
  expect(profile.querySelector('.auth-header__profile-copy')).toHaveTextContent('Creator');
  expect(profile.querySelector('.auth-header__profile-chevron')).not.toBeNull();
});
test.each([['individual_creator', '/app/learn'], ['organization_creator', '/app/org/learn']] as const)('%s has My learning in desktop sidebar and mobile menu', async (role, path) => {
  mocks.role = role;
  const sidebar = render(<RoleSidebar />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'My learning' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
  sidebar.unmount(); mocks.navigate.mockClear();
  render(<AuthHeader />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Toggle navigation menu' }));
  await userEvent.setup().click(screen.getByRole('button', { name: 'My learning' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
  expect(screen.queryByRole('button', { name: 'My learning' })).not.toBeInTheDocument();
});
test('creator tab bar exposes My learning and highlights an open lesson', async () => {
  mocks.route = '/app/learn/lesson';
  render(<CreatorTabBar />);
  const link = screen.getByRole('button', { name: 'My learning' });
  expect(link).toHaveClass('is-active');
  await userEvent.setup().click(link);
  expect(mocks.navigate).toHaveBeenCalledWith('/app/learn');
});

test.each([['individual_creator', '/app/assessments'], ['organization_creator', '/app/org/assessments'], ['organization_admin', '/app/org/assessments']] as const)('%s exposes assessment reporting in desktop and mobile navigation', async (role, path) => {
  mocks.role = role;
  const sidebar = render(<RoleSidebar />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Assessments' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
  sidebar.unmount(); mocks.navigate.mockClear();
  render(<AuthHeader />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Toggle navigation menu' }));
  await userEvent.setup().click(screen.getByRole('button', { name: 'Assessments' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
});

test.each([['individual_creator', '/app/published-lessons'], ['organization_creator', '/app/org/published-lessons'], ['organization_admin', '/app/org/published-lessons']] as const)('%s exposes published lessons in desktop and mobile navigation', async (role, path) => {
  mocks.role = role;
  const sidebar = render(<RoleSidebar />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Published Lessons' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
  sidebar.unmount(); mocks.navigate.mockClear();
  render(<AuthHeader />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Toggle navigation menu' }));
  await userEvent.setup().click(screen.getByRole('button', { name: 'Published Lessons' }));
  expect(mocks.navigate).toHaveBeenCalledWith(path);
});

test('mobile drawer expands after desktop collapse and restores scrolling on Escape', async () => {
  const user = userEvent.setup();
  render(<RoleSidebar />);
  await user.click(screen.getByRole('button', { name: 'Hide navigation menu' }));
  const toggle = screen.getByRole('button', { name: 'Toggle navigation menu' });
  await user.click(toggle);
  expect(screen.getByRole('dialog', { name: 'Workspace navigation' })).toHaveClass('w-[260px]');
  expect(screen.getByRole('button', { name: 'My learning' })).toHaveTextContent('My learning');
  expect(document.body.style.overflow).toBe('hidden');
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.body.style.overflow).toBe('');
  expect(toggle).toHaveFocus();
});

test('selecting a page closes the mobile drawer', async () => {
  const user = userEvent.setup();
  render(<RoleSidebar />);
  await user.click(screen.getByRole('button', { name: 'Toggle navigation menu' }));
  await user.click(screen.getByRole('button', { name: 'My learning' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/app/learn');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Toggle navigation menu' })).toHaveAttribute('aria-expanded', 'false');
});

test.each([['sidebar',RoleSidebar],['header',AuthHeader]] as const)('platform %s opens submenus and closes mobile navigation after selection',async(_name,Component)=>{
  mocks.role='platform_admin';mocks.route='/app/projects';
  const user=userEvent.setup();
  render(<Component/>);
  await user.click(screen.getByRole('button',{name:'Toggle navigation menu'}));
  expect(screen.getByRole('button',{name:'Content & lessons'})).toHaveAttribute('aria-expanded','true');
  expect(screen.getByRole('button',{name:'My lessons'})).toHaveAttribute('aria-current','page');
  await user.click(screen.getByRole('button',{name:'Billing & payments'}));
  await user.click(screen.getByRole('button',{name:'Payment credentials'}));
  expect(mocks.navigate).toHaveBeenCalledWith('/admin/platform/payments/settings');
  expect(screen.getByRole('button',{name:'Toggle navigation menu'})).toHaveAttribute('aria-expanded','false');
});
