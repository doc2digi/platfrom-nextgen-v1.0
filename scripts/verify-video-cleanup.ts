import 'dotenv/config';
import { adminFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Isolated fixture has no active workers or signed grants. Only its timestamps
// are advanced, allowing the real scheduler to verify both cleanup phases.
const id = randomUUID();
const workspaceKey = `individual_cleanup-verification-${id}`;
const sourcePath = `lesson-videos/${workspaceKey}/${id}`;
const audioPrefix = `lesson-audio/${workspaceKey}/${id}/`;
const bucket = getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(sourcePath)}?alt=media&token=verification`;
const assetRef = adminFirestore.collection('videoUploads').doc(id);
const jobRef = adminFirestore.collection('videoCleanupJobs').doc(id);
const projectRef = adminFirestore.collection('projects').doc(`cleanup-verification-${id}`);
const usageRef = adminFirestore.collection('videoStorageUsage').doc(workspaceKey);
const transcriptionRef = adminFirestore.collection('videoTranscriptionJobs').doc(id);
const audioRef = adminFirestore.collection('videoAudioJobs').doc(id);
const transcriptRef = adminFirestore.collection('videoTranscripts').doc(id);
async function runScheduler() {
  const config = JSON.parse(readFileSync(path.join(process.env.USERPROFILE!, '.config/configstore/firebase-tools.json'), 'utf8'));
  const response = await fetch('https://cloudscheduler.googleapis.com/v1/projects/vidinteract/locations/asia-south1/jobs/firebase-schedule-recoverDeletedVideoCleanup-asia-south1:run', { method: 'POST', headers: { Authorization: `Bearer ${config.tokens.access_token}` } });
  if (!response.ok) throw new Error(`Scheduler dispatch failed (${response.status}).`);
}
async function waitFor(predicate: (data: FirebaseFirestore.DocumentData | undefined) => boolean) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    const data = (await jobRef.get()).data();
    if (predicate(data)) return data!;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Timed out waiting for cleanup stage.');
}
try {
  await bucket.file(sourcePath).save(Buffer.from('synthetic source'), { metadata: { contentType: 'video/mp4' } });
  await bucket.file(`${audioPrefix}attempt/chunk.mp3`).save(Buffer.from('synthetic audio'), { metadata: { contentType: 'audio/mpeg' } });
  await assetRef.create({ uid: 'cleanup-verification', workspaceKey, path: sourcePath, url, size: 16, status: 'ready', completedAt: Date.now() - 3600000, writeGrantExpiresAt: 1 });
  await usageRef.create({ bytes: 16 });
  await audioRef.create({ status: 'failed', error: 'VERIFICATION_FIXTURE' });
  await transcriptionRef.create({ status: 'failed', error: 'VERIFICATION_FIXTURE' });
  await transcriptionRef.collection('chunks').doc('0').create({ segments: [] });
  await transcriptRef.create({ segments: [] });
  await projectRef.create({ creatorId: 'cleanup-verification', videoUrl: url });
  await projectRef.delete();
  await waitFor(data => Boolean(data));
  console.log('PASS: deployed project-deletion trigger queued cleanup.');
  await runScheduler();
  await waitFor(data => data?.status === 'quiescing');
  if ((await audioRef.get()).data()?.error !== 'VIDEO_DELETED') throw new Error('Worker fencing failed.');
  console.log('PASS: deployed scheduler fenced jobs and entered the quiet period.');
  // Safe only because this uniquely named fixture never ran media workers.
  await assetRef.update({ deleteNotBefore: 0 });
  await jobRef.update({ dueAt: 0 });
  await runScheduler();
  await waitFor(data => data?.status === 'completed');
  const [sourceExists] = await bucket.file(sourcePath).exists();
  const [audioFiles] = await bucket.getFiles({ prefix: audioPrefix });
  if (sourceExists || audioFiles.length) throw new Error('Media objects remain after cleanup.');
  const remaining = await Promise.all([assetRef.get(), audioRef.get(), transcriptionRef.get(), transcriptRef.get(), transcriptionRef.collection('chunks').get()]);
  if (remaining.slice(0, 4).some(snapshot => (snapshot as FirebaseFirestore.DocumentSnapshot).exists) || !(remaining[4] as FirebaseFirestore.QuerySnapshot).empty) throw new Error('Derivative documents remain after cleanup.');
  if ((await usageRef.get()).data()?.bytes !== 0) throw new Error('Storage quota was not released.');
  console.log('PASS: deployed cleanup removed source/audio/transcript/chunk jobs and released storage quota.');
} finally {
  await projectRef.delete();
  await bucket.deleteFiles({ prefix: audioPrefix });
  await bucket.file(sourcePath).delete({ ignoreNotFound: true });
  await adminFirestore.recursiveDelete(transcriptionRef);
  await Promise.all([assetRef.delete(), audioRef.delete(), transcriptRef.delete(), usageRef.delete(), jobRef.delete()]);
}
