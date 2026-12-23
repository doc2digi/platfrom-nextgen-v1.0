import { config } from 'dotenv';
config({ path: ['.env.local', '.env'], quiet: true });
const { adminAuth } = await import('../packages/infrastructure/src/server/firebaseRuntime');
const { sharedAccounts } = await import('../packages/infrastructure/src/server/sharedAccount');
const { getApps } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const firebaseConfig = (await import('../firebase-applet-config.json', { with: { type: 'json' } })).default as Record<string, any>;
const apply = process.argv.includes('--apply');
const preferred = process.argv.find(value => value.startsWith('--prefer='))?.split('=')[1] || 'identity';
if (!['identity', 'vlearn', 'academy'].includes(preferred)) throw new Error('Use --prefer=identity, --prefer=vlearn or --prefer=academy.');
const app = getApps()[0];
const vlearn = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');
const academy = getFirestore(app, 'academy');
const common = getFirestore(app);
let cursor: string | undefined;
const totals = { inspected: 0, eligible: 0, existing: 0, conflictingNames: 0, created: 0 };
do {
  const page = await adminAuth.listUsers(100, cursor);
  for (const identity of page.users) {
    totals.inspected++;
    if (!identity.emailVerified || identity.disabled) continue;
    const [first, second, existing] = await Promise.all([vlearn.collection('users').doc(identity.uid).get(), academy.collection('users').doc(identity.uid).get(), common.collection('cogverseAccounts').doc(identity.uid).get()]);
    if (!first.exists && !second.exists) continue;
    totals.eligible++;
    if (existing.exists) { totals.existing++; continue; }
    if (first.get('displayName') && second.get('displayName') && first.get('displayName') !== second.get('displayName')) totals.conflictingNames++;
    if (apply) {
      const source = preferred === 'vlearn' ? first.data() || second.data() : preferred === 'academy' ? second.data() || first.data() : undefined;
      await sharedAccounts().profile({ uid: identity.uid, email: identity.email, name: identity.displayName, picture: identity.photoURL }, source || {});
      totals.created++;
    }
  }
  cursor = page.pageToken;
} while (cursor);
console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', preferred, ...totals }));
// Existing shared records, product roles, organizations, subscriptions and balances
// are never overwritten by this migration. No product profile is created here.
