import { ACCOUNT_ROLES, buildAccountAccess, type AccountAccess, type AccountRole } from '../../packages/domain/src/auth/accountAccess';

export { ACCOUNT_ROLES };
export function academyAccess(role: AccountRole, orgId?: string): AccountAccess | null {
  if (!ACCOUNT_ROLES.includes(role) || (role.startsWith('organization_') && !orgId)) return null;
  return buildAccountAccess({ role, orgId: role.startsWith('organization_') ? orgId : undefined });
}

export function canAssignAcademyRole(actor: { uid: string; role: AccountRole; orgId?: string },
  target: { uid: string; role: AccountRole; orgId?: string }, role: AccountRole, orgId?: string) {
  if (actor.uid === target.uid || !academyAccess(role, orgId)) return false;
  if (actor.role === 'platform_admin') return true;
  return actor.role === 'organization_admin' && Boolean(actor.orgId) && target.orgId === actor.orgId &&
    target.role.startsWith('organization_') && role.startsWith('organization_') && orgId === actor.orgId;
}
