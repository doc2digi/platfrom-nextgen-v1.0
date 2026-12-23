import type { PublicationDeliveryMode } from './types';

/** Delivery modes that create a reusable LMS/website player share. */
export function isRestrictedOrganizationDeliveryMode(
  mode: PublicationDeliveryMode,
): boolean {
  return mode === 'scorm12' || mode === 'embed';
}

/** Only an active organization creator or administrator may publish SCORM or iframe players. */
export function canPublishRestrictedOrganizationDelivery(input: {
  accountScope?: string | null;
  accountRole?: string | null;
  membershipRole?: string | null;
  membershipStatus?: string | null;
  deliveryMode: PublicationDeliveryMode;
}): boolean {
  if (!isRestrictedOrganizationDeliveryMode(input.deliveryMode)) return true;

  return input.accountScope === 'organization'
    && ['organization_creator', 'organization_admin'].includes(String(input.membershipRole))
    && input.membershipStatus === 'active';
}
