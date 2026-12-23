// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { createAccountStore } from './store';

describe.skipIf(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ''))('Shared account data with separate product databases', () => {
  const app = initializeApp({ projectId: 'demo-cogverse-shared-accounts' }, 'shared-account-integration');
  let shared: Firestore;
  let academy: Firestore;
  let accounts: ReturnType<typeof createAccountStore>;
  const identity = { uid: 'one-person', email: 'person@example.com', name: 'Google Name' };
  beforeAll(() => { shared = getFirestore(app); academy = getFirestore(app, 'academy'); accounts = createAccountStore(shared, product => product === 'academy' ? academy : shared); });
  beforeEach(async () => {
    for (const db of [shared, academy]) for (const name of ['cogverseAccounts', 'cogverseBillingCustomers', 'cogverseAccountAudit', 'users', 'organizations', 'billingSubscriptions', 'platformTenantControls']) await db.recursiveDelete(db.collection(name));
  }, 30000);
  afterAll(async () => { await shared.terminate(); await academy.terminate(); await deleteApp(app); });
  test('one common profile remains authoritative across both product seeds without copying permissions', async () => {
    await accounts.profile(identity, { displayName: 'Original profile', accountRole: 'platform_admin', credits: 9999 });
    await accounts.update(identity, { displayName: 'Shared chosen name' });
    expect(await accounts.profile(identity, { displayName: 'Different product name' })).toMatchObject({ displayName: 'Shared chosen name', email: identity.email });
    const record = (await shared.doc('cogverseAccounts/one-person').get()).data();
    expect(record).not.toHaveProperty('accountRole'); expect(record).not.toHaveProperty('credits');
    expect((await academy.collection('users').get()).empty).toBe(true);
  });
  test('billing settings do not enroll an unused product or change existing balances and subscriptions', async () => {
    await academy.doc('users/one-person').set({ accountRole: 'individual_learner', credits: 75 });
    await academy.doc('billingSubscriptions/individual_one-person').set({ planId: 'academy-pro', status: 'active' });
    const overview = await accounts.billing(identity);
    expect(overview).toHaveLength(1);
    expect(overview[0]).toMatchObject({ product: 'academy', accounts: [{ key: 'academy:individual:one-person', credits: 75, planId: 'academy-pro', status: 'active' }] });
    expect((await shared.collection('users').get()).empty).toBe(true);
    expect((await academy.doc('users/one-person').get()).get('credits')).toBe(75);
    await accounts.billingContact(identity, { name: 'Personal buyer', email: 'billing@example.com' });
    expect(await accounts.billingContact(identity)).toMatchObject({ name: 'Personal buyer', email: 'billing@example.com' });
  });
  test('organization billing requires a matching active admin membership in that product', async () => {
    await academy.doc('users/one-person').set({ accountScope: 'organization', accountRole: 'organization_admin', orgId: 'school', credits: 5 });
    await academy.doc('organizations/school').set({ name: 'School' });
    await academy.doc('organizations/school/memberAccess/one-person').set({ orgId: 'school', status: 'active' });
    await academy.doc('organizations/school/members/one-person').set({ email: identity.email, role: 'organization_learner', status: 'active' });
    expect((await accounts.billing(identity))[0].accounts).toHaveLength(1);
    await academy.doc('organizations/school/members/one-person').update({ role: 'organization_admin' });
    await academy.doc('platformTenantControls/school').set({ creditBalance: 120 });
    expect((await accounts.billing(identity))[0].accounts).toHaveLength(2);
    await academy.doc('platformTenantControls/school').update({ status: 'suspended' });
    expect((await accounts.billing(identity))[0].accounts).toHaveLength(1);
  });
});
