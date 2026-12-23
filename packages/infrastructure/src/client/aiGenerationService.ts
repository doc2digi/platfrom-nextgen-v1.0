import { aiAppCheckHeaders } from './aiAppCheck';
export interface AssessmentJobProgress {
  jobId: string;
  status: 'queued' | 'analyzing' | 'generating' | 'finalizing' | 'completed' | 'failed';
  analyzedChunks?: number;
  totalChunks?: number;
  generatedQuestions?: number;
  questionCount?: number;
  error?: string;
}

function waitForPoll(signal?: AbortSignal) {
  return new Promise<void>((resolve,reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException('Generation polling stopped','AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort',abort); resolve(); },2000);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort',abort,{once:true});
  });
}

/** Keep the request key and job ID until the saved server project is loaded. */
export async function runAssessmentGeneration(options: {
  projectId:string; uid:string; count?:number; getToken:()=>Promise<string>;
  onProgress:(progress:AssessmentJobProgress)=>void; onCompleted:()=>Promise<void>; signal?:AbortSignal;
}) {
  const key = `vlearn:assessment:${options.uid}:${options.projectId}`;
  const clear = () => { localStorage.removeItem(key);localStorage.removeItem(`${key}:request`); };
  let jobId = localStorage.getItem(key);
  if (!jobId) {
    const requestKey = localStorage.getItem(`${key}:request`) || crypto.randomUUID();
    localStorage.setItem(`${key}:request`,requestKey);
    const response = await fetch('/api/generate-certification-assessment', {method:'POST',signal:options.signal,headers:{'Content-Type':'application/json',...(await aiAppCheckHeaders()),Authorization:`Bearer ${await options.getToken()}`,'Idempotency-Key':requestKey},body:JSON.stringify({projectId:options.projectId,count:options.count ?? 8})});
    const data = await response.json().catch(()=>({}));
    if (!response.ok || !data.jobId) {
      if ([400,402,403,404].includes(response.status)) clear();
      throw new Error(data.message || data.error || 'Unable to queue assessment generation');
    }
    jobId = data.jobId;
    localStorage.setItem(key,jobId!);
    if (options.signal?.aborted) throw new DOMException('Generation polling stopped','AbortError');
    options.onProgress(data);
  }
  while (!options.signal?.aborted) {
    const response = await fetch(`/api/generate-certification-assessment/${jobId}`, {signal:options.signal,headers:{Authorization:`Bearer ${await options.getToken()}`}});
    const progress = await response.json() as AssessmentJobProgress;
    if (!response.ok) { if (response.status === 404) clear(); throw new Error(progress.error || 'Unable to load assessment progress'); }
    if (options.signal?.aborted) throw new DOMException('Generation polling stopped','AbortError');
    options.onProgress(progress);
    if (progress.status === 'failed') { clear();throw new Error(progress.error || 'Assessment generation failed; reserved credits were released'); }
    if (progress.status === 'completed') {
      await options.onCompleted();
      clear();return;
    }
    await waitForPoll(options.signal);
  }
  throw new DOMException('Generation polling stopped','AbortError');
}

/** Store only a payload digest and request key, so transport retries survive reloads. */
export async function individualGenerationRequest(body: string, uid: string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
  const hash = Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  const storageKey = `vlearn:ai-write:${uid}:${hash}`;
  const key = localStorage.getItem(storageKey) || crypto.randomUUID();
  localStorage.setItem(storageKey,key);
  return {body,key,storageKey};
}
