import { randomUUID } from 'node:crypto';
import { claimJob, updateOwnedJob, LEASE_MS } from './worker.mjs';

export const TRANSCRIPTION_MINUTES = { free: 0, creator: 120, academy: 600, organisation: 3000 };
export const GROQ_MODEL = 'whisper-large-v3-turbo';
const TERMINAL = Number.MAX_SAFE_INTEGER;
export class TranscriptionError extends Error {
  constructor(code, permanent = false, retryAfterMs = 60_000) { super(code); this.permanent = permanent; this.retryAfterMs = retryAfterMs; }
}

export function validateManifest(audio, bucketName, uploadId) {
  const output = audio?.output;
  const chunks = output?.chunks;
  if (audio?.status !== 'completed' || output?.bucket !== bucketName || !Array.isArray(chunks) || !chunks.length || chunks.length > 25 ||
      !Number.isFinite(output.durationSeconds) || output.durationSeconds <= 0 || output.durationSeconds > 14400.1) throw new TranscriptionError('INVALID_AUDIO', true);
  let end = 0;
  chunks.forEach((chunk, index) => {
    if (chunk.index !== index || typeof chunk.path !== 'string' || !chunk.path.startsWith(`lesson-audio/${audio.workspaceKey}/${uploadId}/`) ||
        !Number.isFinite(chunk.startSeconds) || !Number.isFinite(chunk.endSeconds) || chunk.startSeconds < 0 || chunk.endSeconds <= chunk.startSeconds ||
        Math.abs(chunk.startSeconds - end) > 0.1 || chunk.endSeconds - chunk.startSeconds > 601 ||
        !Number.isSafeInteger(chunk.bytes) || chunk.bytes <= 0 || chunk.bytes > 5 * 1024 ** 2) throw new TranscriptionError('INVALID_AUDIO', true);
    end = chunk.endSeconds;
  });
  if (Math.abs(end - output.durationSeconds) > 0.1) throw new TranscriptionError('INVALID_AUDIO', true);
  return chunks;
}

export async function queueTranscriptionJob(db, bucketName, uploadId) {
  const ref = db.collection('videoTranscriptionJobs').doc(uploadId);
  const audioRef = db.collection('videoAudioJobs').doc(uploadId);
  return db.runTransaction(async tx => {
    const [existing, audioSnap, assetSnap] = await Promise.all([tx.get(ref), tx.get(audioRef), tx.get(db.collection('videoUploads').doc(uploadId))]);
    const previous = existing.data();
    if (previous && previous.status !== 'blocked') return previous;
    const audio = audioSnap.data();
    const asset = assetSnap.data();
    validateManifest(audio, bucketName, uploadId);
    if (!asset || asset.status !== 'ready' || asset.uid !== audio.uid || asset.workspaceKey !== audio.workspaceKey) throw new TranscriptionError('INVALID_AUDIO', true);
    const subscription = (await tx.get(db.collection('billingSubscriptions').doc(audio.workspaceKey))).data();
    const now = Date.now();
    const planId = subscription?.status === 'active' && Number(subscription.currentEnd) > now ? subscription.planId : 'free';
    const limit = (TRANSCRIPTION_MINUTES[planId] || 0) * 60;
    const month = new Date(now).toISOString().slice(0, 7);
    const usageRef = db.collection('videoTranscriptionUsage').doc(`${audio.workspaceKey}_${month}`);
    const used = (await tx.get(usageRef)).data();
    const seconds = Math.ceil(audio.output.durationSeconds);
    const error = !limit ? 'TRANSCRIPTION_SUBSCRIPTION_REQUIRED' : Number(used?.seconds || 0) + seconds > limit ? 'TRANSCRIPTION_LIMIT' : null;
    const job = { schemaVersion: 1, uploadId, uid: audio.uid, workspaceKey: audio.workspaceKey, audioRunId: audio.runId || '',
      model: GROQ_MODEL, status: error ? 'blocked' : 'queued', stage: error ? 'blocked' : 'queued', error,
      chunkCount: audio.output.chunks.length, nextChunk: 0, attempts: 0, totalAttempts: 0,
      createdAt: previous?.createdAt || now, updatedAt: now, nextAttemptAt: 0,
      recoverAt: error ? TERMINAL : now + LEASE_MS, reservedSeconds: error ? 0 : seconds, usageMonth: month };
    if (!error) tx.set(usageRef, { workspaceKey: audio.workspaceKey, month, seconds: Number(used?.seconds || 0) + seconds, updatedAt: now });
    tx.set(ref, job);
    return job;
  });
}

export function normalizeGroqSegments(response, chunk) {
  if (!Array.isArray(response?.segments)) throw new TranscriptionError('INVALID_TRANSCRIPTION_RESPONSE');
  const duration = chunk.endSeconds - chunk.startSeconds;
  const segments = [];
  for (const item of response.segments) {
    const text = String(item.text || '').trim();
    if (!text) continue;
    if (!Number.isFinite(item.start) || !Number.isFinite(item.end) || item.start < 0 || item.end < item.start || item.end > duration + 2) throw new TranscriptionError('INVALID_TRANSCRIPTION_RESPONSE');
    // Whisper may hallucinate speech during silence; omit high no-speech results.
    if (Number(item.no_speech_prob || 0) > 0.6 && Number(item.avg_logprob ?? -2) < -1) continue;
    const startTime = chunk.startSeconds + Math.min(duration, item.start);
    const endTime = chunk.startSeconds + Math.min(duration, item.end);
    if (endTime > startTime) segments.push({ id: `groq-${chunk.index}-${segments.length}`, startTime, endTime, text });
  }
  segments.sort((a, b) => a.startTime - b.startTime);
  if (Buffer.byteLength(JSON.stringify(segments)) > 200_000) throw new TranscriptionError('TRANSCRIPT_TOO_LARGE', true);
  return segments;
}

export async function callGroq({ bytes, key, signal, fetchImpl = fetch }) {
  if (!key) throw new TranscriptionError('GROQ_NOT_CONFIGURED', true);
  const body = new FormData();
  body.append('file', new Blob([bytes], { type: 'audio/mpeg' }), 'audio.mp3');
  body.append('model', GROQ_MODEL); body.append('response_format', 'verbose_json');
  body.append('timestamp_granularities[]', 'segment'); body.append('temperature', '0');
  const response = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body, signal });
  if (!response.ok) {
    if (response.status === 429 || response.status === 503) {
      const retry = response.headers.get('retry-after');
      const seconds = Number(retry);
      const delay = retry && Number.isFinite(seconds) ? seconds * 1000 : retry ? Date.parse(retry) - Date.now() : 60_000;
      throw new TranscriptionError('GROQ_RATE_LIMITED', false, Math.max(60_000, Math.min(24 * 60 * 60_000, Number.isFinite(delay) ? delay : 60_000)));
    }
    if (response.status === 401 || response.status === 403) throw new TranscriptionError('GROQ_AUTH_FAILED', true);
    throw new TranscriptionError(response.status >= 500 || response.status === 408 ? 'GROQ_UNAVAILABLE' : 'GROQ_REJECTED_AUDIO', response.status < 500 && response.status !== 408);
  }
  const text = await response.text();
  if (Buffer.byteLength(text) > 2_000_000) throw new TranscriptionError('TRANSCRIPT_TOO_LARGE', true);
  try { return JSON.parse(text); } catch { throw new TranscriptionError('INVALID_TRANSCRIPTION_RESPONSE'); }
}

export async function processTranscriptionJob({ db, bucket, ref, key, transcribe = callGroq }) {
  const runId = randomUUID();
  const job = await claimJob(db, ref, runId);
  if (!job) return;
  try {
    const audio = (await db.collection('videoAudioJobs').doc(ref.id).get()).data();
    const asset = (await db.collection('videoUploads').doc(ref.id).get()).data();
    const chunks = validateManifest(audio, bucket.name, ref.id);
    if (!asset || asset.status !== 'ready' || audio.uid !== job.uid || audio.workspaceKey !== job.workspaceKey || asset.uid !== job.uid || asset.workspaceKey !== job.workspaceKey || (audio.runId || '') !== job.audioRunId) throw new TranscriptionError('INVALID_AUDIO', true);
    const index = job.nextChunk || 0;
    const chunk = chunks[index];
    if (!chunk) throw new TranscriptionError('INVALID_AUDIO', true);
    const resultRef = ref.collection('chunks').doc(String(index));
    let result = (await resultRef.get()).data();
    if (!result) {
      if (!await updateOwnedJob(db, ref, runId, { stage: 'transcribing' })) return;
      const file = bucket.file(chunk.path);
      const [metadata] = await file.getMetadata();
      if (Number(metadata.size) !== chunk.bytes || metadata.contentType !== 'audio/mpeg') throw new TranscriptionError('INVALID_AUDIO', true);
      const [bytes] = await file.download();
      if (bytes.length !== chunk.bytes) throw new TranscriptionError('INVALID_AUDIO', true);
      const response = await transcribe({ bytes, key, signal: AbortSignal.timeout(180_000) });
      result = { segments: normalizeGroqSegments(response, chunk), language: String(response.language || '').slice(0, 50), chunkIndex: index, createdAt: Date.now() };
    }
    const checkpointed = await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current?.status !== 'running' || current.runId !== runId) return false;
      tx.set(resultRef, result);
      tx.update(ref, { status: 'queued', stage: 'queued', attempts: 0, totalAttempts: Number(current.totalAttempts || 0) + job.attempts,
        nextChunk: index + 1, nextAttemptAt: 0, recoverAt: Date.now() + LEASE_MS, updatedAt: Date.now(),
        // Assembly happens on the last successful chunk in this invocation.
        ...(index + 1 === chunks.length ? { status: 'running', stage: 'saving', nextChunk: index, attempts: job.attempts } : {}) });
      return true;
    });
    if (!checkpointed || index + 1 !== chunks.length) return;
    const saved = await Promise.all(chunks.map((_, i) => ref.collection('chunks').doc(String(i)).get()));
    if (saved.some(snapshot => !snapshot.data())) throw new TranscriptionError('TRANSCRIPT_INCOMPLETE');
    const segments = saved.flatMap(snapshot => snapshot.data().segments);
    if (Buffer.byteLength(JSON.stringify(segments)) > 600_000 || segments.length > 6000) throw new TranscriptionError('TRANSCRIPT_TOO_LARGE', true);
    const transcriptRef = db.collection('videoTranscripts').doc(ref.id);
    await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current?.status !== 'running' || current.runId !== runId) return;
      tx.set(transcriptRef, { uid: job.uid, workspaceKey: job.workspaceKey, uploadId: ref.id, model: GROQ_MODEL, segments,
        language: saved[0].data().language, durationSeconds: audio.output.durationSeconds, createdAt: Date.now() });
      tx.update(ref, { status: 'completed', stage: 'completed', error: null, completedAt: Date.now(), updatedAt: Date.now(),
        recoverAt: TERMINAL, segmentCount: segments.length, nextChunk: chunks.length });
    });
  } catch (error) {
    const failed = error instanceof TranscriptionError && error.permanent || job.attempts >= 3;
    const code = error instanceof TranscriptionError ? error.message : 'TRANSCRIPTION_FAILED';
    const delay = error instanceof TranscriptionError ? error.retryAfterMs : 60_000;
    await updateOwnedJob(db, ref, runId, { status: failed ? 'failed' : 'queued', stage: failed ? 'failed' : 'queued', error: code,
      nextAttemptAt: Date.now() + delay, recoverAt: failed ? TERMINAL : Date.now() + delay });
    console.error('Transcription chunk failed', { uploadId: ref.id, chunk: job.nextChunk || 0, code });
  }
}
