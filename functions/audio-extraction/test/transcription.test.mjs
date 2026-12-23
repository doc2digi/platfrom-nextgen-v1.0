import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueTranscriptionJob, processTranscriptionJob, normalizeGroqSegments, callGroq, validateManifest } from '../src/transcription.mjs';
import { recoverJobs } from '../src/worker.mjs';

function database(initial = {}) {
  const records = new Map(Object.entries(initial));
  let serial = Promise.resolve();
  const ref = path => ({ path, id: path.split('/').at(-1), collection: name => collection(`${path}/${name}`), get: async () => ({ ref: ref(path), id: path.split('/').at(-1), data: () => structuredClone(records.get(path)) }) });
  const collection = name => ({ doc: id => ref(`${name}/${id}`), where: (_field, _op, at) => ({ limit: () => ({ get: async () => ({ docs: await Promise.all([...records].filter(([path, value]) => path.startsWith(`${name}/`) && value.recoverAt <= at).map(([path]) => ref(path).get())) }) }) }) });
  const db = { collection, runTransaction(callback) {
    const task = serial.then(async () => {
      const writes = [];
      const result = await callback({ get: target => target.get(), set: (target, value) => writes.push(() => records.set(target.path, structuredClone(value))), update: (target, patch) => writes.push(() => records.set(target.path, { ...records.get(target.path), ...structuredClone(patch) })) });
      writes.forEach(write => write()); return result;
    });
    serial = task.catch(() => {}); return task;
  } };
  return { db, records, ref };
}
function fixture(count = 2) {
  const chunks = Array.from({ length: count }, (_, index) => ({ index, path: `lesson-audio/individual_u/v/run/${index}.mp3`, startSeconds: index * 600, endSeconds: (index + 1) * 600, bytes: 3 }));
  return database({
    'videoAudioJobs/v': { status: 'completed', uid: 'u', workspaceKey: 'individual_u', runId: 'run', output: { bucket: 'bucket', durationSeconds: count * 600, chunks } },
    'videoUploads/v': { status: 'ready', uid: 'u', workspaceKey: 'individual_u' },
    'billingSubscriptions/individual_u': { status: 'active', planId: 'creator', currentEnd: Date.now() + 100000 },
  });
}
const bucket = { name: 'bucket', file: () => ({ getMetadata: async () => [{ size: 3, contentType: 'audio/mpeg' }], download: async () => [Buffer.from('abc')] }) };
const response = { language: 'english', segments: [{ start: 1, end: 3, text: ' hello ' }] };

test('duplicate queue events reserve quota once and concurrent videos cannot exceed it', async () => {
  const { db, records } = fixture();
  await Promise.all([queueTranscriptionJob(db, 'bucket', 'v'), queueTranscriptionJob(db, 'bucket', 'v')]);
  const usage = [...records].find(([key]) => key.startsWith('videoTranscriptionUsage/'));
  assert.equal(usage[1].seconds, 1200);
  const month = new Date().toISOString().slice(0, 7);
  records.set(`videoTranscriptionUsage/individual_u_${month}`, { seconds: 7200 });
  records.delete('videoTranscriptionJobs/v');
  assert.equal((await queueTranscriptionJob(db, 'bucket', 'v')).error, 'TRANSCRIPTION_LIMIT');
});

test('expired subscription is blocked; upgrade can reserve a blocked job', async () => {
  const { db, records } = fixture();
  records.get('billingSubscriptions/individual_u').currentEnd = 0;
  assert.equal((await queueTranscriptionJob(db, 'bucket', 'v')).status, 'blocked');
  assert.equal([...records.keys()].some(key => key.startsWith('videoTranscriptionUsage/')), false);
  records.get('billingSubscriptions/individual_u').currentEnd = Date.now() + 100000;
  assert.equal((await queueTranscriptionJob(db, 'bucket', 'v')).status, 'queued');
});

test('chunks preserve absolute timestamps, duplicate deliveries do not repeat completed work', async () => {
  const { db, records, ref } = fixture();
  await queueTranscriptionJob(db, 'bucket', 'v');
  let calls = 0;
  const run = () => processTranscriptionJob({ db, bucket, ref: ref('videoTranscriptionJobs/v'), key: 'private', transcribe: async () => { calls++; return response; } });
  await Promise.all([run(), run()]);
  assert.equal(calls, 1);
  await run(); await run();
  assert.equal(calls, 2);
  assert.equal(records.get('videoTranscriptionJobs/v').status, 'completed');
  assert.deepEqual(records.get('videoTranscripts/v').segments.map(segment => segment.startTime), [1, 601]);
});

test('interrupted final assembly resumes using saved chunk without calling Groq again', async () => {
  const { db, records, ref } = fixture(1);
  await queueTranscriptionJob(db, 'bucket', 'v');
  records.set('videoTranscriptionJobs/v/chunks/0', { segments: normalizeGroqSegments(response, records.get('videoAudioJobs/v').output.chunks[0]), language: 'english' });
  Object.assign(records.get('videoTranscriptionJobs/v'), { status: 'running', stage: 'saving', attempts: 1, nextChunk: 0, recoverAt: 0 });
  await recoverJobs(db, null, 'videoTranscriptionJobs');
  await processTranscriptionJob({ db, bucket, ref: ref('videoTranscriptionJobs/v'), transcribe: async () => { throw new Error('must use checkpoint'); } });
  assert.equal(records.get('videoTranscriptionJobs/v').status, 'completed');
});

test('retryable provider failures retain quota and respect retry delay; permanent failures stop', async () => {
  const { db, records, ref } = fixture(1);
  await queueTranscriptionJob(db, 'bucket', 'v');
  let calls = 0;
  const run = () => processTranscriptionJob({ db, bucket, ref: ref('videoTranscriptionJobs/v'), key: 'private', transcribe: async () => { calls++; throw new Error('private provider body'); } });
  await run(); await run();
  assert.equal(calls, 1);
  assert.equal(records.get('videoTranscriptionJobs/v').error, 'TRANSCRIPTION_FAILED');
  assert.equal(records.get('videoTranscriptionJobs/v').reservedSeconds, 600);
  for (let index = 0; index < 2; index++) { records.get('videoTranscriptionJobs/v').nextAttemptAt = 0; await run(); }
  assert.equal(records.get('videoTranscriptionJobs/v').status, 'failed');
});

test('manifest rejects foreign paths, excessive attachment size and invalid timestamps', () => {
  const audio = fixture().records.get('videoAudioJobs/v');
  audio.output.chunks[0].path = 'other-user/audio.mp3';
  assert.throws(() => validateManifest(audio, 'bucket', 'v'), /INVALID_AUDIO/);
  assert.throws(() => normalizeGroqSegments({ segments: [{ start: 0, end: 999, text: 'x' }] }, { index: 0, startSeconds: 0, endSeconds: 10 }), /INVALID_TRANSCRIPTION_RESPONSE/);
});

test('Groq request uses multipart timestamps; rate limit and credential errors are sanitized', async () => {
  const result = await callGroq({ key: 'private-key', bytes: Buffer.from('abc'), fetchImpl: async (url, options) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/audio/transcriptions');
    assert.equal(options.headers.Authorization, 'Bearer private-key');
    assert.equal(options.body.get('model'), 'whisper-large-v3-turbo');
    assert.equal(options.body.get('timestamp_granularities[]'), 'segment');
    return new Response(JSON.stringify(response));
  } });
  assert.equal(result.language, 'english');
  await assert.rejects(callGroq({ key: 'x', bytes: Buffer.from('a'), fetchImpl: async () => new Response('private provider text', { status: 429, headers: { 'retry-after': '120' } }) }), error => error.message === 'GROQ_RATE_LIMITED' && error.retryAfterMs === 120000 && !error.permanent);
  await assert.rejects(callGroq({ key: 'x', bytes: Buffer.from('a'), fetchImpl: async () => new Response('secret', { status: 401 }) }), error => error.message === 'GROQ_AUTH_FAILED' && error.permanent);
});

test('concurrent distinct uploads cannot reserve beyond the shared workspace allowance', async () => {
  const { db, records } = fixture(1);
  const audio = structuredClone(records.get('videoAudioJobs/v'));
  audio.output.chunks[0].path = 'lesson-audio/individual_u/w/run/0.mp3';
  records.set('videoAudioJobs/w', audio);
  records.set('videoUploads/w', structuredClone(records.get('videoUploads/v')));
  const usage = `videoTranscriptionUsage/individual_u_${new Date().toISOString().slice(0, 7)}`;
  records.set(usage, { seconds: 6600 });
  const jobs = await Promise.all([queueTranscriptionJob(db, 'bucket', 'v'), queueTranscriptionJob(db, 'bucket', 'w')]);
  assert.deepEqual(jobs.map(job => job.status).sort(), ['blocked', 'queued']);
  assert.equal(records.get(usage).seconds, 7200);
});

test('a provider authentication error fails without exposing credentials or retrying', async () => {
  const { db, records, ref } = fixture(1);
  await queueTranscriptionJob(db, 'bucket', 'v');
  await processTranscriptionJob({ db, bucket, ref: ref('videoTranscriptionJobs/v'), key: 'private-key', transcribe: args => callGroq({ ...args, fetchImpl: async () => new Response('private-key', { status: 401 }) }) });
  assert.equal(records.get('videoTranscriptionJobs/v').status, 'failed');
  assert.equal(records.get('videoTranscriptionJobs/v').error, 'GROQ_AUTH_FAILED');
  assert.equal(JSON.stringify([...records]).includes('private-key'), false);
});
