import { FieldValue } from 'firebase-admin/firestore';
import { adminFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';

const DEPLOYMENTS = 'publishedVideoDeployments';
const DEMOS = 'platformDemoLessons';

function slugify(value: unknown) {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
}

async function migrate() {
  const [deploymentSnapshot, demoSnapshot] = await Promise.all([
    adminFirestore.collection(DEPLOYMENTS).get(),
    adminFirestore.collection(DEMOS).get(),
  ]);
  const existingByDeployment = new Map(demoSnapshot.docs.map((doc) => [String(doc.data().deploymentId || ''), doc]));
  const usedSlugs = new Set(demoSnapshot.docs.map((doc) => String(doc.data().slug || '')).filter(Boolean));
  let migrated = 0;
  let cleaned = 0;
  let skipped = 0;

  for (const deploymentDoc of deploymentSnapshot.docs) {
    const deployment = deploymentDoc.data() as Record<string, any>;
    const legacy = deployment.demo as Record<string, any> | undefined;
    if (!legacy) continue;
    const existing = existingByDeployment.get(deploymentDoc.id);
    const batch = adminFirestore.batch();

    if (legacy.enabled && !existing && deployment.status === 'published') {
      const owner = await adminFirestore.collection('users').doc(String(deployment.ownerUid || '')).get();
      const isPlatformOwned = owner.data()?.accountScope === 'platform' || owner.data()?.accountRole === 'platform_admin';
      if (!isPlatformOwned) {
        skipped += 1;
        continue;
      }
      const title = String(legacy.title || deployment.manifest?.project?.title || 'Demo lesson').trim().slice(0, 160);
      const baseSlug = slugify(legacy.slug || title) || `demo-${deploymentDoc.id.slice(0, 24).toLowerCase()}`;
      let slug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(slug)) slug = `${baseSlug.slice(0, 94)}-${suffix++}`;
      usedSlugs.add(slug);
      const now = Date.now();
      const demoRef = adminFirestore.collection(DEMOS).doc(`migrated_${deploymentDoc.id}`);
      batch.create(demoRef, {
        id: demoRef.id,
        deploymentId: deploymentDoc.id,
        status: 'published',
        title,
        slug,
        description: String(legacy.description || '').slice(0, 500),
        category: String(legacy.category || 'Education').slice(0, 80),
        useCase: String(legacy.useCase || 'Interactive instruction').slice(0, 100),
        audience: String(legacy.audience || '').slice(0, 120),
        durationLabel: String(legacy.durationLabel || '').slice(0, 40),
        thumbnailUrl: String(legacy.thumbnailUrl || '').slice(0, 500),
        seoTitle: String(legacy.seoTitle || '').slice(0, 160),
        seoDescription: String(legacy.seoDescription || '').slice(0, 320),
        featured: Boolean(legacy.featured),
        landingOrder: Math.max(0, Math.min(9999, Number(legacy.landingOrder) || 999)),
        createdAt: Number(deployment.publishedAt || deployment.createdAt || now),
        updatedAt: now,
        publishedAt: Number(deployment.publishedAt || now),
        migratedFromLegacyDemo: true,
      });
      migrated += 1;
    }

    batch.update(deploymentDoc.ref, { demo: FieldValue.delete() });
    await batch.commit();
    cleaned += 1;
  }

  console.log(JSON.stringify({ migrated, cleaned, skipped, existing: demoSnapshot.size }));
}

migrate().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
