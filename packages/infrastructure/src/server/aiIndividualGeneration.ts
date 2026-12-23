import { createHash, randomUUID } from 'node:crypto';
import { adminFirestore } from './firebaseRuntime';
import { reserveGenerationCredits, settleGenerationCredits } from './credits';

const jobs = () => adminFirestore.collection('aiGenerationJobs');
export async function beginIndividualGeneration(actor: {uid:string;email?:string}, requestKey: string, inputHash: string, cost: number, billingAction = 'AI individual interaction') {
  const id = createHash('sha256').update(`${actor.uid}:individual:${requestKey}`).digest('hex');
  const lease = randomUUID();
  const job = await reserveGenerationCredits(actor,id,cost,{kind:'individual',billingAction,uid:actor.uid,inputHash,status:'generating',lease,leaseUntil:Date.now()+120_000,createdAt:Date.now(),updatedAt:Date.now(),completedChunks:0,totalChunks:1});
  if (job.inputHash !== inputHash) throw new Error('IDEMPOTENCY_KEY_CONFLICT');
  if (job.status === 'completed') return {id,lease,result:job.result};
  if (job.status === 'failed') throw new Error('GENERATION_FAILED');
  if (job.lease !== lease) throw new Error('GENERATION_IN_PROGRESS');
  return {id,lease};
}

export async function finishIndividualGeneration(id: string, lease: string, result?: Record<string, any>, error?: string) {
  const ref = jobs().doc(id);
  const safeResult = result ? JSON.parse(JSON.stringify(result)) : undefined;
  if (safeResult && Buffer.byteLength(JSON.stringify(safeResult)) > 800_000) throw new Error('Individual response exceeds the supported size');
  return adminFirestore.runTransaction(async tx => {
    const snap = await tx.get(ref), job = snap.data();
    if (!job || job.lease !== lease) throw new Error('LEASE_LOST');
    if (job.status === 'completed') return job.result;
    if (job.status === 'failed') { if (safeResult) throw new Error('GENERATION_FAILED'); return; }
    const account = job.reservation.account;
    const balanceRef = adminFirestore.collection(account.kind === 'user' ? 'users' : 'platformTenantControls').doc(account.id);
    const memberRef = account.kind === 'organization' ? adminFirestore.collection('organizations').doc(account.id).collection('members').doc(account.memberId) : null;
    const [balance,member] = await Promise.all([tx.get(balanceRef),memberRef ? tx.get(memberRef) : Promise.resolve(null)]);
    settleGenerationCredits(tx,job,balance.data() || {},member?.data(),Boolean(safeResult));
    tx.update(ref,{status:safeResult ? 'completed' : 'failed','reservation.status':safeResult ? 'committed' : 'released',completedChunks:safeResult ? 1 : 0,leaseUntil:0,updatedAt:Date.now(),...(safeResult ? {result:safeResult,error:null} : {error:String(error || 'Individual generation failed').slice(0,300)})});
    return safeResult;
  });
}

export async function expireIndividualGeneration(id: string) {
  const job = (await jobs().doc(id).get()).data();
  if (job?.kind === 'individual' && job.status === 'generating' && job.leaseUntil <= Date.now()) await finishIndividualGeneration(id,job.lease,undefined,'The request expired before completion. Reserved credits were released.');
}
