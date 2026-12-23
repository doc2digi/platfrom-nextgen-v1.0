import type { Firestore } from 'firebase-admin/firestore';
import { products, type Product } from '../../packages/types';

export type SharedProfile = { uid: string; email: string; displayName: string; photoURL: string; phoneNumber: string };
export type AccountIdentity = { uid: string; email?: string; name?: string; picture?: string };
export const productBillingKey = (product: Product, kind: 'individual' | 'organization', id: string) => `${product}:${kind}:${id}`;
const fail = (message: string): never => { throw Object.assign(new Error(message), { status: 400 }); };
export function profileChanges(raw: Record<string, unknown>) {
  const allowed = ['displayName', 'photoURL', 'phoneNumber'];
  if (Object.keys(raw).some(key => !allowed.includes(key))) fail('Only name, avatar and phone settings can be updated here.');
  const result: Record<string, string> = {};
  for (const key of Object.keys(raw)) {
    if (typeof raw[key] !== 'string') fail('Account settings must be text.');
    const value = (raw[key] as string).trim();
    if (key === 'displayName' && (!value || value.length > 120 || /[<>\r\n]/.test(value))) fail('Enter a name of up to 120 characters.');
    if (key === 'phoneNumber' && value && !/^\+?[\d ().-]{7,25}$/.test(value)) fail('Enter a valid phone number.');
    if (key === 'photoURL' && value) {
      try { if (new URL(value).protocol !== 'https:' || value.length > 2048) throw new Error(); } catch { fail('Use an HTTPS avatar URL.'); }
    }
    result[key] = value;
  }
  return result;
}

// The default database holds shared identity metadata in dedicated, server-only
// collections. Product users/roles/ledgers remain in their existing databases.
export function createAccountStore(shared: Firestore, productDb: (product: Product) => Firestore) {
  async function profile(identity: AccountIdentity, seed: Record<string, any> = {}): Promise<SharedProfile> {
    const ref = shared.collection('cogverseAccounts').doc(identity.uid);
    return shared.runTransaction(async tx => {
      const old = await tx.get(ref);
      const data = old.data();
      const common = { uid: identity.uid, email: identity.email || '', displayName: String(data?.displayName ?? seed.displayName ?? identity.name ?? ''),
        photoURL: String(data?.photoURL ?? seed.photoURL ?? identity.picture ?? ''), phoneNumber: String(data?.phoneNumber ?? seed.phoneNumber ?? '') };
      if (!old.exists) tx.create(ref, { ...common, createdAt: Date.now(), updatedAt: Date.now(), schemaVersion: 1 });
      else if (data?.email !== common.email) tx.update(ref, { email: common.email, updatedAt: Date.now() });
      return common;
    });
  }
  async function update(identity: AccountIdentity, raw: Record<string, unknown>) {
    const changes = profileChanges(raw);
    await profile(identity);
    const ref = shared.collection('cogverseAccounts').doc(identity.uid);
    await shared.runTransaction(async tx => {
      await tx.get(ref);
      tx.update(ref, { ...changes, updatedAt: Date.now() });
      tx.create(shared.collection('cogverseAccountAudit').doc(), { uid: identity.uid, action: 'profile.update', fields: Object.keys(changes), at: Date.now() });
    });
    return profile(identity);
  }
  async function billing(identity: AccountIdentity) {
    const overview = [];
    for (const product of Object.keys(products) as Product[]) {
      const db = productDb(product);
      try {
        const user = await db.collection('users').doc(identity.uid).get();
        if (!user.exists) continue; // Visiting account settings never enrolls another product.
        const data = user.data()!;
        const owners: { kind: 'individual' | 'organization'; id: string }[] = [{ kind: 'individual', id: identity.uid }];
        if (data.accountScope === 'organization' && typeof data.orgId === 'string' && data.accessStatus !== 'suspended') {
          const org = db.collection('organizations').doc(data.orgId);
          const [organization, access, control, roster] = await Promise.all([org.get(), org.collection('memberAccess').doc(identity.uid).get(),
            db.collection('platformTenantControls').doc(data.orgId).get(), org.collection('members').where('email', '==', String(identity.email).toLowerCase()).get()]);
          if (organization.exists && !organization.get('archivedAt') && access.get('status') === 'active' && access.get('orgId') === data.orgId && control.get('status') !== 'suspended' &&
            roster.docs.some(member => member.get('role') === 'organization_admin' && member.get('status') === 'active')) owners.push({ kind: 'organization', id: data.orgId });
        }
        const accounts = await Promise.all(owners.map(async owner => {
          const subscription = (await db.collection('billingSubscriptions').doc(`${owner.kind}_${owner.id}`).get()).data();
          const credits = owner.kind === 'individual' ? data.credits : (await db.collection('platformTenantControls').doc(owner.id).get()).get('creditBalance');
          return { key: productBillingKey(product, owner.kind, owner.id), ...owner, credits: typeof credits === 'number' ? credits : 0,
            planId: subscription?.planId ?? subscription?.plan ?? 'free', status: subscription?.status ?? 'free', currentEnd: subscription?.currentEnd ?? null };
        }));
        overview.push({ product, billingUrl: products[product] + '/app/account/billing', accounts });
      } catch { overview.push({ product, unavailable: true }); }
    }
    return overview;
  }
  async function billingContact(identity: AccountIdentity, changes?: Record<string, unknown>) {
    const ref = shared.collection('cogverseBillingCustomers').doc(identity.uid);
    if (changes) {
      const fields = ['name', 'email', 'address', 'country', 'taxId'];
      if (Object.keys(changes).some(key => !fields.includes(key)) || Object.values(changes).some(value => typeof value !== 'string' || value.length > 500)) fail('Invalid billing contact details.');
      if (changes.email && (String(changes.email).length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(changes.email)))) fail('Enter a valid billing email.');
      await shared.runTransaction(async tx => {
        await tx.get(ref);
        tx.set(ref, { uid: identity.uid, ...changes, updatedAt: Date.now() }, { merge: true });
        tx.create(shared.collection('cogverseAccountAudit').doc(), { uid: identity.uid, action: 'billing-contact.update', fields: Object.keys(changes), at: Date.now() });
      });
    }
    const data = (await ref.get()).data();
    return { name: data?.name ?? '', email: data?.email ?? identity.email ?? '', address: data?.address ?? '', country: data?.country ?? '', taxId: data?.taxId ?? '' };
  }
  return { profile, update, billing, billingContact };
}
