import 'dotenv/config';
import { platformLessonSummaries } from '../packages/infrastructure/src/server/platformLessonSummaries';
import { adminFirestore, apiTraceFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';

// Existing server traces only; never print actor identities, headers or tokens.
const snapshot = await apiTraceFirestore.collection('apiRequestTraces')
  .orderBy('createdAt', 'desc').limit(250).get();
console.table(snapshot.docs.map(doc => doc.data())
  .filter(row => ['/api/platform/overview', '/api/platform/access', '/api/platform/lessons'].includes(row.path))
  .map(row => ({ path: row.path, durationMs: row.durationMs, status: row.statusCode,
    at: new Date(row.createdAt).toISOString() })));
// Optional DB-only profile from this machine, not production HTTP latency.
if (process.argv.includes('--profile')) {
  const rows: Array<{ run: number; stage: string; durationMs: number }> = [];
  for (let run = 1; run <= 3; run++) {
    const started = performance.now();
    const timed = async <T>(stage: string, work: () => Promise<T>): Promise<T> => {
      const start = performance.now();
      try { return await work(); }
      finally { rows.push({ run, stage, durationMs: Math.round(performance.now() - start) }); }
    };
    const [, deployments] = await Promise.all([
      timed('organizations', () => adminFirestore.collection('organizations').orderBy('createdAt', 'desc').limit(200).get()),
      timed('deployments', () => adminFirestore.collection('publishedVideoDeployments').where('status', '==', 'published').get()),
      timed('learner sessions', () => adminFirestore.collection('publishedVideoLearnerSessions').get()),
      timed('tenant controls', () => adminFirestore.collection('platformTenantControls').get()),
      timed('audit events', () => adminFirestore.collection('platformAuditEvents').orderBy('createdAt', 'desc').limit(500).get()),
    ]);
    const publishers = [...new Set(deployments.docs.map(doc => String(doc.data().ownerUid || '')).filter(Boolean))];
    await timed('publisher profiles', () => Promise.all(publishers.map(id => adminFirestore.collection('users').doc(id).get())));
    await Promise.all([
      timed('organization members', () => adminFirestore.collectionGroup('members').get()),
      timed('lesson invitations', () => adminFirestore.collection('publishedVideoInvites').get()),
    ]);
    rows.push({ run, stage: 'total DB critical path', durationMs: Math.round(performance.now() - started) });
  }
  const full = await adminFirestore.collection('publishedVideoDeployments').where('status', '==', 'published').get();
  const projectionStart = performance.now();
  const projected = await adminFirestore.collection('publishedVideoDeployments').where('status', '==', 'published')
    .select('id', 'ownerUid', 'orgId', 'createdAt', 'learnerVisibility', 'demo', 'manifest.project.title', 'manifest.project.versionLabel').get();
  console.log(JSON.stringify({ deploymentDocuments: full.size,
    fullDocumentBytes: Buffer.byteLength(JSON.stringify(full.docs.map(doc => doc.data()))),
    summaryDocumentBytes: Buffer.byteLength(JSON.stringify(projected.docs.map(doc => doc.data()))),
    projectedQueryMs: Math.round(performance.now() - projectionStart) }));
  console.log('DB-only profile from this machine. Parallel query durations overlap.');
  console.table(rows);
}
if (process.argv.includes('--optimized')) {
  for (let run = 1; run <= 3; run++) {
    const start = performance.now();
    const page = await platformLessonSummaries();
    console.log(JSON.stringify({ run, optimizedDbMs: Math.round(performance.now() - start), lessons: page.lessons.length, responseJsonBytes: Buffer.byteLength(JSON.stringify(page)), hasMore: Boolean(page.nextCursor) }));
  }
}
await Promise.all([...new Set([adminFirestore, apiTraceFirestore])].map(db => db.terminate()));
