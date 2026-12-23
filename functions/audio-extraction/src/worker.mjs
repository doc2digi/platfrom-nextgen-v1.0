import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { extractAudio, PermanentExtractionError } from './extract.mjs';

export const MAX_ATTEMPTS = 3;
export const LEASE_MS = 12 * 60_000;
const TERMINAL = Number.MAX_SAFE_INTEGER;
const MAX_SOURCE_BYTES = 2 * 1024 ** 3;

export async function claimJob(db, ref, runId, now = Date.now()) {
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const job = snapshot.data();
    if (!job || job.status !== 'queued' || Number(job.nextAttemptAt || 0) > now) return null;
    if (Number(job.attempts || 0) >= MAX_ATTEMPTS) {
      tx.update(ref, { status: 'failed', stage: 'failed', error: 'ATTEMPTS_EXHAUSTED', recoverAt: TERMINAL, updatedAt: now });
      return null;
    }
    const attempts = Number(job.attempts || 0) + 1;
    tx.update(ref, { status: 'running', stage: 'downloading', runId, attempts, recoverAt: now + LEASE_MS, updatedAt: now, error: null, outputPrefix: null });
    return { ...job, attempts, runId };
  });
}

export async function updateOwnedJob(db, ref, runId, patch) {
  return db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.status !== 'running' || current.runId !== runId) return false;
    tx.update(ref, { ...patch, updatedAt: Date.now() });
    return true;
  });
}

export async function recoverJobs(db, bucket, collectionName = 'videoAudioJobs') {
  const now = Date.now();
  const stuck = await db.collection(collectionName).where('recoverAt', '<=', now).limit(50).get();
  for (const document of stuck.docs) {
    const oldPrefix = await db.runTransaction(async tx => {
      const job = (await tx.get(document.ref)).data();
      if (!job || !['queued', 'running'].includes(job.status) || job.recoverAt > now) return;
      const exhausted = Number(job.attempts || 0) >= MAX_ATTEMPTS;
      tx.update(document.ref, {
        status: exhausted ? 'failed' : 'queued', stage: exhausted ? 'failed' : 'queued',
        nextAttemptAt: 0, recoverAt: exhausted ? TERMINAL : now + LEASE_MS,
        error: exhausted ? 'ATTEMPTS_EXHAUSTED' : null, updatedAt: now,
        // Forces a new Firestore event even if a queued invocation was lost.
        dispatchId: randomUUID(),
      });
      return typeof job.outputPrefix === 'string' && job.outputPrefix.startsWith(`lesson-audio/${job.workspaceKey}/${document.id}/`) ? job.outputPrefix : null;
    });
    if (oldPrefix && bucket) await bucket.deleteFiles({ prefix: oldPrefix }).catch(() => {});
  }
}

export async function processJob({ db, bucket, ref, binary, extract = extractAudio, deadlineMs = 490_000 }) {
  const runId = randomUUID();
  const job = await claimJob(db, ref, runId);
  if (!job) return;
  let directory;
  let outputPrefix;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadlineMs);
  try {
    const asset = (await db.collection('videoUploads').doc(ref.id).get()).data();
    if (!asset || asset.status !== 'ready' || asset.uid !== job.uid || asset.workspaceKey !== job.workspaceKey ||
        asset.path !== job.sourcePath || job.sourceBucket !== bucket.name ||
        asset.path !== `lesson-videos/${asset.workspaceKey}/${ref.id}` || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_SOURCE_BYTES) {
      throw new PermanentExtractionError('INVALID_SOURCE');
    }
    const source = bucket.file(asset.path, asset.generation ? { generation: asset.generation } : undefined);
    const [metadata] = await source.getMetadata();
    if (Number(metadata.size) !== asset.size || metadata.contentType !== asset.contentType ||
        (job.sourceGeneration && String(metadata.generation) !== job.sourceGeneration)) throw new PermanentExtractionError('SOURCE_CHANGED');
    directory = await mkdtemp(path.join(tmpdir(), 'vlearn-audio-'));
    const inputPath = path.join(directory, 'source-video');
    await pipeline(source.createReadStream(), createWriteStream(inputPath), { signal: controller.signal });
    await updateOwnedJob(db, ref, runId, { stage: 'extracting' });
    const chunks = await extract(binary, inputPath, directory, controller.signal, asset.contentType);
    // Free the largest temporary file before uploading derived audio.
    await rm(inputPath, { force: true });
    outputPrefix = `lesson-audio/${asset.workspaceKey}/${ref.id}/${runId}/`;
    await updateOwnedJob(db, ref, runId, { stage: 'uploading', chunkCount: chunks.length, processedChunks: 0, outputPrefix });
    const results = [];
    for (const chunk of chunks) {
      const outputPath = outputPrefix + chunk.name;
      await pipeline(createReadStream(path.join(directory, chunk.name)), bucket.file(outputPath).createWriteStream({
        resumable: false, metadata: { contentType: 'audio/mpeg', cacheControl: 'private, no-store', metadata: { uploadId: ref.id, runId } },
      }), { signal: controller.signal });
      results.push({ index: chunk.index, path: outputPath, bytes: chunk.bytes, startSeconds: chunk.startSeconds, endSeconds: chunk.endSeconds });
      await updateOwnedJob(db, ref, runId, { processedChunks: results.length });
    }
    const committed = await updateOwnedJob(db, ref, runId, {
      status: 'completed', stage: 'completed', recoverAt: TERMINAL, completedAt: Date.now(),
      output: { bucket: bucket.name, contentType: 'audio/mpeg', sampleRateHz: 16000, channels: 1, bitrate: 32000,
        durationSeconds: results.at(-1).endSeconds, bytes: results.reduce((sum, chunk) => sum + chunk.bytes, 0), chunks: results },
    });
    if (!committed) throw new Error('LEASE_LOST');
    outputPrefix = null; // Successful outputs belong to the completed job.
  } catch (error) {
    const permanent = error instanceof PermanentExtractionError;
    const failed = permanent || job.attempts >= MAX_ATTEMPTS;
    await updateOwnedJob(db, ref, runId, {
      status: failed ? 'failed' : 'queued', stage: failed ? 'failed' : 'queued',
      error: permanent ? error.message : controller.signal.aborted ? 'EXTRACTION_TIMEOUT' : 'EXTRACTION_FAILED',
      nextAttemptAt: Date.now() + 60_000, recoverAt: failed ? TERMINAL : Date.now() + 60_000,
    });
    // No raw FFmpeg stderr, URLs, or user filenames enter job documents/logs.
    console.error('Audio extraction failed', { uploadId: ref.id, attempt: job.attempts, code: permanent ? error.message : 'EXTRACTION_FAILED' });
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (directory && path.dirname(path.resolve(directory)) === path.resolve(tmpdir()) && path.basename(directory).startsWith('vlearn-audio-')) await rm(directory, { recursive: true, force: true });
    if (outputPrefix) {
      // A lost commit acknowledgement must never delete a completed output.
      try {
        const current = (await ref.get()).data();
        if (!(current?.status === 'completed' && current.runId === runId)) await bucket.deleteFiles({ prefix: outputPrefix });
      } catch { /* Recovery cleans orphan outputs; preserving data is safer. */ }
    }
  }
}
