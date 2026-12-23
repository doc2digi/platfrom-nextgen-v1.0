import { expect, test, vi } from 'vitest';
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {} }));
import { timelineChunks, finalizeTimeline, verifyWorkerSignature, workerSignature } from '../aiGenerationJobs';

test('chunking covers every caption and splits oversized captions without dropping text', () => {
  const transcript = Array.from({length: 90}, (_, i) => ({id: String(i),startTime:i*10,endTime:i*10+9,text:'x'.repeat(i === 10 ? 20000 : 300)}));
  const chunks = timelineChunks(transcript);
  expect(chunks.length).toBeGreaterThan(3);
  expect(chunks.flatMap(c => c.transcript).map(s => s.text).join('')).toBe(transcript.map(s => s.text).join(''));
  expect(chunks.every(c => c.transcript.reduce((n,s) => n+s.text.length,0) <= 7000)).toBe(true);
  expect(chunks.at(-1)?.end).toBe(899);
});
test('global validation rejects duplicate content, collisions, wrong types, invalid reveals and invalid timestamps', () => {
  const result = finalizeTimeline([
    {type:'true-false',timestamp:60,question:'Distinct'},
    {type:'true-false',timestamp:30,question:'Existing'},
    {type:'true-false',timestamp:23,question:'Collision'},
    {type:'code',timestamp:40,question:'Wrong type'},
    {type:'prediction-pause',timestamp:80,prompt:'Predict',revealTimestamp:79},
    {type:'true-false',timestamp:100,question:'Out of range'},
    {type:'true-false',timestamp:50,question:'Earlier'},
  ], [{type:'true-false',timestamp:20,question:'Existing'}],100,['true-false','prediction-pause']);
  expect(result.map(i => i.timestamp)).toEqual([50,60]);
});
test('worker signatures bind invocations to the job and reject forged tokens', () => {
  vi.stubEnv('AI_GENERATION_WORKER_SECRET','test-secret');
  const signature = workerSignature('a');
  expect(verifyWorkerSignature('a',signature)).toBe(true);
  expect(verifyWorkerSignature('b',signature)).toBe(false);
  expect(verifyWorkerSignature('a','bad')).toBe(false);
  vi.unstubAllEnvs();
});

test('worker dispatch preserves POST through the configured canonical-domain redirect', async () => {
  vi.stubEnv('NETLIFY', 'true');
  vi.stubEnv('AI_GENERATION_WORKER_ORIGIN', 'https://site.netlify.app');
  vi.stubEnv('AI_GENERATION_WORKER_SECRET', 'test-secret');
  const fetcher = vi.fn().mockResolvedValueOnce({status:301,headers:new Headers({location:'https://custom.example/.netlify/functions/ai-generation-background'})})
    .mockResolvedValueOnce({status:202,ok:true});
  vi.stubGlobal('fetch',fetcher);
  const { dispatchGeneration } = await import('../aiGenerationJobs');
  await dispatchGeneration('a'.repeat(64));
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][1].method).toBe('POST');
  expect(fetcher.mock.calls[1][1].body).toBe(fetcher.mock.calls[0][1].body);
  vi.unstubAllGlobals();vi.unstubAllEnvs();
});
