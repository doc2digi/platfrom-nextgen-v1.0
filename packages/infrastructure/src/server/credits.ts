import { FieldValue } from 'firebase-admin/firestore';
import { AIProtectionError, aiLimit } from './aiProtection';
import { resolveActiveOrganizationMembership } from './organizationAccess';
import express from "express";
import { adminFirestore } from "./firebaseRuntime";
import { isAuthTokenError, requireAuthenticatedUser, authErrorStatus } from "./auth";
import { activeEntitlement, workspaceKey, type Workspace } from './entitlements';

/** Grants Free's monthly allowance once for each workspace and calendar month. */
export async function ensureFreeMonthlyGrant(owner: Workspace): Promise<void> {
  const entitlement = await activeEntitlement(owner);
  if (entitlement.plan.id !== 'free') return;
  const grant = Number(entitlement.plan.monthlyCredits || 0);
  if (!grant) return;
  const grantId = `free_${workspaceKey(owner)}_${entitlement.periodStart}`;
  const grantRef = adminFirestore.collection('billingCreditLedger').doc(grantId);
  const balanceRef = owner.kind === 'organization' ? adminFirestore.collection(TENANT_CONTROLS).doc(owner.id) : adminFirestore.collection('users').doc(owner.id);
  await adminFirestore.runTransaction(async (tx) => {
    const [existingGrant, balance] = await Promise.all([tx.get(grantRef), tx.get(balanceRef)]);
    if (existingGrant.exists) return;
    const data = balance.data();
    const previousMonthly = Number(data?.monthlyCreditBalance || 0);
    const base = Number(data?.[owner.kind === 'organization' ? 'creditBalance' : 'credits'] ?? (owner.kind === 'individual' ? DEFAULT_FREE_CREDITS : 0));
    const next = Math.max(0, base - previousMonthly) + grant;
    const now = Date.now();
    tx.set(balanceRef, owner.kind === 'organization' ? { creditBalance: next, monthlyCreditBalance: grant, monthlyCreditExpiresAt: entitlement.periodEnd, updatedAt: now } : { credits: next, monthlyCreditBalance: grant, monthlyCreditExpiresAt: entitlement.periodEnd, updatedAt: new Date(now).toISOString() }, { merge: true });
    tx.create(grantRef, { type: 'recurring_plan_credit', owner, credits: grant, balanceAfter: next, periodStart: entitlement.periodStart, periodEnd: entitlement.periodEnd, createdAt: now });
  });
}

export interface CreditTransaction {
  id: string;
  timestamp: number;
  action: string;
  creditsCost: number;
  remainingCredits: number;
}

export interface CreditState {
  credits: number;
  transactions: CreditTransaction[];
}

const DEFAULT_FREE_CREDITS = 20;
const CREDIT_HISTORY_LIMIT = 50;
const ORGANIZATIONS = 'organizations';
const MEMBERS = 'members';
const TENANT_CONTROLS = 'platformTenantControls';

function buildTransaction(action: string, creditsCost: number, remainingCredits: number): CreditTransaction {
  return {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    action,
    creditsCost,
    remainingCredits,
  };
}

/** Required published activities spend the publisher workspace pool, without learner allocations. */
export async function chargeRequiredLessonActivity(owner: Workspace, action: string): Promise<void> {
  if (!owner?.id || !['individual', 'organization'].includes(owner.kind)) throw new AIProtectionError('Lesson AI funding is unavailable.', 503);
  if (owner.kind === 'individual') {
    await adjustCredits(owner.id, -1, action, { enforceSufficientBalance: true });
    return;
  }
  await ensureFreeMonthlyGrant(owner);
  const ref = adminFirestore.collection(TENANT_CONTROLS).doc(owner.id);
  await adminFirestore.runTransaction(async tx => {
    const data = (await tx.get(ref)).data() || {};
    const monthly = Number(data.monthlyCreditExpiresAt || 0) > Date.now() ? Number(data.monthlyCreditBalance || 0) : 0;
    const balance = Math.max(0, Number(data.creditBalance || 0) - Number(data.monthlyCreditBalance || 0) + monthly);
    if (balance < 1) throw new AIProtectionError('The lesson AI allowance is unavailable. You can submit your answer for review.', 402);
    tx.set(ref, { creditBalance: balance - 1, monthlyCreditBalance: Math.max(0, monthly - 1), creditTransactions: [buildTransaction(action, 1, balance - 1), ...(data.creditTransactions || [])].slice(0, CREDIT_HISTORY_LIMIT), updatedAt: Date.now() }, { merge: true });
  });
}

export async function getOrCreateCreditState(uid: string): Promise<CreditState> {
  await ensureFreeMonthlyGrant({ kind: 'individual', id: uid });
  const userRef = adminFirestore.collection("users").doc(uid);
  const snap = await userRef.get();

  if (!snap.exists) {
    return {
      credits: DEFAULT_FREE_CREDITS,
      transactions: [buildTransaction("Welcome Bonus Free Trial", -DEFAULT_FREE_CREDITS, DEFAULT_FREE_CREDITS)],
    };
  }

  const data = snap.data() as Record<string, any>;
  return {
    credits: Math.max(0, Number(data.credits || 0) - (Number(data.monthlyCreditExpiresAt || 0) <= Date.now() ? Number(data.monthlyCreditBalance || 0) : 0)),
    transactions: Array.isArray(data.creditTransactions) ? data.creditTransactions : [],
  };
}

export async function adjustCredits(
  uid: string,
  delta: number,
  action: string,
  opts?: { enforceSufficientBalance?: boolean },
): Promise<CreditState> {
  await ensureFreeMonthlyGrant({ kind: 'individual', id: uid });
  const userRef = adminFirestore.collection("users").doc(uid);

  return adminFirestore.runTransaction(async (transaction) => {
    const snap = await transaction.get(userRef);
    const existing = snap.exists ? (snap.data() as Record<string, any>) : {};
    const monthlyExpired = Number(existing.monthlyCreditExpiresAt || 0) <= Date.now();
    const currentCredits = snap.exists ? Math.max(0, Number(existing.credits || 0) - (monthlyExpired ? Number(existing.monthlyCreditBalance || 0) : 0)) : DEFAULT_FREE_CREDITS;
    const existingTransactions = Array.isArray(existing.creditTransactions)
      ? existing.creditTransactions
      : [buildTransaction("Welcome Bonus Free Trial", -DEFAULT_FREE_CREDITS, DEFAULT_FREE_CREDITS)];

    if (opts?.enforceSufficientBalance && currentCredits + delta < 0) {
      throw new Error("INSUFFICIENT_CREDITS");
    }

    const nextCredits = Math.max(0, currentCredits + delta);
    const monthlyCreditBalance = Math.max(0, (monthlyExpired ? 0 : Number(existing.monthlyCreditBalance || 0)) + Math.min(0, delta));
    const creditsCost = delta < 0 ? Math.abs(delta) : -delta;
    const nextTransactions = [buildTransaction(action, creditsCost, nextCredits), ...existingTransactions].slice(
      0,
      CREDIT_HISTORY_LIMIT,
    );

    transaction.set(
      userRef,
      {
        credits: nextCredits,
        monthlyCreditBalance,
        creditTransactions: nextTransactions,
      },
      { merge: true },
    );

    return {
      credits: nextCredits,
      transactions: nextTransactions,
    };
  });
}

async function resolveCreditAccount(uid: string, email?: string): Promise<{ kind: 'user'; id: string } | { kind: 'organization'; id: string; memberId: string }> {
  const membership = await resolveActiveOrganizationMembership({ uid, email });
  return membership ? { kind: 'organization', id: membership.orgId, memberId: membership.memberId } : { kind: 'user', id: uid };
}

/** Charges the verified member's organization pool when present, otherwise their personal balance. */
export async function adjustCreditsForActor(
  actor: { uid: string; email?: string }, delta: number, action: string, opts?: { enforceSufficientBalance?: boolean },
): Promise<CreditState> {
  const account = await resolveCreditAccount(actor.uid, actor.email);
  if (account.kind === 'user') return adjustCredits(actor.uid, delta, action, opts);
  await ensureFreeMonthlyGrant({ kind: 'organization', id: account.id });

  const controlRef = adminFirestore.collection(TENANT_CONTROLS).doc(account.id);
  const memberRef = adminFirestore.collection(ORGANIZATIONS).doc(account.id).collection(MEMBERS).doc(account.memberId);
  return adminFirestore.runTransaction(async (transaction) => {
    const [snapshot, memberSnapshot] = await Promise.all([transaction.get(controlRef), transaction.get(memberRef)]);
    const existing = snapshot.exists ? (snapshot.data() as Record<string, any>) : {};
    const member = memberSnapshot.exists ? (memberSnapshot.data() as Record<string, any>) : null;
    if (!member || member.status !== 'active') throw new Error('MEMBER_NOT_ACTIVE');
    const monthlyExpired = Number(existing.monthlyCreditExpiresAt || 0) <= Date.now();
    const currentCredits = Math.max(0, Number(existing.creditBalance || 0) - (monthlyExpired ? Number(existing.monthlyCreditBalance || 0) : 0));
    if (opts?.enforceSufficientBalance && currentCredits + delta < 0) throw new Error('INSUFFICIENT_CREDITS');
    const allocation = Number(member.creditAllocation || 0);
    const used = Number(member.creditUsed || 0);
    const spend = delta < 0 ? Math.abs(delta) : 0;
    // Organization pool credits are not automatically available to members.
    // An administrator must explicitly assign a positive per-member
    // allocation before that member can use AI.
    if (opts?.enforceSufficientBalance && allocation <= 0) throw new Error('MEMBER_CREDIT_NOT_ALLOCATED');
    if (opts?.enforceSufficientBalance && used + spend > allocation) throw new Error('MEMBER_CREDIT_LIMIT_REACHED');
    const credits = Math.max(0, currentCredits + delta);
    const history = Array.isArray(existing.creditTransactions) ? existing.creditTransactions : [];
    const creditsCost = delta < 0 ? Math.abs(delta) : -delta;
    const transactions = [buildTransaction(action, creditsCost, credits), ...history].slice(0, CREDIT_HISTORY_LIMIT);
    transaction.set(controlRef, { organizationId: account.id, creditBalance: credits, monthlyCreditBalance: Math.max(0, (monthlyExpired ? 0 : Number(existing.monthlyCreditBalance || 0)) + Math.min(0, delta)), creditTransactions: transactions, updatedAt: Date.now() }, { merge: true });
    transaction.update(memberRef, { creditUsed: Math.max(0, used + spend) });
    return { credits, transactions };
  });
}

export async function getCreditStateForActor(actor: { uid: string; email?: string }): Promise<CreditState & { accountScope: 'personal' | 'organization'; allocation?: number; used?: number }> {
  const account = await resolveCreditAccount(actor.uid, actor.email);
  if (account.kind === 'user') return { ...(await getOrCreateCreditState(actor.uid)), accountScope: 'personal' };
  await ensureFreeMonthlyGrant({ kind: 'organization', id: account.id });
  const [controlSnapshot, memberSnapshot] = await Promise.all([
    adminFirestore.collection(TENANT_CONTROLS).doc(account.id).get(),
    adminFirestore.collection(ORGANIZATIONS).doc(account.id).collection(MEMBERS).doc(account.memberId).get(),
  ]);
  const control = controlSnapshot.data() as Record<string, any> | undefined;
  const member = memberSnapshot.data() as Record<string, any> | undefined;
  return {
    credits: Math.max(0, Number(control?.creditBalance || 0) - (Number(control?.monthlyCreditExpiresAt || 0) <= Date.now() ? Number(control?.monthlyCreditBalance || 0) : 0)),
    transactions: Array.isArray(control?.creditTransactions) ? control.creditTransactions : [],
    accountScope: 'organization',
    allocation: Number(member?.creditAllocation || 0),
    used: Number(member?.creditUsed || 0),
  };
}

export function registerCreditRoutes(app: express.Express) {
  app.get("/api/credits", async (req, res) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      const creditState = await getCreditStateForActor(actor);
      return res.json({ ok: true, ...creditState });
    } catch (err: any) {
      if (isAuthTokenError(err)) {
        return res.status(authErrorStatus(err)).json({ error: "Authentication is required" });
      }
      console.error("Failed to fetch credits:", err);
      return res.status(500).json({ error: err.message || "Failed to fetch credits" });
    }
  });

  app.post("/api/credits/purchase", async (req, res) => {
    return res.status(410).json({ error: 'USE_VERIFIED_BILLING_CHECKOUT', message: 'Purchase credits through the billing checkout.' });
  });
}

/** Reserve and create a job atomically, pinned to the verified billing account. */
export async function reserveGenerationCredits(actor: { uid: string; email?: string }, jobId: string, cost: number, job: Record<string, any>): Promise<Record<string, any>> {
  const account = await resolveCreditAccount(actor.uid, actor.email);
  await ensureFreeMonthlyGrant({ kind: account.kind === 'user' ? 'individual' : 'organization', id: account.id });
  const balanceRef = adminFirestore.collection(account.kind === 'user' ? 'users' : TENANT_CONTROLS).doc(account.id);
  const memberRef = account.kind === 'organization' ? adminFirestore.collection(ORGANIZATIONS).doc(account.id).collection(MEMBERS).doc(account.memberId) : null;
  const jobRef = adminFirestore.collection('aiGenerationJobs').doc(jobId);
  const quotaRef = adminFirestore.collection('aiGenerationLimits').doc(actor.uid);
  return adminFirestore.runTransaction(async tx => {
    const [previous, balance, memberSnap, quotaSnap] = await Promise.all([tx.get(jobRef), tx.get(balanceRef), memberRef ? tx.get(memberRef) : Promise.resolve(null), tx.get(quotaRef)]);
    if (previous.exists) return previous.data()!;
    if (!Number.isFinite(cost) || cost < 0) throw new Error('INVALID_CREDIT_COST');
    const quota = quotaSnap.data() || {};
    const day = new Date().toISOString().slice(0, 10);
    const active = Object.fromEntries(Object.entries(quota.active || {}).filter(([, slot]: any) => slot.expiresAt > Date.now()));
    const bulk = job.kind !== 'individual';
    if (Object.values(active).filter((slot: any) => slot.bulk === bulk).length >= (bulk ? aiLimit('AI_MAX_ACTIVE_BULK_JOBS', 2) : aiLimit('AI_MAX_ACTIVE_SINGLE_JOBS', 3))) throw new AIProtectionError('Please wait for your current generation jobs to finish.');
    const used = quota.day === day ? Number(quota.units || 0) : 0;
    const data = balance.data() || {};
    const field = account.kind === 'user' ? 'credits' : 'creditBalance';
    const expired = Number(data.monthlyCreditExpiresAt || 0) <= Date.now();
    const monthly = expired ? 0 : Number(data.monthlyCreditBalance || 0);
    const available = balance.exists ? Math.max(0, Number(data[field] || 0) - (expired ? Number(data.monthlyCreditBalance || 0) : 0)) : account.kind === 'user' ? DEFAULT_FREE_CREDITS : 0;
    if (available < cost) throw new Error('INSUFFICIENT_CREDITS');
    const member = memberSnap?.data();
    if (memberRef) {
      if (member?.status !== 'active') throw new Error('MEMBER_NOT_ACTIVE');
      if (cost > 0 && !Number(member.creditAllocation || 0)) throw new Error('MEMBER_CREDIT_NOT_ALLOCATED');
      if (cost > 0 && Number(member.creditUsed || 0) + cost > Number(member.creditAllocation)) throw new Error('MEMBER_CREDIT_LIMIT_REACHED');
      tx.update(memberRef, { creditUsed: Number(member.creditUsed || 0) + cost });
    }
    tx.set(balanceRef, { [field]: available - cost, monthlyCreditBalance: Math.max(0, monthly - cost) }, { merge: true });
    tx.set(quotaRef, { day, units: used + cost, active: { ...active, [jobId]: { bulk, expiresAt: Date.now() + (bulk ? 24 * 3600_000 : 120_000) } } });
    const record = { ...job, quotaUid: actor.uid, quotaJobId: jobId, reservation: { account, cost, status: 'reserved', monthlyCost: Math.min(monthly, cost), monthlyExpiresAt: Number(data.monthlyCreditExpiresAt || 0) } };
    tx.create(jobRef, record);
    return record;
  });
}

/** Called after all transaction reads. Job state and billing settle in the same commit. */
export function settleGenerationCredits(tx: import('firebase-admin/firestore').Transaction, job: Record<string, any>, balance: Record<string, any>, member: Record<string, any> | undefined, success: boolean) {
  const r = job.reservation;
  if (r.status !== 'reserved') return;
  if (job.quotaUid && job.quotaJobId) tx.update(adminFirestore.collection('aiGenerationLimits').doc(job.quotaUid), { [`active.${job.quotaJobId}`]: FieldValue.delete() });
  const a = r.account;
  const ref = adminFirestore.collection(a.kind === 'user' ? 'users' : TENANT_CONTROLS).doc(a.id);
  const field = a.kind === 'user' ? 'credits' : 'creditBalance';
  if (!success) {
    const restoredMonthly = r.monthlyExpiresAt > Date.now() && r.monthlyExpiresAt === balance.monthlyCreditExpiresAt ? r.monthlyCost : 0;
    tx.set(ref, { [field]: Number(balance[field] || 0) + r.cost - r.monthlyCost + restoredMonthly, monthlyCreditBalance: Number(balance.monthlyCreditBalance || 0) + restoredMonthly }, { merge: true });
    if (a.kind === 'organization' && member) tx.update(adminFirestore.collection(ORGANIZATIONS).doc(a.id).collection(MEMBERS).doc(a.memberId), { creditUsed: Math.max(0, Number(member.creditUsed || 0) - r.cost) });
  } else if (r.cost > 0) {
    const action = typeof job.billingAction === 'string' ? job.billingAction : job.kind === 'assessment' ? 'AI assessment generation' : job.kind === 'individual' ? 'AI individual interaction' : 'AI timeline generation';
    tx.set(ref, { creditTransactions: [buildTransaction(action, r.cost, Number(balance[field] || 0)), ...(balance.creditTransactions || [])].slice(0, CREDIT_HISTORY_LIMIT) }, { merge: true });
  }
}
