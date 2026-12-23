import { FieldPath } from 'firebase-admin/firestore';
import { adminFirestore } from './firebaseRuntime';
import { timeStage } from './requestTiming';

export const PLATFORM_LESSON_FIELDS = ['exampleLearnerUid', 'ownerUid', 'orgId', 'createdAt', 'learnerVisibility', 'demo.enabled', 'demo.landingOrder', 'demo.description', 'manifest.project.title', 'manifest.project.versionLabel', 'manifest.media.duration', 'manifest.certification.enabled', 'manifest.playback.sequentialViewing', 'projectSnapshot.aiTutorEnabled', 'projectSnapshot.publishing.learnerExperience.showAskAI'];

export type LessonCursor = { createdAt: number; id: string };
export function decodeLessonCursor(value: unknown): LessonCursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 500) throw new Error('INVALID_LESSON_CURSOR');
  try {
    const cursor = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Number.isFinite(cursor.createdAt) || typeof cursor.id !== 'string' || !/^[\w-]{1,150}$/.test(cursor.id)) throw new Error();
    return { createdAt: cursor.createdAt, id: cursor.id };
  } catch { throw new Error('INVALID_LESSON_CURSOR'); }
}

export async function platformLessonSummaries(cursor?: LessonCursor) {
  const pageSize = 50;
  let query = adminFirestore.collection('publishedVideoDeployments')
    .where('status', '==', 'published').orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc')
    .select(...PLATFORM_LESSON_FIELDS);
  if (cursor) query = query.startAfter(cursor.createdAt, cursor.id);
  const snapshot = await timeStage('lesson_summaries', () => query.limit(pageSize + 1).get());
  const docs = snapshot.docs.slice(0, pageSize);
  const publisherIds = [...new Set(docs.map(doc => String(doc.data().ownerUid || '')).filter(Boolean))];
  const publishers = await timeStage('lesson_publishers', () => publisherIds.length
    ? adminFirestore.getAll(...publisherIds.map(id => adminFirestore.collection('users').doc(id)), { fieldMask: ['displayName', 'email'] })
    : Promise.resolve([]));
  const byId = new Map(publishers.map(doc => [doc.id, doc.data() || {}]));
  const lessons = docs.filter(doc => !doc.data().exampleLearnerUid).map(doc => {
    const data = doc.data();
    const publisher = byId.get(String(data.ownerUid)) || {};
    return {
      deploymentId: doc.id,
      duration: Number(data.manifest?.media?.duration || 0),
      assessmentEnabled: Boolean(data.manifest?.certification?.enabled),
      noSkipEnabled: Boolean(data.manifest?.playback?.sequentialViewing),
      aiHelpEnabled: data.projectSnapshot?.publishing?.learnerExperience?.showAskAI ?? Boolean(data.projectSnapshot?.aiTutorEnabled),
      title: String(data.manifest?.project?.title || 'Untitled lesson'),
      versionLabel: String(data.manifest?.project?.versionLabel || '1.0'),
      publisherName: String(publisher.displayName || publisher.email || data.ownerUid || 'Unknown publisher'),
      publisherEmail: String(publisher.email || ''),
      organizationId: String(data.orgId || ''),
      visibility: String(data.learnerVisibility || 'invite_only'),
      publishedAt: Number(data.createdAt || 0),
      demo: data.demo?.enabled ? { enabled: true, landingOrder: Number(data.demo.landingOrder || 999), description: String(data.demo.description || '') } : { enabled: false },
    };
  });
  const last = docs.at(-1);
  const nextCursor = snapshot.docs.length > pageSize && last
    ? Buffer.from(JSON.stringify({ createdAt: Number(last.data().createdAt), id: last.id })).toString('base64url') : null;
  return { lessons, nextCursor };
}
