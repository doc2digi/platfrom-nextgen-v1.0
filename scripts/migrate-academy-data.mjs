import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { DocumentReference, getFirestore } from 'firebase-admin/firestore';

// These roots contain learning records. Product roles, profiles, subscriptions,
// payment credentials and billing ledgers stay under the owning product.
const learningCollections = [
  'pythonLabProfiles',
  'pythonLabPublications',
  'pythonLabDrafts',
  'computerLabLibrary',
  'computerLabBackups',
  'computerLabWorks',
  'computerLabGroups',
  'computerLabJoinCodes',
  'computerLabAssignments',
  'computerLabSubmissions',
  'codingProblems',
];

const nestedCollections = new Map([
  ['pythonLabProfiles', 'attempts'],
  ['computerLabSubmissions', 'versions'],
  ['computerLabGroups', 'codingPractice'],
]);

function checkReferences(value) {
  if (value instanceof DocumentReference)
    throw Error('Review cross-database document references before copying.');
  if (Array.isArray(value)) value.forEach(checkReferences);
  else if (value && Object.getPrototypeOf(value) === Object.prototype)
    Object.values(value).forEach(checkReferences);
}

export async function migrateLearningData(source, destination, apply = false) {
  const summary = { missing: 0, identical: 0, conflicts: 0, copied: 0 };
  async function compare(target, data) {
    checkReferences(data);
    const existing = await target.get();
    if (existing.exists) {
      if (isDeepStrictEqual(existing.data(), data)) summary.identical++;
      else summary.conflicts++;
    } else {
      summary.missing++;
      if (apply) {
        await target.create(data);
        summary.copied++;
      }
    }
  }
  async function visit(collection) {
    // listDocuments includes missing parent documents with surviving subcollections.
    for (const ref of await collection.listDocuments()) {
      const snapshot = await ref.get();
      if (snapshot.exists)
        await compare(destination.doc(ref.path), snapshot.data());
      for (const subcollection of await ref.listCollections()) {
        if (nestedCollections.get(collection.id) !== subcollection.id) {
          throw Error(
            'Unrecognized nested learning collection. Review its ownership before copying.',
          );
        }
        await visit(subcollection);
      }
    }
  }
  for (const name of learningCollections) await visit(source.collection(name));
  // Only learning preferences may seed a new Academy profile. Never project
  // roles, org membership, balances, subscription state or personal contacts.
  const preferences = source
    .collection('users')
    .select(
      'learnerClassLevel',
      ...['version', 'audience', 'level', 'language', 'mode'].map(
        (field) => 'codingPreferences.' + field,
      ),
    );
  for await (const record of preferences.stream()) {
    const fields = record.data();
    if (Object.keys(fields).length)
      await compare(
        destination.collection('academyLearningPreferences').doc(record.id),
        fields,
      );
  }
  return summary;
}

async function main() {
  const [projectId, option, ...extra] = process.argv.slice(2);
  if (
    !projectId ||
    projectId.startsWith('-') ||
    (option && option !== '--apply') ||
    extra.length
  ) {
    throw Error(
      'Usage: node scripts/migrate-academy-data.mjs PROJECT_ID [--apply]',
    );
  }
  const app = initializeApp({ projectId, credential: applicationDefault() });
  try {
    const source = getFirestore(app),
      target = getFirestore(app, 'academy');
    const preview = await migrateLearningData(source, target);
    console.log('Preflight', preview);
    if (preview.conflicts)
      throw Error(
        'Existing Academy records differ. Reconcile them before applying.',
      );
    if (option === '--apply') {
      const result = await migrateLearningData(source, target, true);
      console.log('Copy', result);
      const verify = await migrateLearningData(source, target);
      console.log('Verification', verify);
      if (verify.conflicts || verify.missing)
        throw Error('Source and destination need reconciliation.');
    }
  } finally {
    await deleteApp(app);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
