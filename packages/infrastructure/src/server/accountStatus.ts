import { adminFirestore } from './firebaseRuntime';
import { AccessProtectionError } from './accessProtection';

export class AccountAccessError extends AccessProtectionError {
  constructor(message: string) { super(403, message); }
}

export async function assertTenantActive(orgId: string) {
  const control = await adminFirestore.collection('platformTenantControls').doc(orgId).get();
  if (control.data()?.status === 'suspended') throw new AccountAccessError('TENANT_SUSPENDED');
}

/** Read current persisted status, never the status in an already issued token. */
export async function assertAccountActive(uid: string, profile?: Record<string, any>) {
  const current = profile ?? (await adminFirestore.collection('users').doc(uid).get()).data();
  if (current?.accessStatus === 'suspended') throw new AccountAccessError('ACCOUNT_SUSPENDED');
  if (current?.accountScope === 'organization' && typeof current.orgId === 'string' && current.orgId) {
    const [, access] = await Promise.all([
      assertTenantActive(current.orgId),
      adminFirestore.collection('organizations').doc(current.orgId).collection('memberAccess').doc(uid).get(),
    ]);
    if (['suspended', 'revoked'].includes(access.data()?.status)) throw new AccountAccessError('ORGANIZATION_ACCESS_SUSPENDED');
  }
}
