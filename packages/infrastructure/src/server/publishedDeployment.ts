import type { PublishedDeployment } from '../../../domain/src/deployment';

/** The same sanitized runtime payload for redemption, opening and reloads. */
export function publicDeployment(record: PublishedDeployment & { ownerUid?: string; projectId?: string; certificationAnswerKey?: unknown; exampleLearnerUid?: string }): PublishedDeployment {
  const { ownerUid: _ownerUid, projectId: _projectId, certificationAnswerKey: _certificationAnswerKey, exampleLearnerUid: _exampleLearnerUid, ...deployment } = record;
  const safe = structuredClone(deployment);
  if (safe.projectSnapshot?.publishing?.certification) safe.projectSnapshot.publishing.certification.questions = [];
  const rules = new Map((safe.manifest?.interactions ?? []).map(item => [item.id, item.rule]));
  if (safe.projectSnapshot?.interactions) safe.projectSnapshot.interactions = safe.projectSnapshot.interactions.map(item => {
    const rule = rules.get(item.id);
    return rule ? { ...item, contributesToScore: rule.graded, points: rule.points } : item;
  });
  return safe;
}
