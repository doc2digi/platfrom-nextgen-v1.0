import { test } from 'node:test';
import assert from 'node:assert/strict';
import { managedUpload, queueVideoCleanup, processVideoCleanup, QUIET_MS } from '../src/cleanup.mjs';
function database(initial = {}) {
  const records = new Map(Object.entries(initial));
  let serial = Promise.resolve();
  const ref = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), delete: async () => records.delete(path), get: async () => ({ ref: ref(path), id: path.split('/').at(-1), data: () => structuredClone(records.get(path)) }) });
  const collection = (name, filters = []) => ({ doc: id => ref(`${name}/${id}`), where: (field, op, value) => collection(name, [...filters, [field, op, value]]), limit: () => collection(name, filters), get: async () => ({ docs: await Promise.all([...records].filter(([path, value]) => path.startsWith(`${name}/`) && path.slice(name.length + 1).indexOf('/') < 0 && filters.every(([field, op, expected]) => {
    const actual = field.split('.').reduce((object, key) => object?.[key], value);
    return op === '>=' ? actual >= expected : op === '<=' ? actual <= expected : actual === expected;
  })).map(([path]) => ref(path).get())) }) });

  const db = { collection, recursiveDelete: async target => { for (const key of records.keys()) if (key === target.path || key.startsWith(target.path + '/')) records.delete(key); }, runTransaction(callback) {
    const task = serial.then(async () => {
      const writes = [];
      const result = await callback({ get: target => target.get(), delete: target => writes.push(() => records.delete(target.path)), set: (target, value) => writes.push(() => records.set(target.path, structuredClone(value))), update: (target, patch) => writes.push(() => records.set(target.path, { ...records.get(target.path), ...structuredClone(patch) })) });
      writes.forEach(write => write()); return result;
    });
    serial = task.catch(() => {}); return task;
  } };
  return { db, records, ref };
}

const id = '12345678-1234-1234-1234-123456789abc';
const mediaPath = `lesson-videos/individual_u/${id}`;
const url = `https://firebasestorage.googleapis.com/v0/b/bucket/o/${encodeURIComponent(mediaPath)}?alt=media&token=private`;
function fixture() {
  const state = database({
    [`videoUploads/${id}`]: { uid: 'u', workspaceKey: 'individual_u', path: mediaPath, url, size: 100, status: 'ready', completedAt: Date.now() - 3600000, writeGrantExpiresAt: 1 },
    [`videoAudioJobs/${id}`]: { status: 'running', runId: 'old', recoverAt: Date.now() + 1000 },
    [`videoTranscriptionJobs/${id}`]: { status: 'running', runId: 'old' },
    [`videoTranscriptionJobs/${id}/chunks/0`]: { segments: [] },
    [`videoTranscripts/${id}`]: { segments: [] },
    'videoStorageUsage/individual_u': { bytes: 250 },
    'videoTranscriptionUsage/individual_u_month': { seconds: 600 },
  });
  const deleted = [];
  const bucket = { name: 'bucket', deleteFiles: async options => deleted.push(options.prefix), file: path => ({ delete: async () => deleted.push(path) }) };
  return { ...state, bucket, deleted, job: state.ref(`videoCleanupJobs/${id}`) };
}

test('only exact managed bucket paths can become cleanup candidates', async () => {
  assert.equal(managedUpload(url, 'bucket').id, id);
  for (const other of [url.replace('/b/bucket/', '/b/other/'), 'https://youtube.com/video', url.replace('lesson-videos', 'lesson-audio'), url.replace('https:', 'http:')]) assert.equal(managedUpload(other, 'bucket'), null);
  const state = fixture();
  await queueVideoCleanup(state.db, 'bucket', url.replace('individual_u', 'individual_v'));
  assert.equal(state.records.has(`videoCleanupJobs/${id}`), false);
});

test('deletion fences running workers, waits, removes derivatives and refunds storage exactly once', async () => {
  const { db, records, bucket, deleted, job } = fixture();
  await queueVideoCleanup(db, 'bucket', url);
  const now = Date.now() + 100;
  await processVideoCleanup(db, bucket, job, now);
  assert.equal(records.get(`videoUploads/${id}`).status, 'deleting');
  assert.equal(records.get(`videoAudioJobs/${id}`).error, 'VIDEO_DELETED');
  assert.equal(records.get(`videoTranscriptionJobs/${id}`).status, 'failed');
  assert.equal(deleted.length, 0);
  await processVideoCleanup(db, bucket, job, now + QUIET_MS - 1);
  assert.equal(deleted.length, 0);
  await processVideoCleanup(db, bucket, job, now + QUIET_MS + 1);
  await processVideoCleanup(db, bucket, job, now + QUIET_MS + 2);
  assert.deepEqual(deleted, [`lesson-audio/individual_u/${id}/`, mediaPath]);
  assert.equal(records.get('videoStorageUsage/individual_u').bytes, 150);
  assert.equal(records.get('videoTranscriptionUsage/individual_u_month').seconds, 600);
  for (const collection of ['videoUploads', 'videoAudioJobs', 'videoTranscriptionJobs', 'videoTranscripts']) assert.equal(records.has(`${collection}/${id}`), false);
  assert.equal(records.has(`videoTranscriptionJobs/${id}/chunks/0`), false);
  assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'completed');
  await queueVideoCleanup(db, 'bucket', url);
  assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'completed');
});

test('projects, templates and published versions preserve shared media, including different tokens', async () => {
  for (const collection of ['projects', 'projectTemplates', 'publishedVideoDeployments']) {
    const { db, records, bucket, deleted, job } = fixture();
    records.set(`${collection}/other`, collection === 'publishedVideoDeployments' ? { status: 'archived', manifest: { media: { url: url.replace('private', 'other-token') } } } : { videoUrl: url.replace('private', 'other-token') });
    await queueVideoCleanup(db, 'bucket', url);
    await processVideoCleanup(db, bucket, job, Date.now() + 100);
    assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'retained');
    assert.equal(records.get(`videoUploads/${id}`).status, 'ready');
    assert.equal(deleted.length, 0);
    records.delete(`${collection}/other`);
    await queueVideoCleanup(db, 'bucket', url);
    await processVideoCleanup(db, bucket, job, Date.now() + 200);
    assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'quiescing');
  }
});

test('signed upload grant expiry delays deletion beyond worker quiescence', async () => {
  const { db, records, bucket, job } = fixture();
  const now = Date.now() + 100;
  records.get(`videoUploads/${id}`).writeGrantExpiresAt = now + 1800000;
  await queueVideoCleanup(db, 'bucket', url);
  await processVideoCleanup(db, bucket, job, now);
  assert.equal(records.get(`videoCleanupJobs/${id}`).dueAt, now + 1860000);
});

test('partial storage failure retries without returning quota early or duplicating refunds', async () => {
  const { db, records, bucket, job } = fixture();
  await queueVideoCleanup(db, 'bucket', url);
  const now = Date.now() + 100;
  await processVideoCleanup(db, bucket, job, now);
  const original = bucket.file;
  bucket.file = () => ({ delete: async () => { throw new Error('storage unavailable'); } });
  await processVideoCleanup(db, bucket, job, now + QUIET_MS + 1);
  assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'retry');
  assert.equal(records.get('videoStorageUsage/individual_u').bytes, 250);
  bucket.file = original;
  await processVideoCleanup(db, bucket, job, now + 2 * QUIET_MS);
  assert.equal(records.get('videoStorageUsage/individual_u').bytes, 150);
});

test('a new reference while workers wind down retains files and cannot bypass the quiet period', async () => {
  const { db, records, bucket, deleted, job } = fixture();
  const now = Date.now() + 100;
  await queueVideoCleanup(db, 'bucket', url);
  await processVideoCleanup(db, bucket, job, now);
  records.set('projects/new', { videoUrl: url });
  await processVideoCleanup(db, bucket, job, now + QUIET_MS + 1);
  assert.equal(deleted.length, 0);
  assert.equal(records.get(`videoCleanupJobs/${id}`).status, 'retained');
});
