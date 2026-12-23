import { describe, expect, it } from 'vitest';
import { canPublishRestrictedOrganizationDelivery } from '../access';

describe('restricted publication access', () => {
  const base = { accountScope: 'organization', deliveryMode: 'embed' as const };

  it('allows an active organization creator', () => {
    expect(canPublishRestrictedOrganizationDelivery({ ...base, membershipRole: 'organization_creator', membershipStatus: 'active' })).toBe(true);
  });

  it('allows an active organization administrator', () => {
    expect(canPublishRestrictedOrganizationDelivery({ ...base, membershipRole: 'organization_admin', membershipStatus: 'active' })).toBe(true);
  });

  it.each([
    ['organization learner', { membershipRole: 'organization_learner' }],
    ['individual creator', { accountScope: 'individual', accountRole: 'individual_creator' }],
    ['suspended creator', { membershipRole: 'organization_creator', membershipStatus: 'suspended' }],
  ])('rejects %s', (_label, input) => {
    expect(canPublishRestrictedOrganizationDelivery({ ...base, ...input })).toBe(false);
  });

  it('does not restrict ordinary share links', () => {
    expect(canPublishRestrictedOrganizationDelivery({ ...base, deliveryMode: 'share-link', membershipRole: 'organization_learner' })).toBe(true);
  });
});
