import { adminFirestore } from './firebaseRuntime';
import { assertAccountActive, assertTenantActive, AccountAccessError } from './accountStatus';
import type { AccountRole } from '../../../domain/src/auth/accountAccess';

type Principal = { uid?: string; email?: string; orgId?: string };
const organizationRoles = ['organization_admin', 'organization_creator', 'organization_support', 'organization_learner'];

/** Tenant authority requires both server-maintained access and an active roster member. */
export async function getActiveOrganizationMembership(orgId: string, user: Principal) {
  const email = String(user.email || '').trim().toLowerCase();
  if (!user.uid || !email || !orgId) return null;
  await assertAccountActive(user.uid);
  await assertTenantActive(orgId);
  const organizationRef = adminFirestore.collection('organizations').doc(orgId);
  const [organization, access] = await Promise.all([
    organizationRef.get(), organizationRef.collection('memberAccess').doc(user.uid).get(),
  ]);
  if (['suspended', 'revoked'].includes(access.data()?.status)) throw new AccountAccessError('ORGANIZATION_ACCESS_SUSPENDED');
  if (!organization.exists || organization.data()?.archivedAt || access.data()?.status !== 'active' || access.data()?.orgId !== orgId) return null;
  const members = await organizationRef.collection('members').where('email', '==', email).get();
  if (members.docs.some(document => document.data()?.status === 'suspended')) throw new AccountAccessError('ORGANIZATION_ACCESS_SUSPENDED');
  const member = members.docs.find(document => document.data()?.status === 'active' && organizationRoles.includes(document.data()?.role));
  if (!member) return null;
  return { orgId, role: member.data()!.role as AccountRole, memberId: member.id, name: String(organization.data()?.name || 'Organization') };
}

export async function resolveActiveOrganizationMembership(user: Principal) {
  if (!user.uid || !user.email) return null;
  await assertAccountActive(user.uid);
  if (user.orgId) {
    const active = await getActiveOrganizationMembership(user.orgId, user);
    if (active) return active;
  }
  const access = await adminFirestore.collectionGroup('memberAccess').where('uid', '==', user.uid).limit(10).get();
  for (const document of access.docs) {
    const data = document.data();
    if (process.env.COGVERSE_PRODUCT === 'academy' && data.status === 'revoked') continue;
    if (['suspended', 'revoked'].includes(data.status)) throw new AccountAccessError('ORGANIZATION_ACCESS_SUSPENDED');
    if (data.status !== 'active' || typeof data.orgId !== 'string' || data.orgId === user.orgId) continue;
    const active = await getActiveOrganizationMembership(data.orgId, user);
    if (active) return active;
  }
  return null;
}
