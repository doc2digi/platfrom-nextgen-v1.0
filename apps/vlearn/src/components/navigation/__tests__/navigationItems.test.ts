import { expect, test } from 'vitest';
import { buildAccountAccess, type AccountRole } from '../../../../../../packages/domain/src/auth/accountAccess';
import { getWorkspaceNavigationItems, getGroupedWorkspaceNavigationItems, getWorkspaceNavigationSection } from '../navigationItems';

test.each<[AccountRole, string]>([['individual_learner', '/app/learning-activity'], ['organization_learner', '/app/org/learning-activity'], ['individual_creator', '/app/learning-activity'], ['organization_creator', '/app/org/learning-activity']])('%s has My learning activity in navigation without duplicate profile-menu destinations', (role, route) => {
  const items = getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'org' : undefined }));
  expect(items).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'My learning activity', route })]));
  expect(items.some(item => ['Subscription & Credits', 'Help & Support', 'Profile & settings'].includes(item.label))).toBe(false);
});

test.each<[AccountRole, string]>([['individual_creator', '/app/assessments'], ['organization_creator', '/app/org/assessments'], ['organization_admin', '/app/org/assessments'], ['platform_admin', '/admin/platform/assessments']])('%s can navigate to scoped assessments', (role, route) => {
  expect(getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'org' : undefined }))).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Assessments', route })]));
});
test.each<AccountRole>(['individual_learner', 'organization_learner', 'organization_support', 'platform_support'])('%s has no assessment reporting link', role => {
  expect(getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: 'org' })).some(item => item.label === 'Assessments')).toBe(false);
});

test.each<[AccountRole, string]>([['individual_creator', '/app/learn'], ['organization_creator', '/app/org/learn']])('%s desktop and mobile workspace menu includes My learning', (role, route) => {
  expect(getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'org' : undefined }))).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'My learning', route })]));
});

test.each<AccountRole>(['individual_creator', 'organization_creator'])('%s omits account, billing, support, and lab links from workspace navigation', role => {
  const items = getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: role === 'organization_creator' ? 'org' : undefined }));
  const routes = items.map(item => item.route);
  for (const route of ['/app/account', '/app/account/billing', '/app/support', '/app/org/support']) {
    expect(routes).not.toContain(route);
  }
});

test.each<[AccountRole, string]>([
  ['organization_creator', '/app/org/home'],
  ['organization_learner', '/app/org/learn'],
  ['organization_support', '/app/org/support'],
  ['organization_admin', '/app/org/admin'],
])('%s navigation uses organization destinations', (role, landing) => {
  const items = getWorkspaceNavigationItems(buildAccountAccess({ role, orgId: 'org' }));
  expect(items[0].route).toBe(landing);
  expect(items.map(item => item.route)).not.toEqual(expect.arrayContaining(['/app/home']));
  expect(items.map(item => item.route)).not.toEqual(expect.arrayContaining(['/app/learn']));
  expect(items.map(item => item.route)).not.toEqual(expect.arrayContaining(['/app/support']));
});

test.each<[AccountRole, string]>([
  ['individual_creator', '/app/home'], ['individual_learner', '/app/learn'],
])('%s retains its individual destination', (role, landing) => {
  expect(getWorkspaceNavigationItems(buildAccountAccess({ role }))[0].route).toBe(landing);
});


test.each<AccountRole>(['individual_creator', 'organization_creator', 'individual_learner', 'organization_learner', 'organization_admin', 'platform_admin', 'organization_support', 'platform_support'])('%s omits Python Learning Lab and Coding Workspace from all navigation lists', role => {
  const access = buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'org' : undefined });
  for (const items of [getWorkspaceNavigationItems(access), getGroupedWorkspaceNavigationItems(access)]) {
    expect(items.map(item => item.route)).not.toContain('/app/code');
    expect(items.map(item => item.route)).not.toContain('/app/python-lab');
    expect(items.map(item => item.label)).not.toContain('Python Learning Lab');
    expect(items.map(item => item.label)).not.toContain('Coding Workspace');
  }
});


test.each<AccountRole>(['individual_learner', 'organization_learner', 'individual_creator', 'organization_creator'])('%s groups video mastery with library and activity', role => {
  const items = getGroupedWorkspaceNavigationItems(buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'org' : undefined }));
  const masteryIndex = items.findIndex(item => item.route === '/app/mastery');
  expect(items[masteryIndex].label).toBe('Video Lesson Mastery');
  expect(getWorkspaceNavigationSection(items[masteryIndex])).toBe('Library & activity');
  expect(items[masteryIndex - 1].route).toMatch(/learning-activity$/);
});
