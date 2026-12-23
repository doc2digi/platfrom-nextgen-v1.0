import { afterEach,beforeEach,expect,test,vi } from 'vitest';
import { runAssessmentGeneration } from '../aiGenerationService';
const key='vlearn:assessment:user:project';
const response=(data:any)=>({ok:true,status:200,json:async()=>data});
let fetcher: ReturnType<typeof vi.fn>;
const options=()=>({projectId:'project',uid:'user',getToken:async()=> 'token',onProgress:vi.fn(),onCompleted:vi.fn().mockResolvedValue(undefined)});
beforeEach(()=>{localStorage.clear();vi.useFakeTimers();fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

test('assessment generation posts only project settings, polls progress and reloads the saved bank',async()=>{
  fetcher.mockResolvedValueOnce(response({jobId:'job',status:'queued'})).mockResolvedValueOnce(response({status:'analyzing',analyzedChunks:1,totalChunks:3})).mockResolvedValueOnce(response({status:'generating',generatedQuestions:4,questionCount:8})).mockResolvedValueOnce(response({status:'completed'}));
  const settings=options(),work=runAssessmentGeneration(settings);
  await vi.advanceTimersByTimeAsync(4000);await work;
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({projectId:'project',count:8});
  expect(fetcher.mock.calls[0][1].headers['Idempotency-Key']).toBeTruthy();
  expect(settings.onProgress.mock.calls.map(([p])=>p.status)).toEqual(['queued','analyzing','generating','completed']);
  expect(settings.onCompleted).toHaveBeenCalledOnce();expect(localStorage.getItem(key)).toBeNull();
});
test('lost submission responses reuse the persisted idempotency key',async()=>{
  fetcher.mockRejectedValueOnce(new Error('Network interrupted')).mockResolvedValueOnce(response({jobId:'job',status:'queued'})).mockResolvedValueOnce(response({status:'completed'}));
  await expect(runAssessmentGeneration(options())).rejects.toThrow('Network interrupted');
  await runAssessmentGeneration(options());
  expect(fetcher.mock.calls[0][1].headers['Idempotency-Key']).toBe(fetcher.mock.calls[1][1].headers['Idempotency-Key']);
});
test('completed jobs stay resumable if local edits prevent the project reload',async()=>{
  localStorage.setItem(key,'job');
  fetcher.mockResolvedValue(response({status:'completed'}));
  const settings=options();settings.onCompleted.mockRejectedValueOnce(new Error('Local edits pending'));
  await expect(runAssessmentGeneration(settings)).rejects.toThrow('Local edits pending');
  expect(localStorage.getItem(key)).toBe('job');
  await runAssessmentGeneration(settings);
  expect(fetcher.mock.calls.every(([,request])=>!request.method)).toBe(true);
  expect(localStorage.getItem(key)).toBeNull();
});
test('permanent failure clears the stored job so a new request can be started',async()=>{
  localStorage.setItem(key,'job');localStorage.setItem(`${key}:request`,'request');
  fetcher.mockResolvedValue(response({status:'failed',error:'No grounded questions'}));
  await expect(runAssessmentGeneration(options())).rejects.toThrow('No grounded questions');
  expect(localStorage.getItem(key)).toBeNull();expect(localStorage.getItem(`${key}:request`)).toBeNull();
});
test('leaving the page stops polling without losing the running job',async()=>{
  localStorage.setItem(key,'job');fetcher.mockResolvedValue(response({status:'generating'}));
  const controller=new AbortController(),work=runAssessmentGeneration({...options(),signal:controller.signal});
  const rejection=expect(work).rejects.toMatchObject({name:'AbortError'});
  await vi.advanceTimersByTimeAsync(0);controller.abort();await rejection;
  expect(localStorage.getItem(key)).toBe('job');expect(fetcher).toHaveBeenCalledOnce();
});

import { webcrypto } from 'node:crypto';
import { individualGenerationRequest } from '../aiGenerationService';
test('individual request keys survive reloads and keep different payloads and accounts separate',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const first=await individualGenerationRequest('{"timestamp":10}','user');
  const retry=await individualGenerationRequest('{"timestamp":10}','user');
  const changed=await individualGenerationRequest('{"timestamp":20}','user');
  const other=await individualGenerationRequest('{"timestamp":10}','other');
  expect(first.key).toBe(retry.key);expect(changed.key).not.toBe(first.key);expect(other.key).not.toBe(first.key);
  expect(localStorage.getItem(first.storageKey)).toBe(first.key);
  expect(localStorage.getItem(first.storageKey)).not.toContain('timestamp');
});
