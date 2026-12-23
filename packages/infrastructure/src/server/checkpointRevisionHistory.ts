import { adminFirestore } from './firebaseRuntime';
import { hasDirectLessonAssignment } from './lessonAssignments';
import { assertTenantActive } from './accountStatus';
import { checkpointRevision } from '../../../domain/src/project/checkpointRevision';
import type { AuthenticatedUser } from './rbacMiddleware';

export async function checkpointRevisionHistory(actor: AuthenticatedUser, deploymentId: string, events: { interactionId: string; recordedAt?: number; event: string }[], eventSessions: Map<string, string>) {
  const [publication, sessions, attempts] = await Promise.all([
    adminFirestore.collection('publishedVideoDeployments').doc(deploymentId).get(),
    adminFirestore.collection('publishedVideoLearnerSessions').where('learnerId', '==', actor.uid).where('deploymentId', '==', deploymentId).select('sessionId', 'learnerId', 'deploymentId', 'inviteId', 'assignmentId', 'evidence.furthestWatchedTime').get(),
    adminFirestore.collection('publishedVideoLearnerAttempts').where('learnerId', '==', actor.uid).where('deploymentId', '==', deploymentId).select('sessionId', 'interactionId', 'completed', 'response.textAnswer', 'response.selectedOptionId', 'response.selectedOptionIds', 'response.booleanAnswer', 'recordedAt').get(),
  ]);
  const deployment = publication.data();
  if (!deployment || deployment.status !== 'published') return events;
  if (deployment.orgId) await assertTenantActive(deployment.orgId);
  const assigned = await hasDirectLessonAssignment(actor.uid, deploymentId);
  const allowed = new Map<string, FirebaseFirestore.DocumentData>();
  await Promise.all(sessions.docs.map(async document => {
    const session = document.data();
    if (session.learnerId !== actor.uid || session.deploymentId !== deploymentId) return;
    if (session.assignmentId && !assigned) return;
    if (!assigned) {
      if (session.inviteId) {
        const invite = (await adminFirestore.collection('publishedVideoInvites').doc(session.inviteId).get()).data();
        if (!invite || invite.status !== 'redeemed' || invite.learnerUid !== actor.uid || invite.deploymentId !== deploymentId) return;
      } else if (deployment.learnerVisibility !== 'free_platform' && !(deployment.learnerVisibility === 'organization' && actor.orgId && actor.orgId === deployment.orgId)) return;
    }
    allowed.set(String(session.sessionId || document.id), session);
  }));
  // Use only this publication's frozen interactions, never a newer editable draft
  // and never the separate certification question bank or its private answer key.
  const checkpoints = new Map<string, Record<string, any>>();
  for (const interaction of deployment.manifest?.interactions || []) if (interaction?.payload) checkpoints.set(interaction.id, interaction.payload);
  for (const interaction of deployment.projectSnapshot?.interactions || []) if (!checkpoints.has(interaction.id)) checkpoints.set(interaction.id, interaction);
  const recordedAttempts = attempts.docs.map(document => document.data()).filter(attempt => allowed.has(String(attempt.sessionId)));
  return events.map((event: any) => {
    const interaction = checkpoints.get(event.interactionId);
    const sessionId = eventSessions.get(event.id) || (allowed.size === 1 ? allowed.keys().next().value : undefined);
    const session = sessionId ? allowed.get(sessionId) : undefined;
    if (!session || !interaction) return event;
    const matching = recordedAttempts.find(attempt => attempt.sessionId === sessionId && attempt.interactionId === event.interactionId && Number(attempt.recordedAt) === Number(event.recordedAt));
    const completed = event.event === 'completed' || recordedAttempts.some(attempt => attempt.sessionId === sessionId && attempt.interactionId === event.interactionId && attempt.completed);
    const response = matching?.completed && matching.response && typeof matching.response === 'object' ? matching.response : null;
    return { ...event, revision: checkpointRevision(interaction, completed, response, Number(session.evidence?.furthestWatchedTime) || 0) };
  });
}
