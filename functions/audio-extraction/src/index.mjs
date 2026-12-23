import { queueVideoCleanup, recoverVideoCleanup } from './cleanup.mjs';
import { defineSecret } from 'firebase-functions/params';
import { queueTranscriptionJob, processTranscriptionJob, TranscriptionError } from './transcription.mjs';
const groqKey = defineSecret('GROQ_API_KEY');
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import ffmpegPath from 'ffmpeg-static';
import { processJob, recoverJobs } from './worker.mjs';

initializeApp();
const storageBucket = () => process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app';
const db = () => getFirestore();

export const extractUploadedVideoAudio = onDocumentWritten({
  document: 'videoAudioJobs/{uploadId}', database: '(default)', region: 'asia-south1',
  memory: '8GiB', cpu: 2, concurrency: 1, maxInstances: 2, minInstances: 0,
  timeoutSeconds: 540, retry: true,
}, async event => {
  // Only queued state changes can launch work; progress writes are ignored.
  if (event.data?.after.data()?.status !== 'queued') return;
  await processJob({ db: db(), bucket: getStorage().bucket(storageBucket()), ref: event.data.after.ref, binary: ffmpegPath });
});

export const recoverVideoAudioJobs = onSchedule({
  schedule: 'every 5 minutes', region: 'asia-south1', timeZone: 'UTC',
  memory: '256MiB', maxInstances: 1, timeoutSeconds: 120,
}, async () => { await recoverJobs(db(), getStorage().bucket(storageBucket())); });

// The API key is supplied by Secret Manager, never by the browser.
export const queueUploadedVideoTranscription = onDocumentWritten({
  document: 'videoAudioJobs/{uploadId}', database: '(default)', region: 'asia-south1',
  memory: '256MiB', maxInstances: 2, timeoutSeconds: 120, retry: true,
}, async event => {
  if (event.data?.after.data()?.status !== 'completed') return;
  try { await queueTranscriptionJob(db(), storageBucket(), event.params.uploadId); }
  catch (error) {
    if (!(error instanceof TranscriptionError) || !error.permanent) throw error;
    console.error('Cannot queue transcription', { uploadId: event.params.uploadId, code: error.message });
  }
});

export const transcribeUploadedVideoAudio = onDocumentWritten({
  document: 'videoTranscriptionJobs/{uploadId}', database: '(default)', region: 'asia-south1',
  memory: '512MiB', concurrency: 1, maxInstances: 1, timeoutSeconds: 300,
  retry: true, secrets: [groqKey],
}, async event => {
  if (event.data?.after.data()?.status !== 'queued') return;
  await processTranscriptionJob({ db: db(), bucket: getStorage().bucket(storageBucket()), ref: event.data.after.ref, key: groqKey.value() });
});

export const recoverVideoTranscriptionJobs = onSchedule({
  schedule: 'every 5 minutes', region: 'asia-south1', timeZone: 'UTC',
  memory: '256MiB', maxInstances: 1, timeoutSeconds: 120,
}, async () => { await recoverJobs(db(), null, 'videoTranscriptionJobs'); });

// Also handles replacing a source video, template removal and platform deletes.
const cleanupCandidate = field => async event => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const oldUrl = field === 'publication' ? before?.manifest?.media?.url : before?.videoUrl;
  const newUrl = field === 'publication' ? after?.manifest?.media?.url : after?.videoUrl;
  if (oldUrl && oldUrl !== newUrl) await queueVideoCleanup(db(), storageBucket(), oldUrl);
};
const cleanupTriggerOptions = document => ({ document, database: '(default)', region: 'asia-south1', memory: '256MiB', maxInstances: 2, timeoutSeconds: 120, retry: true });
export const cleanupDeletedProjectVideo = onDocumentWritten(cleanupTriggerOptions('projects/{projectId}'), cleanupCandidate('project'));
export const cleanupDeletedTemplateVideo = onDocumentWritten(cleanupTriggerOptions('projectTemplates/{templateId}'), cleanupCandidate('project'));
export const cleanupDeletedPublicationVideo = onDocumentWritten(cleanupTriggerOptions('publishedVideoDeployments/{deploymentId}'), cleanupCandidate('publication'));
export const recoverDeletedVideoCleanup = onSchedule({
  schedule: 'every 5 minutes', region: 'asia-south1', timeZone: 'UTC', memory: '512MiB', concurrency: 1, maxInstances: 1, timeoutSeconds: 540,
}, async () => { await recoverVideoCleanup(db(), getStorage().bucket(storageBucket())); });
