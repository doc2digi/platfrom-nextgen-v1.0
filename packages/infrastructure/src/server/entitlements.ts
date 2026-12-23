import { getActiveOrganizationMembership } from './organizationAccess';
import { createHash } from 'node:crypto';
import { adminFirestore } from './firebaseRuntime';
import { canPublishProject, canStartLearner, launchPlans, type PlanDefinition } from '../../../domain/src/billing/plans';

export type Workspace = { kind: 'individual' | 'organization'; id: string };
export const workspaceKey = (owner: Workspace) => `${owner.kind}_${owner.id}`;
const subscriptionRef = (owner: Workspace) => adminFirestore.collection('billingSubscriptions').doc(workspaceKey(owner));
const planConfigRef = () => adminFirestore.collection('platformBillingConfig').doc('plans');

function planFromOverrides(id: unknown, overrides: unknown): PlanDefinition {
  const fallback = billingPlan(id);
  if (!Array.isArray(overrides)) return fallback;
  const override = overrides.find((item: any) => item?.id === fallback.id);
  return override ? { ...fallback, ...override, id: fallback.id, name: fallback.name } : fallback;
}

export async function configuredPlans(): Promise<PlanDefinition[]> {
  const snapshot = await planConfigRef().get();
  const overrides = snapshot.data()?.plans;
  if (!Array.isArray(overrides)) return launchPlans;
  return launchPlans.map((fallback) => planFromOverrides(fallback.id, overrides));
}

export async function configuredBillingPlan(id: unknown): Promise<PlanDefinition> {
  const plans = await configuredPlans();
  return plans.find((item) => item.id === id) || plans[0];
}

export function billingPlan(id: unknown): PlanDefinition {
  return launchPlans.find((item) => item.id === id) || launchPlans[0];
}

export async function workspaceForCreator(uid: string): Promise<Workspace> {
  const profile = await adminFirestore.collection('users').doc(uid).get();
  const orgId = profile.data()?.accountScope === 'organization' ? profile.data()?.orgId : null;
  const member = typeof orgId === 'string' && orgId ? await getActiveOrganizationMembership(orgId, { uid, email: profile.data()?.email }) : null;
  return member ? { kind: 'organization', id: member.orgId } : { kind: 'individual', id: uid };
}

export async function activeEntitlement(owner: Workspace, at = Date.now()) {
  const snapshot = await subscriptionRef(owner).get();
  const data = snapshot.data();
  const paid = data?.status === 'active' && Number(data?.currentEnd || 0) > at;
  const plan = await configuredBillingPlan(paid ? data?.planId : 'free');
  // A paid billing cycle is anchored to Razorpay's charged period. Free renews on calendar months.
  const periodStart = paid ? Number(data?.currentStart) : Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth(), 1);
  const periodEnd = paid ? Number(data?.currentEnd) : Date.UTC(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth() + 1, 1);
  return { plan, periodStart, periodEnd, subscription: data || null };
}

export function learnerPeriodId(owner: Workspace, periodStart: number) {
  return `${workspaceKey(owner)}_${periodStart}`;
}

export async function publishedUsage(owner: Workspace) {
  const field = owner.kind === 'organization' ? 'orgId' : 'ownerUid';
  const query = await adminFirestore.collection('publishedVideoDeployments').where(field, '==', owner.id).where('status', '==', 'published').get();
  return new Set(query.docs.filter(doc => !doc.data().exampleLearnerUid).map((doc) => String(doc.data().projectId))).size;
}

export async function learnerUsage(owner: Workspace, periodStart: number) {
  const snap = await adminFirestore.collection('workspaceMonthlyLearners').doc(learnerPeriodId(owner, periodStart)).get();
  return Number(snap.data()?.count || 0);
}

export async function publishWithEntitlement(owner: Workspace, record: Record<string, unknown>) {
  const ref = adminFirestore.collection('publishedVideoDeployments').doc(String(record.id));
  const field = owner.kind === 'organization' ? 'orgId' : 'ownerUid';
  await adminFirestore.runTransaction(async (transaction) => {
    const [entitlement, planConfig] = await Promise.all([transaction.get(subscriptionRef(owner)), transaction.get(planConfigRef())]);
    const state = entitlement.data();
    const paid = state?.status === 'active' && Number(state.currentEnd || 0) > Date.now();
    const plan = planFromOverrides(paid ? state?.planId : 'free', planConfig.data()?.plans);
    const existing = await transaction.get(adminFirestore.collection('publishedVideoDeployments').where(field, '==', owner.id).where('status', '==', 'published'));
    const ids = new Set(existing.docs.filter(doc => !doc.data().exampleLearnerUid).map((doc) => String(doc.data().projectId)));
    if (!canPublishProject(plan, ids, String(record.projectId))) throw new Error('PUBLISHED_VIDEO_LIMIT');
    transaction.create(ref, record);
  });
}

/** Reserve a learner once in the workspace's billing period. Replays and other lessons are free. */
export async function countLearnerStart(owner: Workspace, learnerUid: string, createSession: (transaction: FirebaseFirestore.Transaction) => Promise<void> | void) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { plan, periodStart } = await activeEntitlement(owner);
    const periodRef = adminFirestore.collection('workspaceMonthlyLearners').doc(learnerPeriodId(owner, periodStart));
    const learnerHash = createHash('sha256').update(learnerUid).digest('hex');
    const learnerRef = periodRef.collection('learners').doc(learnerHash);
    try {
      await adminFirestore.runTransaction(async (transaction) => {
        const [subscription, period, existing, planConfig] = await Promise.all([transaction.get(subscriptionRef(owner)), transaction.get(periodRef), transaction.get(learnerRef), transaction.get(planConfigRef())]);
        const state = subscription.data();
        const paid = state?.status === 'active' && Number(state.currentEnd || 0) > Date.now();
        const currentPlan = planFromOverrides(paid ? state?.planId : 'free', planConfig.data()?.plans);
        const currentPeriod = paid ? Number(state.currentStart) : Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1);
        if (currentPlan.id !== plan.id || currentPeriod !== periodStart) throw new Error('BILLING_PERIOD_CHANGED');
        const count = Number(period.data()?.count || 0);
        await createSession(transaction);
        if (!existing.exists) {
          if (!canStartLearner(plan, count, false)) throw new Error('MONTHLY_LEARNER_LIMIT');
          transaction.set(learnerRef, { uid: learnerUid, firstStartedAt: Date.now() });
          transaction.set(periodRef, { owner, periodStart, count: count + 1, updatedAt: Date.now() }, { merge: true });
        }
      });
      return;
    } catch (error) {
      if (!(error instanceof Error && error.message === 'BILLING_PERIOD_CHANGED') || attempt === 1) throw error;
    }
  }
}

export function entitlementError(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  return code === 'PUBLISHED_VIDEO_LIMIT' || code === 'MONTHLY_LEARNER_LIMIT' ? code : null;
}
