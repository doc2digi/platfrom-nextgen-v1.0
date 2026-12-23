import { adminFirestore } from './firebaseRuntime';

/** Delete records belonging to one published version, never its source project. */
export async function deleteWhere(collection: string, field: string, value: string) {
  const snapshot = await adminFirestore.collection(collection).where(field, '==', value).get();
  for (let index = 0; index < snapshot.docs.length; index += 100) {
    await Promise.all(snapshot.docs.slice(index, index + 100).map(document => document.ref.delete()));
  }
  return snapshot.size;
}

export async function deletePublishedLessonRecords(deploymentId: string) {
  const collections = ['lessonAssignments', 'publishedVideoInvites', 'publishedVideoInviteActivities', 'publishedVideoLearnerSessions', 'publishedVideoLearnerAttempts', 'publishedVideoGuestSessions', 'publishedVideoInteractionEvents', 'publishedVideoAccessChallenges', 'certificationAssessmentAttempts', 'certificationAssessmentAttemptLocks', 'issuedCertificates', 'lessonSessionLocks', 'platformDemoLessons'];
  let count = 0;
  for (const collection of collections) count += await deleteWhere(collection, 'deploymentId', deploymentId);
  return count;
}
