import { describe, expect, it } from 'vitest';
import { ACCOUNT_ROLES, buildAccountAccess } from '../../packages/domain/src/auth/accountAccess';
import { academyAccess, canAssignAcademyRole } from './accessPolicy';

describe('Academy uses the exact VLearn role and permission model', () => {
  it.each(ACCOUNT_ROLES)('%s has the same scope and permissions', role => {
    const orgId = role.startsWith('organization_') ? 'school' : undefined;
    expect(academyAccess(role, orgId)).toEqual(buildAccountAccess({ role, orgId }));
  });
  it.each(['organization_admin', 'organization_creator', 'organization_support', 'organization_learner'] as const)('rejects %s without a tenant', role => {
    expect(academyAccess(role)).toBeNull();
  });
  it('requires an explicit known role', () => {
    expect(academyAccess('Teacher' as never)).toBeNull();
  });
  it('prevents self-promotion and grants administration only within its scope', () => {
    const member = { uid: 'member', role: 'organization_learner' as const, orgId: 'school' };
    for (const role of ACCOUNT_ROLES) {
      expect(canAssignAcademyRole({ ...member, role }, member, 'platform_admin')).toBe(false);
      if (!['platform_admin', 'organization_admin'].includes(role))
        expect(canAssignAcademyRole({ uid: 'actor', role, orgId: 'school' }, member, 'organization_creator', 'school')).toBe(false);
    }
    const admin = { uid: 'admin', role: 'organization_admin' as const, orgId: 'school' };
    expect(canAssignAcademyRole(admin, member, 'organization_creator', 'school')).toBe(true);
    expect(canAssignAcademyRole(admin, member, 'platform_admin')).toBe(false);
    expect(canAssignAcademyRole(admin, member, 'organization_admin', 'other-school')).toBe(false);
    expect(canAssignAcademyRole(admin, { ...member, orgId: 'other-school' }, 'organization_learner', 'school')).toBe(false);
    expect(canAssignAcademyRole(admin, { ...member, role: 'platform_admin' }, 'organization_creator', 'school')).toBe(false);
    expect(canAssignAcademyRole({ uid: 'platform', role: 'platform_admin' }, member, 'platform_support')).toBe(true);
  });
});
