import { registerAiRoutes } from "../aiRoutes";
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({records: new Map<string, any>(), queue: Promise.resolve() as Promise<any>, generate: vi.fn(), actor: 'u', clients: [] as any[]}));
vi.mock('../auth',()=>({requireAuthenticatedUser:async()=>({uid:state.actor}),isAuthTokenError:()=>false,authErrorStatus:()=>401}));
vi.mock('../organizationAccess',()=>({resolveActiveOrganizationMembership:async()=>null}));
vi.mock('../entitlements',()=>({activeEntitlement:async()=>({plan:{id:'paid'}}),workspaceKey:()=> 'test'}));
vi.mock('@google/genai', () => ({GoogleGenAI: class {constructor(options:any){state.clients.push(options);} models = {generateContent: state.generate};}}));
vi.mock('../firebaseRuntime', () => {
  const snap = (path: string): any => ({id: path.split('/').at(-1), exists: state.records.has(path), data: () => structuredClone(state.records.get(path))});
  const apply = (path: string, patch: any) => {
    const result = {...state.records.get(path)};
    for (const [key,value] of Object.entries(patch)) {
      if (key.includes('.')) { const [parent,child] = key.split('.'); result[parent] = {...result[parent], [child]:value}; }
      else result[key] = value;
    }
    state.records.set(path,result);
  };
  const doc = (path: string): any => ({path,get: async () => snap(path),set:async(data:any)=>state.records.set(path,data),collection:(name:string) => collection(`${path}/${name}`)});
  const collection = (path: string): any => ({doc:(id:string) => doc(`${path}/${id}`),get:async () => ({docs:[...state.records.keys()].filter(k => k.startsWith(`${path}/`) && k.slice(path.length+1).indexOf('/')<0).map(snap)})});
  return {adminFirestore:{collection,
    getAll: async (...refs:any[]) => refs.map(r => snap(r.path)),
    batch: () => { const writes: (()=>void)[]=[]; return {create:(r:any,d:any)=>writes.push(()=>state.records.set(r.path,d)),commit:async()=>writes.forEach(w=>w())}; },
    runTransaction: (work:any) => {
      const task = state.queue.catch(()=>{}).then(async()=>{
        const writes: (()=>void)[]=[]; let wrote = false;
        const tx = {get:async(r:any)=>{if(wrote) throw new Error('Read after write'); return snap(r.path);},update:(r:any,d:any)=>{wrote=true;writes.push(()=>apply(r.path,d));},set:(r:any,d:any)=>{wrote=true;writes.push(()=>apply(r.path,d));},create:(r:any,d:any)=>{wrote=true;writes.push(()=>state.records.set(r.path,d));}};
        const result = await work(tx); writes.forEach(w=>w()); return result;
      }); state.queue=task;return task;
    }
  }};
});
import { processGenerationJob, timelineChunks, registerGenerationJobRoutes } from '../aiGenerationJobs';
import { reserveAICall } from '../aiProtection';
const id = 'a'.repeat(64), jobPath = `aiGenerationJobs/${id}`;
beforeEach(()=> {
  state.actor='u';state.clients=[];
  vi.stubEnv('GEMINI_API_KEY','test-api-key');
  state.records.clear();state.queue=Promise.resolve();state.generate.mockReset();
  const transcript = Array.from({length:30},(_,i)=>({id:String(i),startTime:i*10,endTime:i*10+9,text:'An important lesson concept. '.repeat(12)}));
  state.records.set(jobPath,{uid:'u',projectId:'p',status:'queued',attempts:0,createdAt:Date.now(),completedChunks:0,reservation:{account:{kind:'user',id:'u'},status:'reserved',cost:3,monthlyCost:0,monthlyExpiresAt:0},input:{transcript,duration:300,types:['true-false'],style:'balanced',title:'Lesson',pauseVideo:true}});
  state.records.set('users/u',{credits:7});
  state.records.set('projects/p',{creatorId:'u',transcript,duration:300,title:'An edited title',description:'An unrelated edit',interactions:[],bookmarks:[],updatedTimestamp:1});
  state.generate.mockImplementation(async ({contents}:any)=>{
    const start = Number(contents.match(/between ([\d.]+) and/)[1]);
    return {text:JSON.stringify([{type:'true-false',timestamp:start+10,title:`Section ${start}`,question:`Question ${start}`,isTrue:true,explanation:'Grounded answer'}])};
  });
});

test('completed chunks survive duplicate workers and finalization preserves unrelated project edits and charges once',async()=>{
  const job=state.records.get(jobPath),chunks=timelineChunks(job.input.transcript);
  state.records.set(`${jobPath}/chunks/0000`,{...chunks[0],status:'completed',attempts:1,interactions:[{id:'saved',type:'true-false',timestamp:10,question:'Saved question'}],bookmarks:[]});
  job.completedChunks=1;
  await Promise.all([processGenerationJob(id),processGenerationJob(id)]);
  expect(state.generate).toHaveBeenCalledTimes(chunks.length-1);
  const project=state.records.get('projects/p');
  expect(project.title).toBe('An edited title');expect(project.description).toBe('An unrelated edit');
  expect(project.interactions.some((i:any)=>i.id==='saved')).toBe(true);
  expect(state.records.get(jobPath).status).toBe('completed');
  expect(state.records.get(jobPath).reservation.status).toBe('committed');
  expect(state.records.get('users/u').credits).toBe(7);
  await processGenerationJob(id);
  expect(state.records.get('users/u').creditTransactions).toHaveLength(1);
});

test('permanent model failure releases reserved credits exactly once and leaves project unchanged',async()=>{
  state.generate.mockRejectedValue(new Error('Provider unavailable'));
  await processGenerationJob(id);
  expect(state.records.get(jobPath).status).toBe('failed');
  expect(state.records.get(jobPath).reservation.status).toBe('released');
  expect(state.records.get('users/u').credits).toBe(10);
  expect(state.records.get('projects/p').interactions).toEqual([]);
  await processGenerationJob(id);
  expect(state.records.get('users/u').credits).toBe(10);
});

function installAssessmentModel() {
  state.generate.mockImplementation(async ({contents}:any) => {
    if (contents.startsWith('Extract')) return {text:JSON.stringify([{objective:'Apply the important lesson concept',evidence:'An important lesson concept.'}])};
    const marker = 'Follow this ordered plan exactly (one question per slot): ';
    const start = contents.indexOf(marker)+marker.length;
    const plan = JSON.parse(contents.slice(start,contents.indexOf('. Test understanding',start)));
    return {text:JSON.stringify(plan.map((slot:any,i:number) => ({type:slot.type,objectiveId:slot.objectiveId,objectiveText:slot.objective,bloomLevel:slot.bloomLevel,sourceQuote:'An important lesson concept.',question:`Apply ${slot.objectiveId} ${slot.type} in case ${i}`,explanation:'The lesson explains the important concept.',...(slot.type==='multiple-choice' ? {options:[{text:'Apply the concept',isCorrect:true},{text:'Ignore the concept',isCorrect:false},{text:'Reverse the concept',isCorrect:false}]} : slot.type==='true-false' ? {isTrue:true} : {correctAnswers:['concept']})})))};
  });
}
function configureAssessmentJob() {
  const job = state.records.get(jobPath);
  job.kind = 'assessment';job.input.types=['quiz','true-false','blanks'];job.input.count = 8;job.input.existingQuestions = ['Original question'];job.reservation.cost = 2;
  state.records.set('users/u',{credits:8});
  state.records.get('projects/p').publishing = {learnerExperience:{showNotes:false},certification:{enabled:true,passingScorePercent:85,maxAttempts:4,questionIds:['existing-timeline-question'],questions:[{id:'old',type:'true-false',question:'Original question',isTrue:true,explanation:'Original answer'}]}};
  return job;
}
test('assessment planning covers the entire lesson, appends a complete typed bank, and preserves current settings',async()=>{
  const job = configureAssessmentJob();installAssessmentModel();
  const sections = timelineChunks(job.input.transcript);
  await Promise.all([processGenerationJob(id),processGenerationJob(id)]);
  const bank = state.records.get('projects/p').publishing.certification;
  expect(state.records.get(jobPath).error).toBeFalsy();
  expect(bank.questions).toHaveLength(9);
  expect(bank.questions[0].id).toBe('old');
  expect(bank.passingScorePercent).toBe(85);expect(bank.maxAttempts).toBe(4);
  expect(bank.questionIds).toEqual(['existing-timeline-question']);
  expect(state.records.get('projects/p').publishing.learnerExperience.showNotes).toBe(false);
  const generated = bank.questions.slice(1);
  expect(generated.filter((q:any)=>q.type==='multiple-choice')).toHaveLength(4);
  expect(generated.filter((q:any)=>q.type==='true-false')).toHaveLength(2);
  expect(generated.filter((q:any)=>q.type==='fill-blank')).toHaveLength(2);
  expect(state.records.get(jobPath).analyzedChunks).toBe(sections.length);
  expect(state.records.get(jobPath).generatedQuestions).toBe(8);
  expect(state.generate).toHaveBeenCalledTimes(sections.length*2);
  expect(state.records.get('users/u').creditTransactions[0].creditsCost).toBe(2);
  await processGenerationJob(id);
  expect(state.generate).toHaveBeenCalledTimes(sections.length*2);
});

test('assessment recovery reuses both stored objectives and completed question batches',async()=>{
  const job = configureAssessmentJob();installAssessmentModel();
  const first = timelineChunks(job.input.transcript)[0];
  const questions = ['multiple-choice','fill-blank','true-false','multiple-choice'].map((type,i)=>({id:`saved-cert-${i}`,type,question:`Saved question ${i}`,explanation:'Saved grounded explanation',...(type==='multiple-choice' ? {options:[{id:'a',text:'Answer',isCorrect:true},{id:'b',text:'Alternative',isCorrect:false},{id:'c',text:'Other',isCorrect:false}]} : type==='true-false' ? {isTrue:true} : {correctAnswers:['concept']})}));
  state.records.set(`${jobPath}/chunks/0000`,{...first,status:'completed',attempts:1,analysisAttempts:1,objectives:[{id:'objective-0000-0',objective:'Apply the concept',evidence:'An important lesson concept.'}],questions});
  job.completedChunks=1;job.analyzedChunks=1;job.generatedQuestions=4;
  await processGenerationJob(id);
  expect(state.records.get(jobPath).error).toBeFalsy();
  expect(state.records.get(jobPath).status).toBe('completed');
  expect(state.generate).toHaveBeenCalledTimes(2);
  expect(state.records.get('projects/p').publishing.certification.questions.some((q:any)=>q.id==='saved-cert-0')).toBe(true);
});

test('an invalid assessment batch releases credits and preserves the existing bank',async()=>{
  configureAssessmentJob();
  state.generate.mockImplementation(async ({contents}:any)=> contents.startsWith('Extract') ? {text:JSON.stringify([{objective:'Apply the concept',evidence:'An important lesson concept.'}])} : {text:'[]'});
  await processGenerationJob(id);
  expect(state.records.get(jobPath).status).toBe('failed');
  expect(state.records.get('users/u').credits).toBe(10);
  expect(state.records.get('projects/p').publishing.certification.questions).toHaveLength(1);
});

afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
function generationHandlers() {
  const routes = new Map<string,any>();
  registerGenerationJobRoutes({post:(path:string,handler:any)=>routes.set(`POST ${path}`,handler),get:(paths:string|string[],handler:any)=>(Array.isArray(paths)?paths:[paths]).forEach(path=>routes.set(`GET ${path}`,handler))} as any);
  return routes;
}
function routeResponse() { return {status:vi.fn().mockReturnThis(),json:vi.fn().mockReturnThis(),setHeader:vi.fn()}; }

test('assessment submission authenticates project ownership, reserves once, returns 202 and exposes owner-only progress',async()=>{
  vi.stubEnv('NETLIFY','true');vi.stubEnv('AI_GENERATION_WORKER_ORIGIN','https://worker.example');vi.stubEnv('AI_GENERATION_WORKER_SECRET','secret');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,status:202}));
  const project=state.records.get('projects/p');project.transcript=state.records.get(jobPath).input.transcript;project.duration=300;
  const handlers=generationHandlers(),request={headers:{'idempotency-key':'assessment-request'},body:{projectId:'p',count:8}};
  const first=routeResponse();await handlers.get('POST /api/generate-certification-assessment')(request,first);
  expect(first.status).toHaveBeenCalledWith(202);
  const result=first.json.mock.calls[0][0];
  expect(state.records.get(`aiGenerationJobs/${result.jobId}`).kind).toBe('assessment');
  expect(state.records.get('users/u').credits).toBe(7 - 2 * timelineChunks(project.transcript).length);
  const second=routeResponse();await handlers.get('POST /api/generate-certification-assessment')(request,second);
  expect(second.json.mock.calls[0][0].jobId).toBe(result.jobId);expect(state.records.get('users/u').credits).toBe(7 - 2 * timelineChunks(project.transcript).length);
  state.actor='other';
  const denied=routeResponse();await handlers.get('POST /api/generate-certification-assessment')(request,denied);
  expect(denied.status).toHaveBeenCalledWith(403);
  const status=routeResponse();await handlers.get('GET /api/generate-certification-assessment/:jobId')({params:{jobId:result.jobId}},status);
  expect(status.status).toHaveBeenCalledWith(404);
});
function aiHandlers() {
  const routes=new Map<string,any>();
  registerAiRoutes({post:(path:string,handler:any)=>routes.set(path,handler),get:()=>{}} as any);
  return routes;
}
test('individual API commits before replying, replays lost responses and preserves free cache hits',async()=>{
  state.generate.mockResolvedValue({text:JSON.stringify({question:'An individual grounded question',isTrue:true,explanation:'The concept is taught in the excerpt'})});
  const handler=aiHandlers().get('/api/generate-interaction');
  const request={ip:'test-ip',headers:{'idempotency-key':'single-request'},body:{projectId:'p',interactionType:'true-false',timestamp:10,transcript:state.records.get(jobPath).input.transcript,videoDuration:300}};
  const first=routeResponse();await handler(request,first);
  expect(first.json.mock.calls[0][0].creditsCost).toBe(1);
  expect(state.records.get('users/u').credits).toBe(6);
  expect(state.clients[0].httpOptions.timeout).toBe(25000);
  const retry=routeResponse();await handler(request,retry);
  expect(retry.json.mock.calls[0][0]).toEqual(first.json.mock.calls[0][0]);
  expect(state.generate).toHaveBeenCalledOnce();
  const cached=routeResponse();await handler({...request,headers:{'idempotency-key':'new-intent'}},cached);
  expect(cached.json.mock.calls[0][0].creditsCost).toBe(0);
  expect(cached.json.mock.calls[0][0].cached).toBe(true);
  expect(state.records.get('users/u').creditTransactions).toHaveLength(1);
  expect(state.records.get('users/u').credits).toBe(6);
});
test('individual API releases credits on provider failure',async()=>{
  state.generate.mockRejectedValue(new Error('Provider timed out'));
  const handler=aiHandlers().get('/api/generate-interaction'),res=routeResponse();
  await handler({ip:'test-ip',headers:{'idempotency-key':'timeout-request'},body:{projectId:'p',interactionType:'true-false',timestamp:10,transcript:state.records.get(jobPath).input.transcript,videoDuration:300}},res);
  expect(res.status).toHaveBeenCalledWith(500);
  expect(state.records.get('users/u').credits).toBe(7);
  const job=[...state.records.values()].find(j=>j.kind==='individual');
  expect(job.status).toBe('failed');expect(job.reservation.status).toBe('released');
});

test('single generation ignores forged captions and rejects non-owners and learner accounts', async () => {
  state.generate.mockResolvedValue({text:JSON.stringify({question:'A grounded question',isTrue:true,explanation:'The saved lesson concept'})});
  const handler = aiHandlers().get('/api/generate-interaction');
  const request = {ip:'ip',headers:{},body:{projectId:'p',interactionType:'true-false',timestamp:10,transcript:[{startTime:0,endTime:10,text:'FORGED CONTENT'}]}};
  await handler(request, routeResponse());
  expect(state.generate.mock.calls[0][0].contents).not.toContain('FORGED CONTENT');
  expect(state.generate.mock.calls[0][0].contents).toContain('An important lesson concept.');
  state.actor = 'other';
  const denied = routeResponse(); await handler(request, denied);
  expect(denied.status).toHaveBeenCalledWith(403);
  state.actor = 'u'; state.records.set('users/u', {credits:7,accountRole:'individual_learner'});
  const learner = routeResponse(); await handler(request, learner);
  expect(learner.status).toHaveBeenCalledWith(403);
  expect(state.generate).toHaveBeenCalledOnce();
});

test('shared call limits serialize concurrent reservations and release slots', async () => {
  vi.stubEnv('AI_MAX_CONCURRENT_CALLS','1');
  const results = await Promise.allSettled([reserveAICall('u',100,100), reserveAICall('u',100,100)]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  const accepted = results.find(result => result.status === 'fulfilled') as PromiseFulfilledResult<() => Promise<unknown>>;
  await accepted.value();
  const release = await reserveAICall('u',100,100); await release();
});

test('individual AI Write validates and returns follow-ups when adaptive practice is requested', async () => {
  const questions = ['beginner','beginner','intermediate','intermediate','advanced','advanced'].map((difficulty,index) => ({concept:'lesson concept',difficulty,question:`Practice question ${index}`,hint:'Consider the concept.',explanation:'The lesson explains the concept.',options:[{text:'Apply the concept',isCorrect:true},{text:'Ignore the concept',isCorrect:false},{text:'Reverse the concept',isCorrect:false}]}));
  state.generate.mockResolvedValue({text:JSON.stringify({question:'A grounded claim',isTrue:true,conceptTags:['lesson concept'],difficulty:'intermediate',adaptivePractice:{enabled:true,hint:'Consider the lesson.',questions}})});
  const response = routeResponse();
  await aiHandlers().get('/api/generate-interaction')({ip:'ip',headers:{},body:{projectId:'p',interactionType:'true-false',timestamp:10,adaptivePractice:true,difficulty:'intermediate',practiceFocus:'A grounded claim'}},response);
  const result = response.json.mock.calls[0][0];
  expect(result.interaction.adaptivePractice.questions).toHaveLength(6);
  expect(result.interaction.contributesToScore).toBe(false);
  expect(result.interaction.points).toBe(0);
  expect(result.interaction.conceptTags).toEqual(['lesson concept']);
  expect(state.records.get('users/u').credits).toBe(6);
});

test.each(['matching','categorization','ordering'])('individual AI Write supports %s with validated keys',async type=>{
  const draft={prompt:'Apply the lesson concepts',items:[{id:'a',text:'Prepare',targetId:'x'},{id:'b',text:'Execute',targetId:'y'}],targets:[{id:'x',text:'First phase'},{id:'y',text:'Second phase'}]};
  state.generate.mockResolvedValue({text:JSON.stringify(draft)});
  const response=routeResponse();
  await aiHandlers().get('/api/generate-interaction')({ip:'ip',headers:{},body:{projectId:'p',interactionType:type,timestamp:10}},response);
  expect(response.json.mock.calls[0][0].interaction).toMatchObject({type,pauseVideo:true,contributesToScore:true,items:expect.any(Array)});
});

test('AI Q&A uses saved teaching settings, ignores browser overrides, and separates cached preferences', async () => {
  const project=state.records.get('projects/p');
  project.publishing={aiQA:{teachingStyle:'guided',answerLength:'brief',language:'english',showTimestamps:false}};
  state.generate.mockResolvedValue({text:'A helpful lesson answer.'});
  const handler=aiHandlers().get('/api/ai-qa');
  const request={ip:'ip',headers:{},body:{projectId:'p',question:'Explain the concept',currentTime:30,settings:{language:'hindi',answerLength:'detailed'}}};
  const response=routeResponse();
  await handler(request,response);
  expect(response.json).toHaveBeenCalledWith(expect.objectContaining({answer:'A helpful lesson answer.'}));
  const config=state.generate.mock.calls[0][0].config;
  expect(config.maxOutputTokens).toBe(400);
  expect(config.systemInstruction).toContain('Language: English.');
  expect(config.systemInstruction).toContain('at most 80 words');
  expect(config.systemInstruction).toContain('Guide the learner');
  expect(config.systemInstruction).toContain('Do not include timestamp references');
  await handler(request,routeResponse());
  expect(state.generate).toHaveBeenCalledTimes(1);
  project.publishing.aiQA.answerLength='detailed';
  await handler(request,routeResponse());
  expect(state.generate).toHaveBeenCalledTimes(2);
  expect(state.generate.mock.calls[1][0].config.maxOutputTokens).toBe(1600);
});

test('global availability cutoff rejects before a provider call and refunds generation credits', async () => {
  vi.stubEnv('AI_ENABLED','false');
  const handler = aiHandlers().get('/api/generate-interaction'), response = routeResponse();
  await handler({ip:'ip',headers:{},body:{projectId:'p',interactionType:'true-false',timestamp:10}},response);
  expect(response.status).toHaveBeenCalledWith(503);
  expect(state.generate).not.toHaveBeenCalled();
  expect(state.records.get('users/u').credits).toBe(7);
});

test('daily usage totals and legacy daily caps do not block AI calls', async () => {
  vi.stubEnv('AI_GLOBAL_DAILY_BUDGET_USD','0');
  vi.stubEnv('AI_USER_DAILY_BUDGET_USD','0');
  vi.stubEnv('AI_USER_DAILY_CALL_LIMIT','0');
  const day = new Date().toISOString().slice(0,10);
  state.records.set(`aiUsageControls/user-u-${day}`, {calls:1000,reservedMicros:100_000_000,active:{}});
  state.records.set(`aiUsageControls/global-${day}`, {calls:1000,reservedMicros:100_000_000});
  const release = await reserveAICall('u',100,100);
  await release();
  expect(state.records.get(`aiUsageControls/user-u-${day}`).calls).toBe(1001);
});
