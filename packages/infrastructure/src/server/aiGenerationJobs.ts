import { teachingContentPolicy } from './aiTeachingContentPolicy';
import { timelineChunks, generationCreditCost } from '../../../domain/src/project/generationCost';
export { timelineChunks } from '../../../domain/src/project/generationCost';
import { verifyAIAppCheck } from './aiAppCheck';
import { AIProtectionError, protectAI, requireCreatorProject } from './aiProtection';
import { adaptiveGenerationInstructions } from './aiAdaptivePractice';
import { expireIndividualGeneration } from "./aiIndividualGeneration";
import { analyzeAssessmentSections, planAssessment, generateAssessmentBatch, finalizeAssessment } from "./aiAssessmentGeneration";
import express from 'express';
import { getGeminiApiKey } from './aiRuntime';
import { createHash, randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { adminFirestore } from './firebaseRuntime';
import { requireAuthenticatedUser, isAuthTokenError, authErrorStatus } from './auth';
import { reserveGenerationCredits, settleGenerationCredits } from './credits';
import { extractYouTubeId, fetchYouTubeTranscript } from './youtubeRoutes';
import { consumeSharedRateLimit } from './aiSharedStore';
import { normalizeTranscript, buildTranscriptContext, cleanJsonResponse, normalizeGeneratedInteractions, normalizeGeneratedBookmarks } from './aiInteractionHelpers';
import type { TranscriptSegment } from '../../../domain/src/project/types';

const jobs = () => adminFirestore.collection('aiGenerationJobs');
const aliases: Record<string, string> = { 'short-answer': 'short-answer', scenario: 'scenario', 'multi-select': 'multi-select', ordering: 'ordering', matching: 'matching', 'case-analysis': 'case-analysis', quiz: 'multiple-choice', blanks: 'fill-blank', 'popup-note': 'popup-text', chapters: 'chapter', 'true-false': 'true-false', 'confidence-answer': 'confidence-answer', 'prediction-pause': 'prediction-pause', 'concept-check': 'concept-check', hotspot: 'hotspot', code: 'code', 'sticky-note': 'sticky-note' };
const safe = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const terminal = (s: string) => ['completed', 'failed'].includes(s);
export function workerSignature(jobId: string) {
  const secret = process.env.AI_GENERATION_WORKER_SECRET || process.env.GEMINI_API_KEY;
  if (!secret) throw new Error('AI generation worker is not configured');
  return createHmac('sha256', secret).update(jobId).digest('hex');
}
export function verifyWorkerSignature(id: string, signature: string) {
  const expected = workerSignature(id);
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
export async function dispatchGeneration(id: string) {
  if (!process.env.NETLIFY && !process.env.AI_GENERATION_WORKER_ORIGIN) {
    setImmediate(() => void processGenerationJob(id).catch(console.error));
    return;
  }
  const origin = process.env.AI_GENERATION_WORKER_ORIGIN || (process.env.CONTEXT === 'production' ? process.env.URL : process.env.DEPLOY_PRIME_URL) || process.env.URL;
  if (!origin) throw new Error('Worker origin is not configured');
  let url = new URL('/.netlify/functions/ai-generation-background', origin);
  const signal = AbortSignal.timeout(8000);
  // The site's canonical-domain 301 must preserve this POST body rather than
  // converting it to GET as fetch's automatic redirect handling would do.
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: id, signature: workerSignature(id) }), signal });
    if ([301,302,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Invalid worker redirect');
      const redirected = new URL(location, url);
      if (redirected.protocol !== 'https:' || redirected.pathname !== url.pathname) throw new Error('Invalid worker redirect');
      url = redirected; continue;
    }
    if (!response.ok) throw new Error('Worker dispatch failed');
    return;
  }
  throw new Error('Too many worker redirects');
}

export function finalizeTimeline(items: any[], existing: any[], duration: number, allowed: string[], gap = 8) {
  const keys = new Set(existing.map(contentKey));
  const accepted: any[] = [];
  for (const item of items.slice().sort((a,b) => a.timestamp - b.timestamp)) {
    if (!allowed.includes(item.type) || !Number.isFinite(item.timestamp) || item.timestamp < 0 || item.timestamp >= duration) continue;
    const key = contentKey(item);
    if (keys.has(key) || [...existing, ...accepted].some(x => Math.abs(x.timestamp - item.timestamp) < gap)) continue;
    if (item.type === 'prediction-pause' && !(item.revealTimestamp > item.timestamp && item.revealTimestamp < duration)) continue;
    keys.add(key); accepted.push(item);
  }
  return accepted;
}
function contentKey(x: any) { return `${x.type || 'chapter'}:${String(x.question || x.prompt || x.content || x.label || x.title || '').toLowerCase().replace(/\W+/g, '')}`; }

export function registerGenerationJobRoutes(app: express.Express) {
  const queue = (kind: 'interactions' | 'assessment') => async (req: express.Request, res: express.Response) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      await verifyAIAppCheck(req);
      if (!await consumeSharedRateLimit(`generation:${actor.uid}`, 15)) return res.status(429).json({ error: 'Rate limit exceeded' });
      getGeminiApiKey();
      workerSignature('configuration-check');
      const projectId = String(req.body.projectId || '');
      if (!/^[\w-]{1,150}$/.test(projectId)) return res.status(400).json({ error: 'A persisted projectId is required' });
      const projectData = await requireCreatorProject(actor, projectId);
      const project = { data: () => projectData };
      let transcript = normalizeTranscript(project.data()?.transcript);
      const youtubeId = extractYouTubeId(String(project.data()?.videoUrl || ''));
      if (!transcript.length && youtubeId) transcript = normalizeTranscript(await fetchYouTubeTranscript(youtubeId).catch(() => []));
      const types = [...new Set((kind === 'assessment' ? (project.data()?.publishing?.certification?.questionTypes || ['multiple-choice', 'true-false', 'fill-blank']).map((type: string) => type === 'multiple-choice' ? 'quiz' : type === 'fill-blank' ? 'blanks' : type) : Array.isArray(req.body.types) ? req.body.types : ['quiz', 'concept-check']).filter((t: string) => aliases[t]))] as string[];
      const duration = Number(project.data()?.duration || Math.max(...transcript.map(s => s.endTime)));
      if (!transcript.length || !types.length || !Number.isFinite(duration) || duration < 6 || transcript.some(s => s.startTime >= duration)) return res.status(400).json({ error: 'Valid timed captions, duration, and transcript-supported types are required' });
      const count = Math.min(20, Math.max(3, Math.trunc(Number(req.body.count ?? 8))));
      if (kind === 'assessment' && count < types.length) return res.status(400).json({ error: 'Choose at least one question for each selected assessment type.' });
      if (!Number.isFinite(count)) return res.status(400).json({error:'A valid question count is required'});
      const existingQuestions = kind === 'assessment' ? [...(project.data()?.publishing?.certification?.questions || []), ...(project.data()?.interactions || [])].map(q => String(q.question || '')).filter(Boolean).slice(0,60).map(q => q.slice(0,280)) : [];
      const chunks = timelineChunks(transcript);
      if (chunks.length > 200 || Buffer.byteLength(JSON.stringify(transcript)) > 700000) return res.status(400).json({ error: 'Lesson exceeds the supported job size' });
      const requestKey = String(req.headers['idempotency-key'] || randomUUID()).slice(0, 150);
      const id = createHash('sha256').update(`${actor.uid}:${projectId}:${kind === 'assessment' ? 'assessment:' : ''}${requestKey}`).digest('hex');
      const style = ['light', 'balanced', 'intensive'].includes(req.body.style) ? req.body.style : 'balanced';
      const blueprint = kind === 'assessment' ? project.data()?.publishing?.certification?.blueprint || {} : {};
      const job = await reserveGenerationCredits(actor, id, generationCreditCost(transcript, kind === 'assessment' ? 'assessment' : style, kind === 'interactions' && req.body.adaptivePractice === true), safe({ kind, uid: actor.uid, projectId, status: 'queued', createdAt: Date.now(), updatedAt: Date.now(), attempts: 0, completedChunks: 0, totalChunks: chunks.length, analyzedChunks: 0, generatedQuestions: 0, input: { adaptivePractice: kind === 'interactions' && req.body.adaptivePractice === true, count, existingQuestions, transcript, types, duration, style, difficulty: String(req.body.difficulty || 'intermediate').slice(0,40), blueprint, title: String(project.data()?.title || '').slice(0,200), pauseVideo: req.body.pauseAtInteractions !== false } }));
      if (!terminal(job.status)) await dispatchGeneration(id).catch(error => console.error('Job queued for scheduled dispatch recovery', id, error));
      return res.status(202).json({ jobId: id, status: job.status });
    } catch (error: any) {
      if (error instanceof AIProtectionError) return res.status(error.status).json({ error: error.message });
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : /CREDIT/.test(error.message) ? 402 : 500).json({ error: error.message });
    }
  };
  app.post('/api/generate-interactions', queue('interactions'));
  app.post('/api/generate-certification-assessment', queue('assessment'));
  app.get(['/api/generate-interactions/:jobId', '/api/generate-certification-assessment/:jobId', '/api/ai-generation-jobs/:jobId'], async (req, res) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      if (!/^[a-f0-9]{64}$/.test(req.params.jobId)) return res.status(400).json({ error: 'Invalid job ID' });
      const snap = await jobs().doc(req.params.jobId).get(); const job = snap.data();
      if (!job || job.uid !== actor.uid) return res.status(404).json({ error: 'Job not found' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ jobId: snap.id, status: job.status, completedChunks: job.completedChunks, totalChunks: job.totalChunks, error: job.error, projectId: job.projectId, kind: job.kind || 'interactions', analyzedChunks: job.analyzedChunks || 0, generatedQuestions: job.generatedQuestions || 0, questionCount: job.input?.count, ...(job.kind === 'individual' && job.status === 'completed' ? {result: job.result} : {}) });
    } catch (error: any) { return res.status(isAuthTokenError(error) ? authErrorStatus(error) : 500).json({ error: 'Unable to load generation status' }); }
  });
}

export async function processGenerationJob(id: string) {
  const ref = jobs().doc(id), token = randomUUID(), startedAt = Date.now();
  const job = await adminFirestore.runTransaction(async tx => {
    const snap = await tx.get(ref); const j = snap.data();
    if (!j || j.kind === 'individual' || terminal(j.status) || Number(j.leaseUntil || 0) > Date.now()) return null;
    tx.update(ref, { lease: token, leaseUntil: Date.now() + 12 * 60_000, status: 'analyzing', attempts: Number(j.attempts || 0) + (j.status === 'queued' ? 0 : 1), updatedAt: Date.now() });
    return j;
  });
  if (!job) return;
  const update = async (patch: Record<string, any>) => adminFirestore.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.data()?.lease !== token || terminal(snap.data()?.status)) throw new Error('LEASE_LOST');
    tx.update(ref, { ...patch, updatedAt: Date.now() });
  });
  try {
    if (Number(job.attempts || 0) >= 5 || Date.now() - job.createdAt > 24 * 3600_000) throw new Error('Generation retry limit reached');
    const input = job.input, chunks = timelineChunks(input.transcript);
    const map = chunks.map((c,i) => ({ chunk: i, start: c.start, end: c.end, topic: c.transcript.map(s => s.text).join(' ').slice(0, 100) }));
    // Persist deterministic lesson map and chunk inputs before any provider calls.
    for (let offset = 0; offset < chunks.length; offset += 100) {
      const refs = chunks.slice(offset, offset + 100).map((_,i) => ref.collection('chunks').doc(String(offset+i).padStart(4,'0')));
      const snapshots = await adminFirestore.getAll(...refs);
      const batch = adminFirestore.batch(); snapshots.forEach((snap,i) => { if (!snap.exists) batch.create(refs[i], { ...chunks[offset+i], status: 'pending', attempts: 0 }); }); await batch.commit();
    }
    const ai = protectAI(new GoogleGenAI({ apiKey: getGeminiApiKey(), httpOptions: { timeout: 90_000 } }), job.uid);
    let assessmentPlan: ReturnType<typeof planAssessment> = [];
    if (job.kind === 'assessment') {
      await update({status:'analyzing',timelineMap:map});
      const sections = await analyzeAssessmentSections(ref, token, ai, update, startedAt);
      assessmentPlan = planAssessment(sections,input.count,input.blueprint,input.types.map((type: string) => aliases[type]));
      await update({assessmentPlan:assessmentPlan.map((questions,index) => ({chunk:index,questions}))});
    }
    await update({ status: 'generating', timelineMap: map });
    let next = 0;
    const results = await Promise.allSettled(Array.from({ length: 3 }, async () => {
      while (next < chunks.length) {
        if (Date.now() - startedAt > 8 * 60_000) throw new Error('CONTINUE_JOB');
        const index = next++, chunkRef = ref.collection('chunks').doc(String(index).padStart(4,'0'));
        const chunk = (await chunkRef.get()).data()!;
        if (chunk.status === 'completed') continue;
        let lastError: unknown;
        for (let attempt = Number(chunk.attempts || 0); attempt < 4; attempt++) {
          await update({ leaseUntil: Date.now() + 12 * 60_000 });
          await adminFirestore.runTransaction(async tx => {
            const owner = await tx.get(ref);
            if (owner.data()?.lease !== token) throw new Error('LEASE_LOST');
            tx.update(chunkRef, { status: 'generating', attempts: attempt + 1 });
          });
          try {
            let output: Record<string, any>;
            if (job.kind === 'assessment') {
              output = await generateAssessmentBatch(ai, chunk, assessmentPlan[index], input, id, index);
            } else {
              const count = input.style === 'light' ? 2 : input.style === 'intensive' ? 6 : 4;
              const response = await ai.models.generateContent({ model: process.env.GEMINI_TEXT_MODEL || 'gemini-3.6-flash', config: { responseMimeType: 'application/json', maxOutputTokens: input.adaptivePractice ? 24000 : 7000 }, contents: `Design ${count} distinct educational interactions for this timeline section of ${input.title}. Difficulty ${input.difficulty}. Return a JSON array. Allowed types: ${input.types.map((t: string) => aliases[t]).join(', ')}. Timestamps are absolute seconds, between ${chunk.start} and ${Math.min(chunk.end, input.duration-1)}. Space checkpoints by at least 8 seconds. Use only facts in the excerpt; never invent visual coordinates. Lesson map (orientation only): ${JSON.stringify(map.filter(m => Math.abs(m.chunk-index)<=2))}.
${teachingContentPolicy}
Schemas: multiple-choice/confidence-answer: question, options:[{id,text,isCorrect,feedback}] (3-4 options, one correct), explanation. fill-blank: question,templateText with exactly one [_____] placeholder,correctAnswers:[string] with the actual answer and accepted alternatives,explanation. Never put the answer in templateText. true-false: question,isTrue,explanation. concept-check: question,promptHint,evaluationHint. prediction-pause: prompt,options:[{id,text,isExpectedOutcome}],revealTimestamp,revealMessage,revealMode:"at-reveal-timestamp"; reveal after checkpoint and within excerpt. popup-text/sticky-note: content. hotspot: label,content (no invented frame details). code: codeSnippet,codeLanguage,description. chapter: title. Every item: type,timestamp,title. Generate one chapter if selected. Questions must be answerable, distractors plausible, predictions concrete.
${input.adaptivePractice ? adaptiveGenerationInstructions : ""}
TIMED EXCERPT:\n${buildTranscriptContext(chunk.transcript, 16000)}` });
            const raw = JSON.parse(cleanJsonResponse(response.text || ''));
            if (!Array.isArray(raw)) throw new Error('Invalid model response');
            const allowed = input.types.map((t: string) => aliases[t]);
            const bounded = raw.filter(x => allowed.includes(x.type) && Number.isFinite(x.timestamp) && x.timestamp >= chunk.start && x.timestamp < Math.min(chunk.end, input.duration));
            const interactions = normalizeGeneratedInteractions(bounded, { pauseVideo: input.pauseVideo, durationSeconds: input.duration, adaptivePractice: input.adaptivePractice === true });
            const bookmarks = normalizeGeneratedBookmarks(bounded, input.duration);
            if (!interactions.length && !bookmarks.length) throw new Error('No usable interactions in chunk');
              output = {interactions: interactions.map((x,i) => ({...x,id:`ai-${id}-${index}-${i}`})),bookmarks:bookmarks.map((x,i) => ({...x,id:`chapter-${id}-${index}-${i}`}))};
            }
            await adminFirestore.runTransaction(async tx => {
              const [owner, prior] = await Promise.all([tx.get(ref), tx.get(chunkRef)]);
              if (owner.data()?.lease !== token) throw new Error('LEASE_LOST');
              if (prior.data()?.status === 'completed') return;
              tx.update(chunkRef, safe({ status: 'completed', error: null, ...output }));
              tx.update(ref, { completedChunks: Number(owner.data()?.completedChunks || 0) + 1, generatedQuestions:Number(owner.data()?.generatedQuestions || 0)+(output.questions?.length || 0), updatedAt: Date.now() });
            });
            lastError = null; break;
          } catch (error) {
            lastError = error;
            if ((error as Error).message === 'LEASE_LOST') throw error;
            await adminFirestore.runTransaction(async tx => {
              const owner = await tx.get(ref);
              if (owner.data()?.lease !== token) throw new Error('LEASE_LOST');
              tx.update(chunkRef, { status: attempt === 3 ? 'failed' : 'pending', error: String((error as Error).message || 'Chunk generation failed').slice(0,300) });
            });
          }
        }
        if (lastError || Number(chunk.attempts || 0) >= 4) throw new Error('Chunk retry limit reached');
      }
    }));
    const rejected = results.find(r => r.status === 'rejected');
    if (rejected?.status === 'rejected') throw rejected.reason;
    await update({ status: 'finalizing' });
    const outputs = (await ref.collection('chunks').get()).docs.map(d => d.data());
    if (outputs.some(c => c.status !== 'completed')) throw new Error('Incomplete chunks');
    await settleJob(ref, token, outputs);
  } catch (error: any) {
    if (error.message === 'LEASE_LOST') return;
    if (error.message === 'CONTINUE_JOB') { await update({ status: 'queued', leaseUntil: 0 }); await dispatchGeneration(id).catch(console.error); return; }
    // All chunk promises have settled before releasing the job lease.
    await settleJob(ref, token, null, error.message);
  }
}

async function settleJob(ref: FirebaseFirestore.DocumentReference, token: string, outputs: any[] | null, error?: string) {
  await adminFirestore.runTransaction(async tx => {
    const snap = await tx.get(ref); const j = snap.data()!;
    if (j.lease !== token || terminal(j.status)) return;
    const a = j.reservation.account;
    const balanceRef = adminFirestore.collection(a.kind === 'user' ? 'users' : 'platformTenantControls').doc(a.id);
    const memberRef = a.kind === 'organization' ? adminFirestore.collection('organizations').doc(a.id).collection('members').doc(a.memberId) : null;
    const projectRef = adminFirestore.collection('projects').doc(j.projectId);
    const [balance, member, project] = await Promise.all([tx.get(balanceRef), memberRef ? tx.get(memberRef) : Promise.resolve(null), tx.get(projectRef)]);
    const p = project.data();
    let finalOutputs = outputs;
    if (finalOutputs && (!p || p.creatorId !== j.uid)) { finalOutputs = null; error = 'Project is no longer available'; }
    if (finalOutputs && j.kind === 'assessment') {
      const certification = p!.publishing?.certification || {};
      const existing = [...(certification.questions || []),...(p!.interactions || [])].map(q => String(q.question || '')).filter(Boolean);
      const questions = finalizeAssessment(finalOutputs.flatMap(c => c.questions || []),existing,j.input.count,j.input.types.map((type: string) => aliases[type]));
      tx.update(projectRef, safe({'publishing.certification': {enabled:false,questionIds:[],passingScorePercent:70,timeLimitMinutes:15,maxAttempts:2,cooldownMinutes:0,randomizeQuestions:true,randomizeOptions:true,...certification,questions:[...(certification.questions || []),...questions]},updatedTimestamp:Math.max(Date.now(),Number(p!.updatedTimestamp || 0)+1)}));
    } else if (finalOutputs) {
      const interactions = finalizeTimeline(finalOutputs.flatMap(c => c.interactions), p!.interactions || [], j.input.duration, j.input.types.map((t: string) => aliases[t]));
      const bookmarks = finalizeTimeline(finalOutputs.flatMap(c => c.bookmarks).map(x => ({ ...x, type: 'chapter' })), (p!.bookmarks || []).map(x => ({ ...x, type: 'chapter' })), j.input.duration, ['chapter']);
      if (!interactions.length && !bookmarks.length) { finalOutputs = null; error = 'No distinct usable checkpoints survived validation'; }
      else tx.update(projectRef, safe({ interactions: [...(p!.interactions || []), ...interactions].sort((a,b) => a.timestamp-b.timestamp), bookmarks: [...(p!.bookmarks || []), ...bookmarks.map(({type, ...x}) => x)].sort((a,b) => a.timestamp-b.timestamp), updatedTimestamp: Math.max(Date.now(), Number(p!.updatedTimestamp || 0)+1) }));
    }
    settleGenerationCredits(tx, j, balance.data() || {}, member?.data(), Boolean(finalOutputs));
    tx.update(ref, { status: finalOutputs ? 'completed' : 'failed', 'reservation.status': finalOutputs ? 'committed' : 'released', leaseUntil: 0, updatedAt: Date.now(), error: finalOutputs ? null : (error || 'Generation failed').slice(0,300) });
  });
}

export async function recoverGenerationJobs() {
  const query = jobs().where('status', 'in', ['queued','analyzing','generating','finalizing']).limit(100);
  let pending = await query.get();
  const deadline = Date.now() + 20_000;
  while (pending.docs.length) {
    const eligible = pending.docs.filter(d => Number(d.data().leaseUntil || 0) <= Date.now());
    for (let offset = 0; offset < eligible.length; offset += 20) {
      await Promise.allSettled(eligible.slice(offset, offset+20).map(d => d.data().kind === 'individual' ? expireIndividualGeneration(d.id) : Date.now() - Number(d.data().createdAt || 0) > 24 * 3600_000 ? processGenerationJob(d.id) : dispatchGeneration(d.id)));
      if (Date.now() >= deadline) return;
    }
    if (pending.docs.length < 100) return;
    pending = await query.startAfter(pending.docs.at(-1)!).get();
  }
}
