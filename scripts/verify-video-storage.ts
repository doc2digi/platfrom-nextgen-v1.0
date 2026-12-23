import 'dotenv/config';
import '../packages/infrastructure/src/server/firebaseRuntime';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';

// Small, temporary object; never changes lesson data or subscription records.
const bucket = getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const file = bucket.file(`upload-verification/${randomUUID()}`);
try {
  const [url] = await file.getSignedUrl({ version: 'v4', action: 'write', expires: Date.now() + 60_000, contentType: 'video/mp4', extensionHeaders: { 'content-length': '12', 'x-goog-if-generation-match': '0' } });
  const headers = { 'Content-Type': 'video/mp4', 'x-goog-if-generation-match': '0' };
  const wrong = await fetch(url, { method: 'PUT', headers, body: Buffer.alloc(13) });
  if (wrong.ok) throw new Error('Storage accepted the wrong signed length');
  const valid = await fetch(url, { method: 'PUT', headers, body: Buffer.from('0000ftypisom') });
  if (!valid.ok) throw new Error(`Storage upload failed (${valid.status})`);
  const replay = await fetch(url, { method: 'PUT', headers, body: Buffer.from('0000ftypisom') });
  if (replay.ok) throw new Error('Storage accepted an overwrite');
  const cors = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://vlearn.cogverseai.com', 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type,x-goog-if-generation-match' } });
  if (cors.headers.get('access-control-allow-origin') !== 'https://vlearn.cogverseai.com') throw new Error('Bucket CORS did not authorize the app origin');
  console.log(`PASS: exact size, single-create protection, and browser CORS (wrong-size ${wrong.status}, replay ${replay.status}).`);
} finally { await file.delete({ ignoreNotFound: true }); }
