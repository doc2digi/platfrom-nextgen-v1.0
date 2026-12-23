import { beforeEach, test, expect, vi } from 'vitest';
const state = vi.hoisted(() => ({ records: new Map<string, any>(), membership: null as any, queue: Promise.resolve() as Promise<any> }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: async () => state.membership }));
vi.mock('../entitlements', () => ({ activeEntitlement: async () => ({plan: {id: 'paid'}}), workspaceKey: () => 'test' }));
vi.mock('../firebaseRuntime', () => {
  const doc = (path: string): any => ({ path, get: async () => ({exists: state.records.has(path), data: () => state.records.get(path)}), collection: (name: string) => ({doc: (id: string) => doc(`${path}/${name}/${id}`)}) });
  return {adminFirestore: {
    collection: (path: string) => ({doc: (id: string) => doc(`${path}/${id}`)}),
    runTransaction: (work: any) => {
      const task = state.queue.catch(() => {}).then(async () => {
        const writes: (() => void)[] = [];
        const tx = {
          get: (ref: any) => ref.get(),
          set: (ref: any, data: any, options?: any) => writes.push(() => state.records.set(ref.path, options?.merge ? {...state.records.get(ref.path), ...data} : data)),
          update: (ref: any, data: any) => writes.push(() => state.records.set(ref.path, {...state.records.get(ref.path), ...data})),
          create: (ref: any, data: any) => writes.push(() => state.records.set(ref.path, data)),
        };
        const result = await work(tx); writes.forEach(write => write()); return result;
      });
      state.queue = task; return task;
    }
  }};
});
import { reserveGenerationCredits, settleGenerationCredits, chargeRequiredLessonActivity } from '../credits';
import { adminFirestore } from '../firebaseRuntime';
beforeEach(() => { state.records.clear(); state.membership = null; state.queue = Promise.resolve(); });
test('bulk slots limit concurrent jobs while daily totals do not restrict allocated credits', async () => {
  state.records.set('users/u', {credits:1000});
  const outcomes = await Promise.allSettled(['a','b','c'].map(id => reserveGenerationCredits({uid:'u'},id,1,{kind:'interactions'})));
  expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(2);
  expect(state.records.get('users/u').credits).toBe(998);
  state.records.set('aiGenerationLimits/u',{day:new Date().toISOString().slice(0,10),units:100,active:{}});
  vi.stubEnv('AI_USER_DAILY_GENERATION_CREDITS','0');
  try {
    await reserveGenerationCredits({uid:'u'},'over-daily-limit',101,{});
    expect(state.records.get('users/u').credits).toBe(897);
  } finally { vi.unstubAllEnvs(); }
});

test('concurrent retries reserve once and competing jobs cannot overspend', async () => {
  state.records.set('users/u', {credits: 4});
  await Promise.all([reserveGenerationCredits({uid:'u'},'job',3,{status:'queued'}), reserveGenerationCredits({uid:'u'},'job',3,{status:'queued'})]);
  expect(state.records.get('users/u').credits).toBe(1);
  await expect(reserveGenerationCredits({uid:'u'},'second',3,{})).rejects.toThrow('INSUFFICIENT_CREDITS');
  expect(state.records.has('aiGenerationJobs/second')).toBe(false);
});

test('organization reserve enforces allocation and releases the pinned account even after membership changes', async () => {
  state.membership = {orgId:'org',memberId:'m'};
  state.records.set('platformTenantControls/org', {creditBalance:10});
  state.records.set('organizations/org/members/m', {status:'active',creditAllocation:4,creditUsed:0});
  const job = await reserveGenerationCredits({uid:'u'},'job',3,{});
  expect(state.records.get('platformTenantControls/org').creditBalance).toBe(7);
  expect(state.records.get('organizations/org/members/m').creditUsed).toBe(3);
  await expect(reserveGenerationCredits({uid:'u'},'other',3,{})).rejects.toThrow('MEMBER_CREDIT_LIMIT_REACHED');
  state.membership = null;
  await adminFirestore.runTransaction(async tx => settleGenerationCredits(tx,job,state.records.get('platformTenantControls/org'),state.records.get('organizations/org/members/m'),false));
  expect(state.records.get('platformTenantControls/org').creditBalance).toBe(10);
  expect(state.records.get('organizations/org/members/m').creditUsed).toBe(0);
});

test('settlement commits once and released expired monthly credits never become purchased credits', async () => {
  state.records.set('users/u', {credits:10,monthlyCreditBalance:6,monthlyCreditExpiresAt:Date.now()+60000});
  const job = await reserveGenerationCredits({uid:'u'},'job',3,{});
  job.reservation.monthlyExpiresAt = Date.now()-1;
  await adminFirestore.runTransaction(async tx => settleGenerationCredits(tx,job,state.records.get('users/u'),undefined,false));
  expect(state.records.get('users/u').credits).toBe(7);
  job.reservation.status = 'released';
  await adminFirestore.runTransaction(async tx => settleGenerationCredits(tx,job,state.records.get('users/u'),undefined,true));
  expect(state.records.get('users/u').creditTransactions).toBeUndefined();
});

// Synchronous AI Write uses the same reservation ledger and stores its response
// before the HTTP response, so a lost response can be replayed without charging.
// Synchronous AI Write uses the same reservation ledger and stores its response
// before the HTTP response, so a lost response can be replayed without charging.
import { beginIndividualGeneration, finishIndividualGeneration, expireIndividualGeneration } from '../aiIndividualGeneration';
test('individual retries replay a committed response and never reserve or charge twice',async()=>{
  state.records.set('users/u',{credits:2});
  const request = await beginIndividualGeneration({uid:'u'},'request-key','input-hash',1);
  expect(state.records.get('users/u').credits).toBe(1);
  await expect(beginIndividualGeneration({uid:'u'},'request-key','input-hash',1)).rejects.toThrow('GENERATION_IN_PROGRESS');
  await finishIndividualGeneration(request.id,request.lease,{interaction:{id:'draft'},creditsCost:1});
  const replay = await beginIndividualGeneration({uid:'u'},'request-key','input-hash',1);
  expect(replay.result).toEqual({interaction:{id:'draft'},creditsCost:1});
  expect(state.records.get('users/u').credits).toBe(1);
  expect(state.records.get('users/u').creditTransactions).toHaveLength(1);
  await expect(beginIndividualGeneration({uid:'u'},'request-key','changed-input',1)).rejects.toThrow('IDEMPOTENCY_KEY_CONFLICT');
});
test('expired individual requests release reservations exactly once',async()=>{
  state.records.set('users/u',{credits:2});
  const request = await beginIndividualGeneration({uid:'u'},'request-key','input-hash',1);
  state.records.get(`aiGenerationJobs/${request.id}`).leaseUntil=Date.now()-1;
  await expireIndividualGeneration(request.id);await expireIndividualGeneration(request.id);
  expect(state.records.get('users/u').credits).toBe(2);
  expect(state.records.get(`aiGenerationJobs/${request.id}`).status).toBe('failed');
  await expect(finishIndividualGeneration(request.id,request.lease,{interaction:{id:'late-draft'}})).rejects.toThrow('GENERATION_FAILED');
});
test('cached individual drafts remain free for an active organization member without an allocation',async()=>{
  state.membership={orgId:'org',memberId:'m'};
  state.records.set('platformTenantControls/org',{creditBalance:0});
  state.records.set('organizations/org/members/m',{status:'active',creditAllocation:0,creditUsed:0});
  const request = await beginIndividualGeneration({uid:'u'},'cached','input-hash',0);
  await finishIndividualGeneration(request.id,request.lease,{interaction:{id:'cached'},creditsCost:0});
  expect(state.records.get('platformTenantControls/org').creditBalance).toBe(0);
  expect(state.records.get('platformTenantControls/org').creditTransactions).toBeUndefined();
  expect(state.records.get('organizations/org/members/m').creditUsed).toBe(0);
});

 test('required lesson AI charges the publisher rather than the learner', async () => {
  state.records.set('users/publisher', { credits: 3 });
  state.records.set('users/learner', { credits: 0 });
  await chargeRequiredLessonActivity({ kind: 'individual', id: 'publisher' }, 'Required check');
  expect(state.records.get('users/publisher').credits).toBe(2);
  expect(state.records.get('users/learner').credits).toBe(0);
});

test('required organization AI uses the pool without a learner allocation and enforces balance', async () => {
  state.records.set('platformTenantControls/org', { creditBalance: 1 });
  await chargeRequiredLessonActivity({ kind: 'organization', id: 'org' }, 'Required check');
  expect(state.records.get('platformTenantControls/org').creditBalance).toBe(0);
  await expect(chargeRequiredLessonActivity({ kind: 'organization', id: 'org' }, 'Required check')).rejects.toThrow('lesson AI allowance');
});
