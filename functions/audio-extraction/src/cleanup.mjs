import { randomUUID } from 'node:crypto';
const TERMINAL = Number.MAX_SAFE_INTEGER;
export const QUIET_MS = 12 * 60_000;

export function managedUpload(url, bucketName) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'firebasestorage.googleapis.com') return null;
    const match = /^\/v0\/b\/([^/]+)\/o\/(.+)$/.exec(parsed.pathname);
    if (!match || decodeURIComponent(match[1]) !== bucketName) return null;
    const path = decodeURIComponent(match[2]);
    const asset = /^lesson-videos\/([^/]+)\/([0-9a-f-]{36})$/i.exec(path);
    return asset ? { id: asset[2], workspaceKey: asset[1], path } : null;
  } catch { return null; }
}

// Trigger payloads are only candidates. Ownership/path and remaining references
// are checked against server-maintained records before any destructive action.
export async function queueVideoCleanup(db, bucketName, url) {
  const candidate = managedUpload(url, bucketName);
  if (!candidate) return;
  const ref = db.collection('videoCleanupJobs').doc(candidate.id);
  await db.runTransaction(async tx => {
    const [assetSnap, previous] = await Promise.all([tx.get(db.collection('videoUploads').doc(candidate.id)), tx.get(ref)]);
    const asset = assetSnap.data();
    if (!asset || asset.path !== candidate.path || asset.workspaceKey !== candidate.workspaceKey || !['ready', 'deleting'].includes(asset.status)) return;
    if (previous.data()) {
      if (previous.data().status === 'retained') tx.update(ref, { dueAt: Date.now() });
      return; // Duplicate events cannot reset running work or a completed tombstone.
    }
    tx.set(ref, { uploadId: candidate.id, workspaceKey: asset.workspaceKey, status: 'pending', attempts: 0, createdAt: Date.now(), dueAt: Date.now() });
  });
}

async function hasReferences(db, tx, asset, bucketName, uploadId) {
  const prefix = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(asset.path)}`;
  for (const [collection, field] of [['projects', 'videoUrl'], ['projectTemplates', 'videoUrl'], ['publishedVideoDeployments', 'manifest.media.url']]) {
    const query = db.collection(collection).where(field, '>=', prefix).where(field, '<=', prefix + '\uf8ff');
    const matches = await tx.get(query);
    if (matches.docs.some(doc => {
      const data = doc.data();
      const url = field === 'manifest.media.url' ? data.manifest?.media?.url : data.videoUrl;
      return managedUpload(url, bucketName)?.id === uploadId;
    })) return true;
  }
  return false;
}

export async function processVideoCleanup(db, bucket, ref, now = Date.now()) {
  const runId = randomUUID();
  const assetRef = db.collection('videoUploads').doc(ref.id);
  const audioRef = db.collection('videoAudioJobs').doc(ref.id);
  const transcriptionRef = db.collection('videoTranscriptionJobs').doc(ref.id);
  const claimed = await db.runTransaction(async tx => {
    const [jobSnap, assetSnap, audioSnap, transcriptionSnap] = await Promise.all([tx.get(ref), tx.get(assetRef), tx.get(audioRef), tx.get(transcriptionRef)]);
    const job = jobSnap.data(); const asset = assetSnap.data();
    if (!job || job.status === 'completed' || job.dueAt > now) return null;
    if (!asset) { tx.update(ref, { status: 'completed', dueAt: TERMINAL, completedAt: now }); return null; }
    if (asset.path !== `lesson-videos/${job.workspaceKey}/${ref.id}` || asset.workspaceKey !== job.workspaceKey || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
      tx.update(ref, { status: 'invalid', dueAt: TERMINAL, error: 'INVALID_SOURCE' }); return null;
    }
    if (await hasReferences(db, tx, asset, bucket.name, ref.id)) {
      tx.update(ref, { status: 'retained', dueAt: now + 24 * 60 * 60_000, updatedAt: now }); return null;
    }
    if (asset.status !== 'deleting') {
      if (asset.status !== 'ready') return null;
      const grantEnd = Number(asset.writeGrantExpiresAt || (Number(asset.completedAt || now) + 30 * 60_000));
      const deleteNotBefore = Math.max(now + QUIET_MS, grantEnd + 60_000);
      tx.update(assetRef, { status: 'deleting', deletionStartedAt: now, deleteNotBefore });
      for (const [target, snapshot] of [[audioRef, audioSnap], [transcriptionRef, transcriptionSnap]]) {
        if (snapshot.data()) tx.update(target, { status: 'failed', stage: 'failed', error: 'VIDEO_DELETED', recoverAt: TERMINAL, updatedAt: now });
      }
      // Legacy ready uploads replaced expiresAt on completion. completedAt +
      // 30 minutes safely bounds their original signed PUT grant.
      tx.update(ref, { status: 'quiescing', dueAt: deleteNotBefore, updatedAt: now });
      return null;
    }
    if (Number(asset.deleteNotBefore || 0) > now) {
      tx.update(ref, { status: 'quiescing', dueAt: asset.deleteNotBefore }); return null;
    }
    tx.update(ref, { status: 'running', runId, attempts: Number(job.attempts || 0) + 1, dueAt: now + QUIET_MS, updatedAt: now });
    return asset;
  });
  if (!claimed) return;
  try {
    // Repeated deletes are safe after a partial failure. The trailing slash
    // prevents deleting objects belonging to a neighboring upload ID.
    await bucket.deleteFiles({ prefix: `lesson-audio/${claimed.workspaceKey}/${ref.id}/` });
    await bucket.file(claimed.path).delete({ ignoreNotFound: true });
    await db.recursiveDelete(transcriptionRef);
    await Promise.all([audioRef.delete(), db.collection('videoTranscripts').doc(ref.id).delete()]);
    const usageRef = db.collection('videoStorageUsage').doc(claimed.workspaceKey);
    await db.runTransaction(async tx => {
      const [jobSnap, assetSnap, usageSnap] = await Promise.all([tx.get(ref), tx.get(assetRef), tx.get(usageRef)]);
      if (jobSnap.data()?.runId !== runId || jobSnap.data()?.status !== 'running') return;
      const asset = assetSnap.data();
      if (asset) {
        if (asset.status !== 'deleting' || asset.path !== claimed.path) throw new Error('SOURCE_CHANGED');
        tx.set(usageRef, { ...usageSnap.data(), bytes: Math.max(0, Number(usageSnap.data()?.bytes || 0) - asset.size) });
        tx.delete(assetRef);
      }
      // Keep a small tombstone for idempotency. Transcription usage is retained:
      // deleting media must not recycle already consumed provider allowance.
      tx.update(ref, { status: 'completed', dueAt: TERMINAL, completedAt: Date.now(), error: null });
    });
  } catch {
    await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current?.runId === runId && current.status === 'running') tx.update(ref, { status: 'retry', dueAt: Date.now() + Math.min(60, 5 * Number(current.attempts || 1)) * 60_000, error: 'CLEANUP_FAILED', updatedAt: Date.now() });
    });
    console.error('Video cleanup will retry', { uploadId: ref.id });
  }
}

export async function recoverVideoCleanup(db, bucket) {
  const jobs = await db.collection('videoCleanupJobs').where('dueAt', '<=', Date.now()).limit(50).get();
  for (const document of jobs.docs) await processVideoCleanup(db, bucket, document.ref);
}
