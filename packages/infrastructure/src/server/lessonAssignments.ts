import { createHash } from 'node:crypto';
import { getActiveOrganizationMembership } from './organizationAccess';
import { adminFirestore } from './firebaseRuntime';
import { assertTenantActive, AccountAccessError } from './accountStatus';

export const LESSON_ASSIGNMENTS = 'lessonAssignments';
export const assignmentId = (deploymentId: string, uid: string) => createHash('sha256').update(JSON.stringify([deploymentId, uid])).digest('hex');

export async function hasDirectLessonAssignment(uid: string, deploymentId: string) {
  const assignment = (await adminFirestore.collection(LESSON_ASSIGNMENTS).doc(assignmentId(deploymentId, uid)).get()).data();
  if (!assignment || assignment.status !== 'active' || assignment.learnerUid !== uid || assignment.deploymentId !== deploymentId) return false;
  const profile = (await adminFirestore.collection('users').doc(uid).get()).data();
  if (!profile || profile.accessStatus === 'suspended' || profile.onboardingCompleted === false) return false;
  if (assignment.exampleLesson === true) {
    const publication = (await adminFirestore.collection('publishedVideoDeployments').doc(deploymentId).get()).data();
    return publication?.exampleLearnerUid === uid && publication.status === 'published';
  }
  if (assignment.orgId) {
    if (profile.accountScope !== 'organization' || profile.orgId !== assignment.orgId) return false;
    try {
      const member = await getActiveOrganizationMembership(assignment.orgId, { uid, email: assignment.learnerEmail || profile.email });
      if (member?.role !== 'organization_learner') return false;
    } catch (error) { if (error instanceof AccountAccessError) return false; throw error; }

    try { await assertTenantActive(assignment.orgId); } catch (error) { if (error instanceof AccountAccessError) return false; throw error; }
    const organization = await adminFirestore.collection('organizations').doc(assignment.orgId).get();
    if (!organization.exists || organization.data()?.archivedAt) return false;
  }
  if (!assignment.orgId && (profile.accountScope === 'organization' || profile.accountScope === 'platform' || !(profile.persona === 'student' || profile.accountRole === 'individual_learner'))) return false;
  return true;
}
