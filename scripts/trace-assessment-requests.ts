import 'dotenv/config';
import { adminFirestore, apiTraceFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';

// Read-only output: timings/status only, never identities, answers or tokens.
try {
  const snapshot = await apiTraceFirestore.collection('apiRequestTraces').orderBy('createdAt', 'desc').limit(300).get();
  console.table(snapshot.docs.map(doc => doc.data())
    .filter(row => String(row.path || '').startsWith('/api/admin/assessment-'))
    .map(row => ({ route: String(row.path).replace(/(assessment-attempts)\/[^/]+$/, '$1/:attemptId'),
      durationMs: row.durationMs, status: row.statusCode, at: new Date(row.createdAt).toISOString() })));
} finally {
  await Promise.all([...new Set([adminFirestore, apiTraceFirestore])].map(db => db.terminate()));
}
