import { queueTranscriptionJob, TranscriptionError } from '../../../../functions/audio-extraction/src/transcription.mjs';
import { randomUUID } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import type { Express, NextFunction, Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { activeEntitlement, workspaceKey, type Workspace } from './entitlements';
import { uploadLimits, validateVideoUpload } from '../../../domain/src/billing/uploads';
import { consumeSharedRateLimit } from './aiSharedStore';
import type { PlanId } from '../../../domain/src/billing/plans';

// Roles come from server authentication, never from the upload request body.
function uploadPlan(req: AuthenticatedRequest, subscriptionPlan: PlanId): PlanId {
  return req.user!.role === 'platform_admin' ? 'organisation' : subscriptionPlan;
}

const bucket = () => getStorage().bucket(process.env.VIDEO_STORAGE_BUCKET || 'vidinteract.firebasestorage.app');
const assetRef = (id: string) => adminFirestore.collection('videoUploads').doc(id);
const usageRef = (key: string) => adminFirestore.collection('videoStorageUsage').doc(key);
const audioJobRef = (id: string) => adminFirestore.collection('videoAudioJobs').doc(id);

async function completeAndQueueAudio(id: string, url: string, generation?: string) {
  await adminFirestore.runTransaction(async tx => {
    const [snapshot, job] = await Promise.all([tx.get(assetRef(id)), tx.get(audioJobRef(id))]);
    const asset = snapshot.data();
    if (!asset || !['pending', 'ready'].includes(asset.status)) throw new Error('UPLOAD_NOT_READY');
    if (asset.status === 'pending' && asset.expiresAt < Date.now()) throw new Error('UPLOAD_NOT_READY');
    const sourceGeneration = generation || asset.generation || '';
    tx.update(assetRef(id), { status: 'ready', url, generation: sourceGeneration, completedAt: asset.completedAt || Date.now(), expiresAt: Number.MAX_SAFE_INTEGER });
    if (!job.data()) tx.create(audioJobRef(id), {
      schemaVersion: 1, uploadId: id, uid: asset.uid, workspaceKey: asset.workspaceKey,
      sourceBucket: bucket().name, sourcePath: asset.path, sourceGeneration,
      status: 'queued', stage: 'queued', attempts: 0, createdAt: Date.now(), updatedAt: Date.now(),
      recoverAt: Date.now() + 12 * 60_000, nextAttemptAt: 0,
    });
  });
}
const messages: Record<string, string> = {
  VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION: 'Video file uploads require an active Creator, Academy, or Organisation subscription for this workspace. Organization accounts use the organization subscription.',
  VIDEO_UPLOAD_SIZE: 'This file exceeds your plan’s per-file limit.',
  VIDEO_UPLOAD_TYPE: 'Choose an MP4 or WebM video.',
  VIDEO_STORAGE_LIMIT: 'Your workspace storage limit has been reached.',
};

// Failed/abandoned uploads remain charged until the signed write grant has
// expired, so quota cannot be recycled while an old grant is still usable.
export async function cleanupExpiredVideoUploads() {
  // One indexed range query avoids requiring a composite index deployment.
  const pending = await adminFirestore.collection('videoUploads').where('expiresAt', '<', Date.now() - 60_000).limit(50).get();
  for (const doc of pending.docs) {
    const record = doc.data();
    if (record.status !== 'pending' || record.expiresAt + 60_000 > Date.now()) continue;
    await bucket().file(record.path).delete({ ignoreNotFound: true });
    await adminFirestore.runTransaction(async tx => {
      const [asset, usage] = await Promise.all([tx.get(doc.ref), tx.get(usageRef(record.workspaceKey))]);
      if (asset.data()?.status !== 'pending') return;
      tx.update(doc.ref, { status: 'expired', expiresAt: Number.MAX_SAFE_INTEGER });
      tx.set(usageRef(record.workspaceKey), { bytes: Math.max(0, Number(usage.data()?.bytes || 0) - record.size) });
    });
  }
}

export function registerVideoUploadRoutes(app: Express) {
  const guard = (handler: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) =>
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin'].includes(req.user!.role)) return res.status(403).json({ message: 'Creator access is required.' });
        await handler(req, res);
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (error instanceof TranscriptionError) return res.status(409).json({ error: code, message: 'Audio is not ready for transcription.' });
        if (messages[code]) return res.status(code === 'VIDEO_UPLOAD_TYPE' || code === 'VIDEO_UPLOAD_SIZE' ? 400 : 403).json({ error: code, message: messages[code] });
        next(error);
      }
    };
  const workspace = (req: AuthenticatedRequest): Workspace => req.user!.role !== 'platform_admin' && req.user!.orgId
    ? { kind: 'organization', id: req.user!.orgId }
    : { kind: 'individual', id: req.user!.uid };

  app.get('/api/video-uploads/limits', authenticateServerUser, guard(async (req, res) => {
    const owner = workspace(req);
    const { plan } = await activeEntitlement(owner);
    const usage = await usageRef(workspaceKey(owner)).get();
    const planId = uploadPlan(req, plan.id);
    res.json({ planId, workspaceKind: owner.kind, ...uploadLimits[planId], usedBytes: Number(usage.data()?.bytes || 0) });
  }));

  app.get('/api/video-uploads/:id/audio', authenticateServerUser, guard(async (req, res) => {
    const job = (await audioJobRef(String(req.params.id)).get()).data();
    if (!job || job.uid !== req.user!.uid || job.workspaceKey !== workspaceKey(workspace(req))) return res.status(404).json({ message: 'Audio job not found.' });
    const transcription = (await adminFirestore.collection('videoTranscriptionJobs').doc(String(req.params.id)).get()).data();
    res.json({ transcription: transcription ? { status: transcription.status, error: transcription.error || null, nextChunk: transcription.nextChunk || 0, chunkCount: transcription.chunkCount || 0, segmentCount: transcription.segmentCount || 0 } : null, id: req.params.id, status: job.status, stage: job.stage, attempts: job.attempts,
      processedChunks: job.processedChunks || 0, chunkCount: job.chunkCount || 0,
      error: job.error || null, durationSeconds: job.output?.durationSeconds || null,
      updatedAt: job.updatedAt });
  }));

  app.get('/api/video-uploads/:id/transcript', authenticateServerUser, guard(async (req, res) => {
    const transcript = (await adminFirestore.collection('videoTranscripts').doc(String(req.params.id)).get()).data();
    if (!transcript || transcript.uid !== req.user!.uid || transcript.workspaceKey !== workspaceKey(workspace(req))) return res.status(404).json({ message: 'Transcript not found.' });
    res.json({ segments: transcript.segments, language: transcript.language, durationSeconds: transcript.durationSeconds });
  }));

  app.post('/api/video-uploads/:id/transcription', authenticateServerUser, guard(async (req, res) => {
    const id = String(req.params.id);
    const asset = (await assetRef(id).get()).data();
    if (!asset || asset.uid !== req.user!.uid || asset.workspaceKey !== workspaceKey(workspace(req))) return res.status(404).json({ message: 'Upload not found.' });
    if (!await consumeSharedRateLimit(`video-transcription:${req.user!.uid}`, 10)) return res.status(429).json({ message: 'Too many attempts. Try again shortly.' });
    const job = await queueTranscriptionJob(adminFirestore, bucket().name, id);
    res.json({ status: job.status, error: job.error || null });
  }));

  app.post('/api/video-uploads', authenticateServerUser, guard(async (req, res) => {
    if (!await consumeSharedRateLimit(`video-upload:${req.user!.uid}`, 10)) return res.status(429).json({ message: 'Too many upload attempts. Try again shortly.' });
    const owner = workspace(req);
    const key = workspaceKey(owner);
    const size = req.body?.size;
    const contentType = String(req.body?.contentType || '');
    const { plan } = await activeEntitlement(owner);
    const planId = uploadPlan(req, plan.id);
    validateVideoUpload(planId, size, contentType, 0);
    await cleanupExpiredVideoUploads();
    const id = randomUUID();
    const path = `lesson-videos/${key}/${id}`;
    const expiresAt = Date.now() + 30 * 60_000;
    // Signing occurs before reserving quota; a signing failure cannot consume it.
    // The signed length enforces the exact reserved size at the storage edge.
    // Generation zero makes this a single-create grant (no overwrite/replay).
    const [uploadUrl] = await bucket().file(path).getSignedUrl({
      version: 'v4', action: 'write', expires: expiresAt, contentType,
      extensionHeaders: { 'content-length': String(size), 'x-goog-if-generation-match': '0' },
    });
    await adminFirestore.runTransaction(async tx => {
      const [usage, subscription] = await Promise.all([
        tx.get(usageRef(key)), tx.get(adminFirestore.collection('billingSubscriptions').doc(key)),
      ]);
      const state = subscription.data();
      const currentPlan = state?.status === 'active' && Number(state.currentEnd) > Date.now() ? state.planId : 'free';
      if (uploadPlan(req, currentPlan) !== planId) throw new Error('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
      const bytes = Number(usage.data()?.bytes || 0);
      validateVideoUpload(planId, size, contentType, bytes);
      tx.set(usageRef(key), { bytes: bytes + size });
      tx.create(assetRef(id), { uid: req.user!.uid, workspaceKey: key, path, size, contentType, expiresAt, writeGrantExpiresAt: expiresAt, status: 'pending', name: String(req.body?.name || 'Video').slice(0, 200) });
    });
    res.json({ id, uploadUrl });
  }));

  app.post('/api/video-uploads/:id/complete', authenticateServerUser, guard(async (req, res) => {
    const ref = assetRef(String(req.params.id));
    const snap = await ref.get();
    const asset = snap.data();
    if (!asset || asset.uid !== req.user!.uid || asset.workspaceKey !== workspaceKey(workspace(req))) return res.status(404).json({ message: 'Upload not found.' });
    if (asset.status === 'ready') {
      await completeAndQueueAudio(snap.id, asset.url);
      return res.json({ url: asset.url, audioJobId: snap.id });
    }
    if (asset.status !== 'pending' || asset.expiresAt < Date.now()) return res.status(409).json({ message: 'Upload expired. Please upload again.' });
    const file = bucket().file(asset.path);
    const [metadata] = await file.getMetadata();
    if (Number(metadata.size) !== asset.size || metadata.contentType !== asset.contentType) return res.status(400).json({ message: 'Uploaded file does not match the authorized size and type.' });
    // Validate the container signature; MIME declarations alone are insufficient.
    const [header] = await file.download({ start: 0, end: 31 });
    const valid = asset.contentType === 'video/mp4'
      ? header.subarray(4, 8).toString() === 'ftyp'
      : header.subarray(0, 4).toString('hex') === '1a45dfa3';
    if (!valid) return res.status(400).json({ message: 'The file is not a valid MP4 or WebM container.' });
    // A deterministic per-asset token keeps retries/concurrent completion stable.
    const token = snap.id;
    await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: token }, cacheControl: 'private, max-age=3600' });
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket().name}/o/${encodeURIComponent(asset.path)}?alt=media&token=${token}`;
    await completeAndQueueAudio(snap.id, url, String(metadata.generation || ''));
    res.json({ url, audioJobId: snap.id });
  }));
}
