import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = process.argv[2];
const approvedDevProjectId = process.env.COGVERSE_DEV_PROJECT_ID;
if (!projectId || !approvedDevProjectId || projectId !== approvedDevProjectId || projectId === 'vidinteract') {
  throw new Error('Pass the exact COGVERSE_DEV_PROJECT_ID as the only argument. Production project ids are not accepted.');
}

initializeApp({ projectId });
const db = getFirestore();
const candidates = new Set();
const retainUntilPythonMigration = new Set();
const addSnapshot = snapshot => snapshot.docs.forEach(doc => candidates.add(doc.ref.path));
const containsMathInteraction = value => {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(containsMathInteraction);
  return value.type === 'math-workspace' || Object.values(value).some(containsMathInteraction);
};

for (const collectionName of [
  'mathLabGroups', 'mathLabAssignments', 'mathLabSubmissions',
  'mathLabAssignmentWorks', 'mathLabJoinCodes', 'learningContentControl',
  'learningContentCatalogs', 'computerLabWorks', 'computerLabLibrary',
  'computerLabBackups',
]) {
  const snapshot = await db.collection(collectionName).get();
  addSnapshot(snapshot);
  if (collectionName === 'mathLabSubmissions') {
    for (const doc of snapshot.docs) addSnapshot(await doc.ref.collection('attempts').get());
  }
  if (collectionName === 'learningContentCatalogs') {
    for (const doc of snapshot.docs) addSnapshot(await doc.ref.collection('records').get());
  }
}

for (const collectionName of ['projects', 'publishedVideoDeployments', 'publishedVideoInteractionEvents']) {
  const snapshot = await db.collection(collectionName).get();
  for (const doc of snapshot.docs) if (containsMathInteraction(doc.data())) candidates.add(doc.ref.path);
}

for (const collectionName of ['computerLabGroups', 'computerLabAssignments', 'computerLabSubmissions', 'computerLabJoinCodes', 'codingProblems']) {
  const snapshot = await db.collection(collectionName).get();
  snapshot.docs.forEach(doc => retainUntilPythonMigration.add(doc.ref.path));
}

console.log(JSON.stringify({
  projectId,
  mode: 'read-only dry run; this script has no delete or Storage write operation',
  firestoreDocumentPathsToReview: [...candidates].sort(),
  pythonCodeLabSharedDocumentsRetained: [...retainUntilPythonMigration].sort(),
  storage: { queried: false, knownRetirementPrefixes: [], note: 'No Math Lab or Computer Lab cloud Storage namespace was found in source; user uploads are local notebook files.' },
}, null, 2));
