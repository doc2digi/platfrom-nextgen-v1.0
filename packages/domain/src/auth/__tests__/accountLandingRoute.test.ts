import { expect, test } from 'vitest';
import { getAccountLandingRoute, type AccountRole } from '../accountAccess';
test.each<[AccountRole, string]>([
  ['platform_admin', '/admin/platform'], ['organization_admin', '/app/org/admin'],
  ['organization_creator', '/app/org/home'], ['individual_creator', '/app/home'],
  ['organization_learner', '/app/org/learn'], ['individual_learner', '/app/learn'],
  ['platform_support', '/app/support'], ['organization_support', '/app/org/support'],
])('%s lands at %s', (role, destination) => expect(getAccountLandingRoute(role)).toBe(destination));
