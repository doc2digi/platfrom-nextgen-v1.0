import { createHash } from 'node:crypto';
import { adminFirestore } from './firebaseRuntime';
import { assignmentId, LESSON_ASSIGNMENTS } from './lessonAssignments';

export type ExampleAudience = 'creator' | 'learner';
export const exampleAudience = (meta?: { audience?: string }): ExampleAudience => meta?.audience === 'learner' ? 'learner' : 'creator';
export const exampleCopyId = (uid: string, sourceId: string) => `example_${createHash('sha256').update(JSON.stringify([uid, sourceId])).digest('hex')}`;

export async function publishedExampleForProject(projectId: string) {
  const publications = await adminFirestore.collection('publishedVideoDeployments').where('projectId', '==', projectId).where('status', '==', 'published').get();
  const latest = publications.docs.filter(doc => !doc.data().exampleLearnerUid).sort((a, b) => Number(b.data().createdAt || 0) - Number(a.data().createdAt || 0))[0];
  if (!latest) throw new Error('Publish this lesson before adding it to the learner example set.');
  const owner = (await adminFirestore.collection('users').doc(String(latest.data().ownerUid)).get()).data();
  if (owner?.accountRole !== 'platform_admin') throw new Error('Learner examples must be published by a platform admin.');
  return latest.id;
}

/** New accounts opt in at creation; provision once after their final onboarding role is known. */
export async function provisionExampleLessons(uid: string, { refreshLearnerExamples = false } = {}) {
  const profileRef = adminFirestore.collection('users').doc(uid);
  const profile = (await profileRef.get()).data();
  if (!profile?.onboardingCompleted || profile.pendingMembership || profile.accessStatus === 'suspended') return;
  const role = String(profile.accountRole || '');
  const audience: ExampleAudience | undefined = role.endsWith('_learner') || role === 'individual_creator' && profile.persona === 'student' ? 'learner'
    : ['individual_creator', 'organization_creator', 'organization_admin'].includes(role) ? 'creator' : undefined;
  if (!audience) return;
  const refresh = refreshLearnerExamples && audience === 'learner';
  if (!refresh && profile.exampleLessonsProvisioning !== 'pending') return;
  const catalog = await adminFirestore.collection('projectTemplates').get();
  const examples = [] as Array<{ id: string; source: FirebaseFirestore.DocumentData; deployment?: FirebaseFirestore.DocumentData }>;
  for (const doc of catalog.docs) {
    const source = doc.data();
    if (source.templateMeta?.visibility !== 'platform' || exampleAudience(source.templateMeta) !== audience) continue;
    const ownerId = String(source.creatorId || '');
    if (!ownerId) continue;
    const owner = (await adminFirestore.collection('users').doc(ownerId).get()).data();
    if (owner?.accountRole !== 'platform_admin') continue;
    if (audience === 'creator') examples.push({ id: doc.id, source });
    else if (source.templateMeta?.deploymentId) {
      const publication = (await adminFirestore.collection('publishedVideoDeployments').doc(source.templateMeta.deploymentId).get()).data();
      if (publication?.status === 'published' && publication.ownerUid === ownerId) examples.push({ id: doc.id, source, deployment: publication });
    }
  }
  // Keep the transaction bounded: one marker and at most two writes per lesson.
  if (examples.length > 200) throw new Error('The example lesson set exceeds the account provisioning limit.');
  await adminFirestore.runTransaction(async transaction => {
    const current = (await transaction.get(profileRef)).data();
    if (!current || (!refresh && current.exampleLessonsProvisioning !== 'pending')) return;
    if (!current.onboardingCompleted || current.pendingMembership || current.accessStatus === 'suspended') return;
    if (current.accountRole !== profile.accountRole || current.persona !== profile.persona || current.orgId !== profile.orgId) throw new Error('Account role changed. Retry loading your lessons.');
    const existing = new Set<string>();
    if (refresh) {
      const copies = await transaction.get(adminFirestore.collection('publishedVideoDeployments').where('exampleLearnerUid', '==', uid).select('exampleLearnerUid'));
      for (const copy of copies.docs) existing.add(copy.id);
    }
    const now = Date.now();
    for (const example of examples) {
      const id = exampleCopyId(uid, example.id);
      if (existing.has(id)) continue;
      if (audience === 'creator') {
        const contentFields = ['title', 'description', 'longDescription', 'videoUrl', 'videoType', 'thumbnailUrl', 'aspectRatio', 'duration', 'playbackRestrictions', 'aiTutorEnabled', 'publishing', 'interactions', 'bookmarks', 'transcript', 'notes', 'personaTag'];
        const content = Object.fromEntries(contentFields.filter(key => example.source[key] !== undefined).map(key => [key, example.source[key]]));
        transaction.create(adminFirestore.collection('projects').doc(id), { ...content, id, creatorId: uid, creatorEmail: profile.email || '', createdTimestamp: now, updatedTimestamp: now });
      } else {
        const { orgId: _org, demo: _demo, ...deployment } = example.deployment!;
        transaction.create(adminFirestore.collection('publishedVideoDeployments').doc(id), { ...deployment, id, learnerVisibility: 'invite_only', exampleLearnerUid: uid, createdAt: now, updatedAt: now });
        transaction.create(adminFirestore.collection(LESSON_ASSIGNMENTS).doc(assignmentId(id, uid)), { deploymentId: id, learnerUid: uid, learnerEmail: profile.email || '', status: 'active', exampleLesson: true, assignedByUid: deployment.ownerUid, assignedByName: 'VLearn example lessons', assignedAt: now });
      }
    }
    if (current.exampleLessonsProvisioning === 'pending') {
      transaction.update(profileRef, { exampleLessonsProvisioning: 'complete', exampleLessonsAudience: audience, exampleLessonsCopiedAt: now });
    }
  });
  if (refresh) return new Set(examples.map(example => exampleCopyId(uid, example.id)));
}
