import 'dotenv/config';
import { adminFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

// Creates one synthetic three-second source and job, then removes its own data.
// It never changes a real user's projects, subscription, or quota.
const id = randomUUID();
const workspaceKey = 'individual_audio-extraction-verification';
const sourcePath = `lesson-videos/${workspaceKey}/${id}`;
const bucket = getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const assetRef = adminFirestore.collection('videoUploads').doc(id);
const jobRef = adminFirestore.collection('videoAudioJobs').doc(id);
const directory = await mkdtemp(path.join(tmpdir(), 'vlearn-audio-verification-'));
try {
  const input = path.join(directory, 'sample.mp4');
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:d=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-shortest', '-c:v', 'mpeg4', '-c:a', 'aac', input], { windowsHide: true });
  await bucket.upload(input, { destination: sourcePath, metadata: { contentType: 'video/mp4' } });
  const [metadata] = await bucket.file(sourcePath).getMetadata();
  const size = (await stat(input)).size;
  await assetRef.create({ uid: 'audio-extraction-verification', workspaceKey, path: sourcePath, size, contentType: 'video/mp4', status: 'ready', generation: metadata.generation });
  await jobRef.create({ schemaVersion: 1, uid: 'audio-extraction-verification', uploadId: id, workspaceKey, sourceBucket: bucket.name, sourcePath, sourceGeneration: metadata.generation, status: 'queued', stage: 'queued', attempts: 0, createdAt: Date.now(), updatedAt: Date.now(), recoverAt: Date.now() + 12 * 60_000, nextAttemptAt: 0 });
  console.log(`Queued synthetic extraction job ${id}.`);
  const deadline = Date.now() + 5 * 60_000;
  let lastStage = '';
  while (Date.now() < deadline) {
    const job = (await jobRef.get()).data()!;
    if (job.stage !== lastStage) { console.log(`Audio job: ${job.stage}`); lastStage = job.stage; }
    if (job.status === 'failed') throw new Error(`Audio extraction failed: ${job.error}`);
    if (job.status === 'completed') {
      if (job.output?.chunks?.length !== 1 || job.output.durationSeconds < 2.9 || job.output.durationSeconds > 3.5) throw new Error('Unexpected audio manifest.');
      const [audio] = await bucket.file(job.output.chunks[0].path).getMetadata();
      if (audio.contentType !== 'audio/mpeg' || Number(audio.size) <= 0 || audio.metadata?.firebaseStorageDownloadTokens) throw new Error('Unexpected audio output metadata.');
      console.log('PASS: live Firestore trigger extracted private audio and committed timestamped output.');
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  if ((await jobRef.get()).data()?.status !== 'completed') throw new Error('Timed out waiting for the deployed extraction function.');
} finally {
  // Fence a running invocation before deleting the synthetic records.
  await jobRef.set({ status: 'failed', recoverAt: Number.MAX_SAFE_INTEGER }, { merge: true });
  await bucket.deleteFiles({ prefix: `lesson-audio/${workspaceKey}/${id}/` });
  await bucket.file(sourcePath).delete({ ignoreNotFound: true });
  // Remove any blocked transcription job created by the completion trigger.
  // This synthetic workspace has no paid subscription, so it cannot call Groq.
  await adminFirestore.recursiveDelete(adminFirestore.collection('videoTranscriptionJobs').doc(id));
  await Promise.all([jobRef.delete(), assetRef.delete(), adminFirestore.collection('videoTranscripts').doc(id).delete()]);
  if (path.dirname(path.resolve(directory)) === path.resolve(tmpdir()) && path.basename(directory).startsWith('vlearn-audio-verification-')) await rm(directory, { recursive: true, force: true });
}
