import { describe, expect, it } from 'vitest';
import { buildAccountAccess } from '../accountAccess';

describe('organization creator access contract', () => {
  const access = buildAccountAccess({ role: 'organization_creator', orgId: 'org-test' });

  it('resolves to the organization creator scope', () => {
    expect(access.scope).toBe('organization');
    expect(access.effectiveRole).toBe('organization_creator');
    expect(access.orgId).toBe('org-test');
  });

  it('allows lesson production and learner operations', () => {
    expect(access.permissions).toMatchObject({
      canCreateLessons: true,
      canEditLessons: true,
      canPublishLessons: true,
      canDeleteLessons: true,
      canInviteLearners: true,
      canViewAnalytics: true,
      canSupportLearners: true,
      canUseLearnerMode: true,
    });
  });

  it('does not grant organization, platform, or billing administration', () => {
    expect(access.permissions).toMatchObject({
      canManageOrganization: false,
      canManagePlatform: false,
      canManageBilling: false,
    });
  });
});

describe('organization role separation', () => {
  it('does not grant creator capabilities to an organization learner', () => {
    const access = buildAccountAccess({ role: 'organization_learner', orgId: 'org-test' });

    expect(access.effectiveRole).toBe('organization_learner');
    expect(access.permissions.canCreateLessons).toBe(false);
    expect(access.permissions.canEditLessons).toBe(false);
    expect(access.permissions.canPublishLessons).toBe(false);
    expect(access.permissions.canInviteLearners).toBe(false);
    expect(access.permissions.canViewAnalytics).toBe(false);
  });

  it('does not grant creator capabilities to organization support', () => {
    const access = buildAccountAccess({ role: 'organization_support', orgId: 'org-test' });

    expect(access.effectiveRole).toBe('organization_support');
    expect(access.permissions.canCreateLessons).toBe(false);
    expect(access.permissions.canEditLessons).toBe(false);
    expect(access.permissions.canPublishLessons).toBe(false);
    expect(access.permissions.canInviteLearners).toBe(false);
    expect(access.permissions.canSupportLearners).toBe(true);
  });
});
