import type { AccountRole } from '../auth/accountAccess';

export type LessonTemplateActor = { role: AccountRole; orgId?: string };
export type LessonTemplateScope = { visibility: 'platform' | 'organization'; orgId?: string };

export function canSubmitLessonTemplate(actor: LessonTemplateActor) {
  return actor.role === 'individual_creator' || actor.role === 'platform_admin' ||
    Boolean(actor.orgId && (actor.role === 'organization_creator' || actor.role === 'organization_admin'));
}

export function canManageLessonTemplate(actor: LessonTemplateActor, target: LessonTemplateScope) {
  return target.visibility === 'platform' ? actor.role === 'platform_admin' :
    target.visibility === 'organization' && actor.role === 'organization_admin' && Boolean(actor.orgId && actor.orgId === target.orgId);
}
