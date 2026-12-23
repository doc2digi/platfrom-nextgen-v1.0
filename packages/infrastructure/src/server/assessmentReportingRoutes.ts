import { FieldPath } from 'firebase-admin/firestore';
import type { Express } from 'express';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, requireRole, type AuthenticatedUser } from './rbacMiddleware';
import { assertTenantActive } from './accountStatus';
import { projectedDocuments } from './projectedDocuments';
import { timeStage } from './requestTiming';

const roles = ['platform_admin', 'organization_admin', 'organization_creator', 'individual_creator'] as const;
const lessons = 'publishedVideoDeployments', attempts = 'certificationAssessmentAttempts', certificates = 'issuedCertificates';
const lessonFields = ['ownerUid', 'orgId', 'manifest.project.title', 'manifest.project.versionLabel'];
const summaryFields = ['deploymentId', 'orgId', 'learnerId', 'learnerName', 'learnerEmail', 'startedAt', 'submittedAt', 'expiresAt', 'score', 'passed', 'expired', 'policy.passingScorePercent', 'certificateId'];
const pageSize = 50;

function canReview(actor: AuthenticatedUser, lesson?: FirebaseFirestore.DocumentData) {
  if (actor.role === 'platform_admin') return true;
  if (!lesson) return false;
  if (actor.role.startsWith('organization_')) return Boolean(actor.orgId) && lesson.orgId === actor.orgId && (actor.role === 'organization_admin' || lesson.ownerUid === actor.uid);
  return lesson.ownerUid === actor.uid && !lesson.orgId;
}
async function checkActor(actor?: AuthenticatedUser) {
  if (!actor || !roles.includes(actor.role as typeof roles[number])) throw Object.assign(new Error('FORBIDDEN'), { status: 403 });
  if (actor.role.startsWith('organization_')) {
    if (!actor.orgId) throw Object.assign(new Error('ORGANIZATION_ACCESS_REQUIRED'), { status: 403 });
    await assertTenantActive(actor.orgId);
  }
  return actor;
}
function cursorId(value: unknown) {
  if (value === undefined) return undefined;
  try {
    if (typeof value !== 'string' || value.length > 3000) throw new Error();
    const id = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')).id;
    if (typeof id !== 'string' || !id || id.includes('/') || Buffer.byteLength(id) > 1500) throw new Error();
    return id;
  } catch { throw Object.assign(new Error('INVALID_ASSESSMENT_CURSOR'), { status: 400 }); }
}
function certificateId(doc: FirebaseFirestore.DocumentSnapshot) {
  const data = doc.data()!;
  return data.certificateId !== undefined ? String(data.certificateId || '') : data.passed ? `cert_${doc.id}` : '';
}
function record(doc: FirebaseFirestore.DocumentSnapshot, lesson?: FirebaseFirestore.DocumentData, certificate?: FirebaseFirestore.DocumentSnapshot) {
  const data = doc.data()!;
  return { attemptId: doc.id, deploymentId: data.deploymentId, orgId: lesson?.orgId || data.orgId || null,
    learnerId: data.learnerId, learnerName: data.learnerName || 'Verified learner', learnerEmail: data.learnerEmail || '',
    lessonTitle: lesson?.manifest?.project?.title || 'Published lesson', versionLabel: lesson?.manifest?.project?.versionLabel || '',
    startedAt: Number(data.startedAt || 0), submittedAt: Number(data.submittedAt || 0), expiresAt: Number(data.expiresAt || 0),
    durationSeconds: data.submittedAt ? Math.max(0, Math.round((Number(data.submittedAt) - Number(data.startedAt || data.submittedAt)) / 1000)) : null,
    score: Number(data.score || 0), passed: Boolean(data.passed), expired: Boolean(data.expired), passingScorePercent: Number(data.policy?.passingScorePercent || 0),
    certificate: certificate?.exists ? { certificateId: certificate.id, ...certificate.data() } : null };
}

export async function assessmentSummaryPage(actor: AuthenticatedUser, cursor?: string) {
  const deployments = new Map<string, FirebaseFirestore.DocumentSnapshot>();
  if (actor.role !== 'platform_admin') {
    const organization = actor.role.startsWith('organization_');
    const snapshot = await timeStage('assessment_lessons', () => adminFirestore.collection(lessons)
      .where(organization ? 'orgId' : 'ownerUid', '==', organization ? actor.orgId : actor.uid).select(...lessonFields).get());
    for (const doc of snapshot.docs) if (canReview(actor, doc.data())) deployments.set(doc.id, doc);
  }
  const ids = [...deployments.keys()];
  const groups: string[][] = [];
  for (let offset = 0; offset < ids.length; offset += 10) groups.push(ids.slice(offset, offset + 10));
  if (actor.role === 'platform_admin') groups.push([]);
  const found: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  // Bound both query fan-out and each result. Every group uses the same cursor;
  // merge in Firestore document-ID order before taking the global page.
  for (let offset = 0; offset < groups.length; offset += 4) {
    const pages = await Promise.all(groups.slice(offset, offset + 4).map(async group => {
      let query: FirebaseFirestore.Query = adminFirestore.collection(attempts);
      if (group.length) query = query.where('deploymentId', 'in', group);
      query = query.orderBy(FieldPath.documentId()).select(...summaryFields);
      if (cursor) query = query.startAfter(cursor);
      return timeStage('assessment_page', () => query.limit(pageSize + 1).get());
    }));
    for (const page of pages) found.push(...page.docs);
  }
  found.sort((a, b) => Buffer.compare(Buffer.from(a.id), Buffer.from(b.id)));
  const docs = found.slice(0, pageSize);
  const missing = docs.map(doc => String(doc.data().deploymentId || '')).filter(id => !deployments.has(id));
  for (const doc of await timeStage('assessment_lesson_metadata', () => projectedDocuments(lessons, missing, lessonFields))) deployments.set(doc.id, doc);
  const allowed = docs.filter(doc => canReview(actor, deployments.get(String(doc.data().deploymentId))?.data()));
  const issued = new Map((await timeStage('assessment_certificates', () => projectedDocuments(certificates, allowed.map(certificateId), ['issuedAt', 'verificationCode']))).map(doc => [doc.id, doc]));
  // Legacy identity display fields are resolved on expansion so identity-provider
  // calls do not hold the initial list response.
  const items = allowed.map(doc => record(doc, deployments.get(String(doc.data().deploymentId))?.data(), issued.get(certificateId(doc))));
  return { attempts: items, nextCursor: found.length > pageSize ? Buffer.from(JSON.stringify({ id: docs.at(-1)!.id })).toString('base64url') : null };
}

export function registerAssessmentReportingRoutes(app: Express) {
  const guard = requireRole(...roles);
  app.get('/api/admin/assessment-summaries', authenticateServerUser, guard, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try { const actor = await checkActor((req as any).user); return res.json(await assessmentSummaryPage(actor, cursorId(req.query.cursor))); }
    catch (error: any) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'ASSESSMENT_RECORDS_READ_FAILED' }); }
  });
  app.get('/api/admin/assessment-attempts/:attemptId', authenticateServerUser, guard, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const actor = await checkActor((req as any).user);
      const doc = await timeStage('assessment_detail', () => adminFirestore.collection(attempts).doc(String(req.params.attemptId)).get());
      if (!doc.exists) return res.status(404).json({ error: 'ASSESSMENT_NOT_FOUND' });
      const data = doc.data()!;
      const [lesson] = await projectedDocuments(lessons, [String(data.deploymentId || '')], lessonFields);
      if (!canReview(actor, lesson?.data())) return res.status(403).json({ error: 'FORBIDDEN' });
      const [certificate] = await projectedDocuments(certificates, [certificateId(doc)]);
      const result = record(doc, lesson?.data(), certificate);
      if ((!data.learnerName || !data.learnerEmail) && data.learnerId) {
        try { const learner = await adminAuth.getUser(data.learnerId); result.learnerName = learner.displayName || learner.email?.split('@')[0] || result.learnerName; result.learnerEmail = learner.email || result.learnerEmail; } catch { /* Deleted users retain their records. */ }
      }
      return res.json({ attempt: { ...result, responses: data.responses || {}, questionResults: Array.isArray(data.questionResults) ? data.questionResults : [] } });
    } catch (error: any) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'ASSESSMENT_RECORDS_READ_FAILED' }); }
  });
}
