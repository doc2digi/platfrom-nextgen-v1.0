import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mock = vi.hoisted(() => ({ records: new Map<string, any>(), serial: Promise.resolve() as Promise<any>, signed: vi.fn(), metadata: vi.fn(), download: vi.fn(), setMetadata: vi.fn(), remove: vi.fn(), rate: vi.fn() }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../aiSharedStore', () => ({ consumeSharedRateLimit: mock.rate }));
vi.mock('firebase-admin/storage', () => ({ getStorage: () => ({ bucket: () => ({ name: 'test-bucket', file: () => ({ getSignedUrl: mock.signed, getMetadata: mock.metadata, download: mock.download, setMetadata: mock.setMetadata, delete: mock.remove }) }) }) }));
vi.mock('../firebaseRuntime', () => {
  const doc = (path: string): any => ({ path, get: async () => ({ id: path.split('/').at(-1), ref: doc(path), data: () => mock.records.get(path) }), update: async (data: any) => mock.records.set(path, { ...mock.records.get(path), ...data }) });
  const collection = (path: string, filters: any[] = []): any => ({
    doc: (id: string) => doc(`${path}/${id}`),
    where: (key: string, op: string, value: any) => collection(path, [...filters, [key, op, value]]),
    limit: () => collection(path, filters),
    get: async () => ({ docs: await Promise.all([...mock.records].filter(([key, data]) => key.startsWith(`${path}/`) && filters.every(([field, op, value]) => op === '<' ? data[field] < value : data[field] === value)).map(([key]) => doc(key).get())) }),
  });
  return { adminFirestore: { collection, runTransaction: (callback: any) => {
    const task = mock.serial.then(async () => {
      const writes: (() => void)[] = [];
      const result = await callback({ get: (ref: any) => ref.get(), set: (ref: any, data: any) => writes.push(() => mock.records.set(ref.path, data)), create: (ref: any, data: any) => writes.push(() => mock.records.set(ref.path, data)), update: (ref: any, data: any) => writes.push(() => mock.records.set(ref.path, { ...mock.records.get(ref.path), ...data })) });
      writes.forEach(write => write()); return result;
    });
    mock.serial = task.catch(() => {}); return task;
  } } };
});
import { registerVideoUploadRoutes, cleanupExpiredVideoUploads } from '../videoUploadRoutes';
import { uploadLimits } from '../../../../domain/src/billing/uploads';
const routes = new Map<string, any>();
registerVideoUploadRoutes({ get: (path: string, ...handlers: any[]) => routes.set(`GET ${path}`, handlers.at(-1)), post: (path: string, ...handlers: any[]) => routes.set(`POST ${path}`, handlers.at(-1)) } as unknown as Express);
async function call(path = 'POST /api/video-uploads', body: any = { size: 100, contentType: 'video/mp4' }, user: any = { uid: 'teacher', role: 'individual_creator' }, id = '') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  await routes.get(path)({ user, body, params: { id } }, res, next);
  return { res, next, data: res.json.mock.calls[0]?.[0] };
}
beforeEach(() => {
  mock.records.clear(); mock.serial = Promise.resolve();
  vi.clearAllMocks();
  mock.rate.mockResolvedValue(true); mock.signed.mockResolvedValue(['https://signed-upload']);
  mock.metadata.mockResolvedValue([{ size: 100, contentType: 'video/mp4' }]);
  mock.download.mockResolvedValue([Buffer.from('0000ftypisom')]); mock.setMetadata.mockResolvedValue([]); mock.remove.mockResolvedValue([]);
  mock.records.set('billingSubscriptions/individual_teacher', { status: 'active', planId: 'creator', currentEnd: Date.now() + 60_000 });
});
test('learners cannot reserve storage and free or expired subscriptions cannot upload', async () => {
  expect((await call(undefined, undefined, { uid: 'teacher', role: 'individual_learner' })).res.status).toHaveBeenCalledWith(403);
  mock.records.delete('billingSubscriptions/individual_teacher');
  expect((await call()).data.error).toBe('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  mock.records.set('billingSubscriptions/individual_teacher', { status: 'active', planId: 'academy', currentEnd: Date.now() - 1 });
  expect((await call()).data.error).toBe('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  expect(mock.signed).not.toHaveBeenCalled();
});
test('concurrent reservations cannot overrun shared quota', async () => {
  mock.records.set('videoStorageUsage/individual_teacher', { bytes: uploadLimits.creator.storageBytes - 100 });
  const results = await Promise.all([call(), call()]);
  expect(results.filter(result => result.data?.id)).toHaveLength(1);
  expect(results.filter(result => result.data?.error === 'VIDEO_STORAGE_LIMIT')).toHaveLength(1);
  expect(mock.records.get('videoStorageUsage/individual_teacher').bytes).toBe(uploadLimits.creator.storageBytes);
  expect(mock.signed.mock.calls[0][0].extensionHeaders).toEqual({ 'content-length': '100', 'x-goog-if-generation-match': '0' });
});

test('platform admins can upload without a subscription and retain bounded personal storage', async () => {
  const user = { uid: 'admin', role: 'platform_admin', orgId: 'stale-org' };
  const limits = await call('GET /api/video-uploads/limits', undefined, user);
  expect(limits.data).toMatchObject({ planId: 'organisation', ...uploadLimits.organisation, usedBytes: 0 });
  const upload = await call(undefined, undefined, user);
  expect(upload.data.id).toBeTruthy();
  expect(mock.records.get(`videoUploads/${upload.data.id}`).workspaceKey).toBe('individual_admin');
  expect(mock.records.get('videoStorageUsage/individual_admin').bytes).toBe(100);
  mock.records.set('videoStorageUsage/individual_admin', { bytes: uploadLimits.organisation.storageBytes });
  expect((await call(undefined, undefined, user)).data.error).toBe('VIDEO_STORAGE_LIMIT');
  expect((await call(undefined, { size: uploadLimits.organisation.maxFileBytes + 1, contentType: 'video/mp4' }, user)).data.error).toBe('VIDEO_UPLOAD_SIZE');
});

test('organization admins use their workspace subscription rather than a personal subscription', async () => {
  const user = { uid: 'teacher', role: 'organization_admin', orgId: 'school' };
  mock.records.set('billingSubscriptions/organization_school', { status: 'active', planId: 'organisation', currentEnd: Date.now() + 60_000 });
  expect((await call('GET /api/video-uploads/limits', undefined, user)).data.planId).toBe('organisation');
  const upload = await call(undefined, undefined, user);
  expect(upload.data.id).toBeTruthy();
  expect(mock.records.get('videoStorageUsage/organization_school').bytes).toBe(100);
  expect(mock.records.has('videoStorageUsage/individual_teacher')).toBe(false);
});

test.each(['organization_admin', 'organization_creator'])('%s cannot borrow a personal subscription or upload with missing/expired organization billing', async role => {
  const user = { uid: 'teacher', role, orgId: 'school' };
  expect((await call('GET /api/video-uploads/limits', undefined, user)).data).toMatchObject({ workspaceKind: 'organization', maxFileBytes: 0 });
  expect((await call(undefined, undefined, user)).data.error).toBe('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  mock.records.set('billingSubscriptions/organization_school', { status: 'active', planId: 'organisation', currentEnd: Date.now() - 1 });
  expect((await call(undefined, undefined, user)).data.error).toBe('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  expect(mock.signed).not.toHaveBeenCalled();
});

test('organization subscription is rechecked transactionally before quota is reserved', async () => {
  mock.records.set('billingSubscriptions/organization_school', { status: 'active', planId: 'organisation', currentEnd: Date.now() + 60_000 });
  mock.signed.mockImplementationOnce(async () => {
    mock.records.delete('billingSubscriptions/organization_school');
    return ['https://signed-upload'];
  });
  expect((await call(undefined, undefined, { uid: 'teacher', role: 'organization_admin', orgId: 'school' })).data.error).toBe('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  expect(mock.records.has('videoStorageUsage/organization_school')).toBe(false);
});
test('signing failure does not consume quota', async () => {
  mock.signed.mockRejectedValueOnce(new Error('Signing unavailable'));
  expect((await call()).next).toHaveBeenCalled();
  expect(mock.records.has('videoStorageUsage/individual_teacher')).toBe(false);
});
test('completion rejects another creator and wrong container; successful retry is idempotent', async () => {
  const { data } = await call();
  const complete = (user?: any) => call('POST /api/video-uploads/:id/complete', {}, user, data.id);
  expect((await complete({ uid: 'other', role: 'individual_creator' })).res.status).toHaveBeenCalledWith(404);
  mock.download.mockResolvedValueOnce([Buffer.from('<html>bad')]);
  expect((await complete()).res.status).toHaveBeenCalledWith(400);
  const first = await complete(); const second = await complete();
  expect(first.data.url).toContain('alt=media&token='); expect(second.data).toEqual(first.data);
  expect(mock.setMetadata).toHaveBeenCalledTimes(1);
  expect(first.data.audioJobId).toBe(data.id);
  expect(mock.records.get(`videoAudioJobs/${data.id}`)).toMatchObject({ status: 'queued', uid: 'teacher', workspaceKey: 'individual_teacher', sourcePath: `lesson-videos/individual_teacher/${data.id}`, attempts: 0 });
  expect([...mock.records.keys()].filter(key => key.startsWith('videoAudioJobs/'))).toHaveLength(1);
});

test('audio status requires ownership and does not expose private storage locations', async () => {
  mock.records.set('videoAudioJobs/job', { uid: 'teacher', workspaceKey: 'individual_teacher', status: 'completed', stage: 'completed', attempts: 1, sourcePath: 'secret', output: { durationSeconds: 30, chunks: [{ path: 'private-audio' }] } });
  const owner = await call('GET /api/video-uploads/:id/audio', undefined, undefined, 'job');
  expect(owner.data.status).toBe('completed');
  expect(owner.data.durationSeconds).toBe(30);
  expect(owner.data.sourcePath).toBeUndefined(); expect(owner.data.output).toBeUndefined();
  expect((await call('GET /api/video-uploads/:id/audio', undefined, { uid: 'other', role: 'individual_creator' }, 'job')).res.status).toHaveBeenCalledWith(404);
});
test('expired abandoned uploads release quota once, only after write grant expires', async () => {
  const { data } = await call();
  await cleanupExpiredVideoUploads();
  expect(mock.remove).not.toHaveBeenCalled();
  mock.records.get(`videoUploads/${data.id}`).expiresAt = Date.now() - 120_000;
  await cleanupExpiredVideoUploads(); await cleanupExpiredVideoUploads();
  expect(mock.remove).toHaveBeenCalledTimes(1);
  expect(mock.records.get('videoStorageUsage/individual_teacher').bytes).toBe(0);
});

test('transcripts require creator ownership and current workspace', async () => {
  mock.records.set('videoTranscripts/job', { uid: 'teacher', workspaceKey: 'individual_teacher', segments: [{ startTime: 1, endTime: 2, text: 'Hello' }], model: 'private' });
  expect((await call('GET /api/video-uploads/:id/transcript', undefined, undefined, 'job')).data.segments).toHaveLength(1);
  expect((await call('GET /api/video-uploads/:id/transcript', undefined, { uid: 'other', role: 'individual_creator' }, 'job')).res.status).toHaveBeenCalledWith(404);
  expect((await call('GET /api/video-uploads/:id/transcript', undefined, { uid: 'teacher', role: 'organization_creator', orgId: 'different' }, 'job')).res.status).toHaveBeenCalledWith(404);
  expect((await call('POST /api/video-uploads/:id/transcription', {}, undefined, 'other')).res.status).toHaveBeenCalledWith(404);
});

test('transcription queue is idempotent and exposes only sanitized status', async () => {
  mock.records.set('videoUploads/job', { uid: 'teacher', workspaceKey: 'individual_teacher', status: 'ready' });
  mock.records.set('videoAudioJobs/job', { uid: 'teacher', workspaceKey: 'individual_teacher', status: 'completed', runId: 'run', output: { bucket: 'test-bucket', durationSeconds: 30, chunks: [{ index: 0, path: 'lesson-audio/individual_teacher/job/run/0.mp3', startSeconds: 0, endSeconds: 30, bytes: 100 }] } });
  const first = await call('POST /api/video-uploads/:id/transcription', {}, undefined, 'job');
  expect(first.data).toEqual({ status: 'queued', error: null });
  expect((await call('POST /api/video-uploads/:id/transcription', {}, undefined, 'job')).data).toEqual(first.data);
  const usage = [...mock.records].find(([key]) => key.startsWith('videoTranscriptionUsage/'));
  expect(usage?.[1].seconds).toBe(30);
  const status = await call('GET /api/video-uploads/:id/audio', undefined, undefined, 'job');
  expect(status.data.transcription).toMatchObject({ status: 'queued', nextChunk: 0, chunkCount: 1 });
  expect(status.data.transcription.audioRunId).toBeUndefined();
});
