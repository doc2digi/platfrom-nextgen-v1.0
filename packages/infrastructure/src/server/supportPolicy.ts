import type { AuthenticatedUser } from './rbacMiddleware';
import type { SupportTicket } from '../../../domain/src/admin/types';

export function supportQueue(actor: AuthenticatedUser, issue: 'system' | 'lesson', creatorUid?: string) {
  if (actor.role === 'organization_learner') return issue === 'lesson' ? `creator:${creatorUid}` : `organization_support:${actor.orgId}`;
  if (actor.role === 'individual_learner' && issue === 'lesson') return `creator:${creatorUid}`;
  if (actor.role === 'organization_creator') return `organization_admin:${actor.orgId}`;
  return 'platform_support';
}
export function handlerQueues(actor: AuthenticatedUser): string[] {
  if (actor.role === 'platform_support' || actor.role === 'platform_admin') return ['platform_support'];
  if (actor.role === 'organization_support') return [`organization_support:${actor.orgId}`];
  if (actor.role === 'organization_admin') return [`organization_admin:${actor.orgId}`, `organization_support:${actor.orgId}`, `creator:${actor.uid}`];
  if (actor.role.endsWith('_creator')) return [`creator:${actor.uid}`];
  return [];
}
export const canHandleTicket = (actor: AuthenticatedUser, ticket: SupportTicket) => handlerQueues(actor).includes(ticket.queueKey || '') && (!ticket.queueKey?.startsWith('creator:') || (ticket.orgId || '') === (actor.role.startsWith('organization_') ? actor.orgId || '' : ''));
export const canReadTicket = (actor: AuthenticatedUser, ticket: SupportTicket) => ticket.userId === actor.uid || canHandleTicket(actor, ticket);
export function assertTicketLock(actor: AuthenticatedUser, ticket: SupportTicket, now = Date.now()) {
  if (!canHandleTicket(actor, ticket)) throw Object.assign(new Error('You cannot handle this ticket.'), { status: 403 });
  if (!ticket.lock || ticket.lock.uid !== actor.uid || ticket.lock.expiresAt <= now) throw Object.assign(new Error('Claim this ticket before working on it.'), { status: 409 });
}
