import 'dotenv/config';
import { adminFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';

// Creates synthetic speech and a separate verification workspace; removes its own data.
// It never changes a real user's projects, subscription, or quota.
const id = randomUUID();
const workspaceKey = `individual_groq-transcription-verification-${id}`;
const sourcePath = `lesson-videos/${workspaceKey}/${id}`;
const bucket = getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const assetRef = adminFirestore.collection('videoUploads').doc(id);
const jobRef = adminFirestore.collection('videoAudioJobs').doc(id);
const transcriptionRef = adminFirestore.collection('videoTranscriptionJobs').doc(id);
const subscriptionRef = adminFirestore.collection('billingSubscriptions').doc(workspaceKey);
const usageRef = adminFirestore.collection('videoTranscriptionUsage').doc(`${workspaceKey}_${new Date().toISOString().slice(0, 7)}`);
const directory = await mkdtemp(path.join(tmpdir(), 'vlearn-groq-verification-'));
try {
  const input = path.join(directory, 'sample.mp4');
  const speech = path.join(directory, 'speech.wav');
  const speechCommand = `Add-Type -AssemblyName System.Speech; $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer; $speaker.SetOutputToWaveFile('${speech.replace(/'/g, "''")}'); $speaker.Speak('Hello. This is a short video transcription test. Learning can be fun.'); $speaker.Dispose()`;
  await promisify(execFile)('powershell.exe', ['-NoProfile', '-EncodedCommand', Buffer.from(speechCommand, 'utf16le').toString('base64')], { windowsHide: true });
  await subscriptionRef.create({ status: 'active', planId: 'creator', currentStart: Date.now(), currentEnd: Date.now() + 30 * 60_000 });
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'color=black:s=64x64:d=30', '-i', speech, '-shortest', '-c:v', 'mpeg4', '-c:a', 'aac', input], { windowsHide: true });
  await bucket.upload(input, { destination: sourcePath, metadata: { contentType: 'video/mp4' } });
  const [metadata] = await bucket.file(sourcePath).getMetadata();
  const size = (await stat(input)).size;
  await assetRef.create({ uid: 'groq-transcription-verification', workspaceKey, path: sourcePath, size, contentType: 'video/mp4', status: 'ready', generation: metadata.generation });
  await jobRef.create({ schemaVersion: 1, uid: 'groq-transcription-verification', uploadId: id, workspaceKey, sourceBucket: bucket.name, sourcePath, sourceGeneration: metadata.generation, status: 'queued', stage: 'queued', attempts: 0, createdAt: Date.now(), updatedAt: Date.now(), recoverAt: Date.now() + 12 * 60_000, nextAttemptAt: 0 });
  console.log(`Queued synthetic speech extraction job ${id}.`);
  const deadline = Date.now() + 8 * 60_000;
  let lastStage = '';
  while (Date.now() < deadline) {
    const job = (await jobRef.get()).data()!;
    if (job.stage !== lastStage) { console.log(`Audio job: ${job.stage}`); lastStage = job.stage; }
    if (job.status === 'failed') throw new Error(`Audio extraction failed: ${job.error}`);
    if (job.status === 'completed') {
      if (job.output?.chunks?.length !== 1 || job.output.durationSeconds <= 0 || job.output.durationSeconds > 30) throw new Error('Unexpected audio manifest.');
      const [audio] = await bucket.file(job.output.chunks[0].path).getMetadata();
      if (audio.contentType !== 'audio/mpeg' || Number(audio.size) <= 0 || audio.metadata?.firebaseStorageDownloadTokens) throw new Error('Unexpected audio output metadata.');
      const transcription = (await transcriptionRef.get()).data();
      if (transcription?.status === 'failed' || transcription?.status === 'blocked') throw new Error(`Transcription failed: ${transcription.error}`);
      if (transcription?.status === 'completed') {
        const transcript = (await adminFirestore.collection('videoTranscripts').doc(id).get()).data();
        if (!transcript?.segments?.length || !transcript.segments.some((segment: { text: string }) => /transcription|learning/i.test(segment.text))) throw new Error('Expected spoken content was not transcribed.');
        console.log(`PASS: live extraction and Groq transcription completed with ${transcript.segments.length} timed segments.`);
        break;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  if ((await transcriptionRef.get()).data()?.status !== 'completed') throw new Error('Timed out waiting for the deployed transcription function.');
} finally {
  // Fence a running invocation before deleting the synthetic records.
  await jobRef.set({ status: 'failed', recoverAt: Number.MAX_SAFE_INTEGER }, { merge: true });
  await bucket.deleteFiles({ prefix: `lesson-audio/${workspaceKey}/${id}/` });
  await bucket.file(sourcePath).delete({ ignoreNotFound: true });
  await transcriptionRef.set({ status: 'failed', recoverAt: Number.MAX_SAFE_INTEGER }, { merge: true });
  await adminFirestore.recursiveDelete(transcriptionRef);
  await Promise.all([subscriptionRef.delete(), usageRef.delete()]);
  await Promise.all([jobRef.delete(), assetRef.delete(), adminFirestore.collection('videoTranscripts').doc(id).delete()]);
  if (path.dirname(path.resolve(directory)) === path.resolve(tmpdir()) && path.basename(directory).startsWith('vlearn-groq-verification-')) await rm(directory, { recursive: true, force: true });
}
