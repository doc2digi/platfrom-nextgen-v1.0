import { adminAuth, adminFirestore, getAuthRuntimeConfig } from '../packages/infrastructure/src/server/firebaseRuntime';

type ResetOptions = {
  execute: boolean;
  projectId?: string;
  confirmation?: string;
};

function readOption(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length).trim();
}

function parseOptions(): ResetOptions {
  return {
    execute: process.argv.includes('--execute'),
    projectId: readOption('project'),
    confirmation: readOption('confirm'),
  };
}

async function countAuthUsers(): Promise<number> {
  let total = 0;
  let pageToken: string | undefined;
  do {
    const page = await adminAuth.listUsers(1000, pageToken);
    total += page.users.length;
    pageToken = page.pageToken;
  } while (pageToken);
  return total;
}

async function countFirestoreDocuments(): Promise<Array<{ collection: string; documents: number }>> {
  const collections = await adminFirestore.listCollections();
  return Promise.all(collections.map(async (collection) => {
    const count = await collection.count().get();
    return { collection: collection.id, documents: count.data().count };
  }));
}

async function deleteFirestore(): Promise<Array<{ collection: string; deleted: number }>> {
  const collections = await adminFirestore.listCollections();
  const deleted: Array<{ collection: string; deleted: number }> = [];

  for (const collection of collections) {
    const count = await collection.count().get();
    await adminFirestore.recursiveDelete(collection);
    deleted.push({ collection: collection.id, deleted: count.data().count });
  }

  return deleted;
}

async function deleteAuthUsers(): Promise<number> {
  let deleted = 0;

  while (true) {
    // Always reload the first page after deletion. Continuing with a page token
    // from a mutated user list can skip accounts.
    const page = await adminAuth.listUsers(1000);
    const uids = page.users.map((user) => user.uid);
    if (uids.length === 0) break;

    const result = await adminAuth.deleteUsers(uids);
    if (result.failureCount > 0) {
      const failures = result.errors.map(({ index, error }) => ({
        uid: uids[index],
        code: error.code,
        message: error.message,
      }));
      throw new Error(`Unable to delete every Auth user: ${JSON.stringify(failures)}`);
    }
    deleted += result.successCount;
  }

  return deleted;
}

async function resetSystem() {
  const options = parseOptions();
  const configuredProjectId = getAuthRuntimeConfig().projectId;

  if (!configuredProjectId) {
    throw new Error('Firebase project ID is not configured.');
  }
  if (options.projectId !== configuredProjectId) {
    throw new Error(`Pass --project=${configuredProjectId} to acknowledge the configured Firebase project.`);
  }

  const [collections, authUsers] = await Promise.all([
    countFirestoreDocuments(),
    countAuthUsers(),
  ]);
  const firestoreDocuments = collections.reduce((sum, item) => sum + item.documents, 0);

  console.log(JSON.stringify({
    mode: options.execute ? 'execute' : 'preview',
    projectId: configuredProjectId,
    firestoreDatabase: adminFirestore.databaseId,
    firestoreDocuments,
    collections,
    authUsers,
  }, null, 2));

  if (!options.execute) {
    console.log(`Preview only. To permanently reset this project, rerun with --execute --confirm=DELETE-${configuredProjectId}`);
    return;
  }
  if (options.confirmation !== `DELETE-${configuredProjectId}`) {
    throw new Error(`Execution requires --confirm=DELETE-${configuredProjectId}.`);
  }

  const deletedCollections = await deleteFirestore();
  const deletedAuthUsers = await deleteAuthUsers();

  console.log(JSON.stringify({
    status: 'complete',
    projectId: configuredProjectId,
    deletedFirestoreCollections: deletedCollections,
    deletedAuthUsers,
    preserved: [
      'Firebase project configuration',
      'Authentication provider configuration',
      'Firestore rules and indexes',
      'service accounts and secrets',
    ],
  }, null, 2));
}

resetSystem().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
