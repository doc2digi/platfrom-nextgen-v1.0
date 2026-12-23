import type { AuthenticatedUser } from './rbacMiddleware';
import { assertTenantActive } from './accountStatus';
import { getActiveOrganizationMembership } from './organizationAccess';

export async function assertCanSharePublishedLesson(actor: AuthenticatedUser, lesson: { ownerUid: string; orgId?: string; status?: string }, { allowArchived = false }: { allowArchived?: boolean } = {}) {
  const fail = (message: string, status = 403): never => { throw Object.assign(new Error(message), { status }); };
  if (lesson.status !== 'published' && !(allowArchived && lesson.status === 'archived')) fail('This lesson is no longer published.', 409);
  if (!['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin'].includes(actor.role)) fail('You cannot share this lesson.');
  if (lesson.orgId) await assertTenantActive(lesson.orgId);
  if (actor.role === 'platform_admin') return;
  if (!lesson.orgId) {
    if (actor.role !== 'individual_creator' || lesson.ownerUid !== actor.uid) fail('You cannot share this lesson.');
    return;
  }
  if (!['organization_creator', 'organization_admin'].includes(actor.role) || actor.orgId !== lesson.orgId) fail('This lesson belongs to another organization.');
  const membership = await getActiveOrganizationMembership(lesson.orgId, actor);
  if (!membership || !['organization_creator', 'organization_admin'].includes(membership.role)) fail('Organization access is required.');
  if (membership.role !== 'organization_admin' && lesson.ownerUid !== actor.uid) fail('Only the creator or organization admin can share this lesson.');
}
