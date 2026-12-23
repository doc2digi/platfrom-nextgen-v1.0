import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimJob, updateOwnedJob, recoverJobs, processJob } from '../src/worker.mjs';
import { Readable, Writable } from 'node:stream';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PermanentExtractionError } from '../src/extract.mjs';

function database(initial = {}) {
  const records = new Map(Object.entries(initial));
  let serial = Promise.resolve();
  const ref = id => ({ id, get: async () => ({ id, ref: ref(id), data: () => records.get(id) }) });
  const db = {
    collection: name => ({
      doc: id => ref(name === 'videoUploads' ? `asset:${id}` : id),
      where: (_key, _op, at) => ({
        limit: () => ({
          get: async () => ({ docs: await Promise.all([...records].filter(([, job]) => job.recoverAt <= at).map(([id]) => ref(id).get())) }),
        }),
      }),
    }),
    runTransaction(callback) {
      const work = serial.then(async () => {
        const writes = [];
        const result = await callback({ get: target => target.get(), update: (target, patch) => writes.push(() => records.set(target.id, { ...records.get(target.id), ...patch })) });
        writes.forEach(write => write()); return result;
      });
      serial = work.catch(() => {}); return work;
    },
  };
  return { records, ref, db };
}
test('duplicate Firestore deliveries claim a job only once', async () => {
  const { db, ref, records } = database({ video: { status: 'queued', attempts: 0 } });
  const claimed = await Promise.all([claimJob(db, ref('video'), 'first'), claimJob(db, ref('video'), 'second')]);
  assert.equal(claimed.filter(Boolean).length, 1);
  assert.equal(records.get('video').attempts, 1);
});
test('stale workers cannot overwrite a newer lease or completed output', async () => {
  const { db, ref, records } = database({ video: { status: 'running', runId: 'new' } });
  assert.equal(await updateOwnedJob(db, ref('video'), 'old', { status: 'failed' }), false);
  assert.equal(records.get('video').status, 'running');
  records.set('video', { status: 'completed', runId: 'new' });
  assert.equal(await updateOwnedJob(db, ref('video'), 'new', { status: 'failed' }), false);
});
test('retries respect the delay and have a hard attempt limit', async () => {
  const { db, ref, records } = database({ video: { status: 'queued', nextAttemptAt: 2000, attempts: 2 } });
  assert.equal(await claimJob(db, ref('video'), 'first', 1000), null);
  assert.equal((await claimJob(db, ref('video'), 'first', 3000)).attempts, 3);
  records.set('video', { status: 'queued', attempts: 3 });
  assert.equal(await claimJob(db, ref('video'), 'second'), null);
  assert.equal(records.get('video').status, 'failed');
});
test('recovery requeues timed-out jobs and stops exhausted jobs', async () => {
  const { db, records } = database({
    stale: { status: 'running', attempts: 1, recoverAt: 0 },
    exhausted: { status: 'running', attempts: 3, recoverAt: 0 },
    healthy: { status: 'running', attempts: 1, recoverAt: Date.now() + 100000 },
  });
  await recoverJobs(db);
  assert.equal(records.get('stale').status, 'queued');
  assert.equal(records.get('exhausted').status, 'failed');
  assert.equal(records.get('healthy').status, 'running');
});

function processingFixture() {
  const sourcePath = 'lesson-videos/individual_teacher/video';
  const fixture = database({
    video: { status: 'queued', uid: 'teacher', workspaceKey: 'individual_teacher', sourceBucket: 'bucket', sourcePath, sourceGeneration: '7', attempts: 0 },
    'asset:video': { status: 'ready', uid: 'teacher', workspaceKey: 'individual_teacher', path: sourcePath, generation: '7', size: 12, contentType: 'video/mp4' },
  });
  const uploaded = [];
  const deleted = [];
  const bucket = {
    name: 'bucket',
    file: objectPath => ({
      getMetadata: async () => [{ size: 12, contentType: 'video/mp4', generation: '7' }],
      createReadStream: () => Readable.from([Buffer.from('0000ftypisom')]),
      createWriteStream: options => new Writable({ write(chunk, _encoding, callback) { uploaded.push({ path: objectPath, options, bytes: chunk.length }); callback(); } }),
    }),
    deleteFiles: async options => { deleted.push(options.prefix); },
  };
  return { ...fixture, bucket, uploaded, deleted };
}
test('worker completes a private audio manifest and duplicate delivery does not extract again', async () => {
  const fixture = processingFixture();
  let extractions = 0;
  const extract = async (_binary, _input, directory) => {
    extractions++;
    await writeFile(path.join(directory, 'chunk-000.mp3'), 'audio');
    return [{ index: 0, name: 'chunk-000.mp3', startSeconds: 0, endSeconds: 30, bytes: 5 }];
  };
  const options = { db: fixture.db, bucket: fixture.bucket, ref: fixture.ref('video'), binary: 'test', extract };
  await processJob(options); await processJob(options);
  assert.equal(extractions, 1);
  const job = fixture.records.get('video');
  assert.equal(job.status, 'completed');
  assert.equal(job.output.durationSeconds, 30);
  assert.equal(job.output.chunks[0].startSeconds, 0);
  assert.equal(fixture.uploaded[0].options.metadata.contentType, 'audio/mpeg');
  assert.equal(fixture.uploaded[0].options.metadata.metadata.firebaseStorageDownloadTokens, undefined);
  assert.equal(fixture.deleted.length, 0);
});
test('malformed videos fail permanently, while transient processing errors are queued for bounded retry', async () => {
  const permanent = processingFixture();
  await processJob({ db: permanent.db, bucket: permanent.bucket, ref: permanent.ref('video'), binary: 'test', extract: async () => { throw new PermanentExtractionError('NO_AUDIO_STREAM'); } });
  assert.equal(permanent.records.get('video').status, 'failed');
  assert.equal(permanent.records.get('video').error, 'NO_AUDIO_STREAM');
  const transient = processingFixture();
  await processJob({ db: transient.db, bucket: transient.bucket, ref: transient.ref('video'), binary: 'test', extract: async () => { throw new Error('temporary failure'); } });
  assert.equal(transient.records.get('video').status, 'queued');
  assert.ok(transient.records.get('video').nextAttemptAt > Date.now());
});
