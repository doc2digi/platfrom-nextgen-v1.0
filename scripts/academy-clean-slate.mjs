#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

// Read-only unless --execute is supplied. Keep the target database explicit.
const args = new Map(process.argv.slice(2).map((value, index, all) => {
  if (!value.startsWith('--')) return null;
  const split = value.indexOf('=');
  return split < 0 ? [value.slice(2), all[index + 1]?.startsWith('--') ? 'true' : all[index + 1] ?? 'true'] : [value.slice(2, split), value.slice(split + 1)];
}).filter(Boolean));
const value = key => args.get(key) ?? process.env[`ACADEMY_CLEAN_SLATE_${key.toUpperCase().replaceAll('-', '_')}`];
const projectId = value('project');
const databaseId = value('database');
const bucketName = value('bucket');
const execute = value('execute') === 'true';
const backupDir = value('backup-dir');
if (!projectId || !databaseId || !bucketName || (execute && !backupDir)) {
  console.error('Usage: node scripts/academy-clean-slate.mjs --project=PROJECT --database=academy --bucket=BUCKET [--backup-dir=ABSOLUTE_PATH --execute]');
  process.exit(2);
}
if (databaseId !== 'academy') throw new Error(`Refusing database ${databaseId}; expected named Academy database "academy".`);
if (execute && (!path.isAbsolute(backupDir) || backupDir.startsWith('\\\\'))) throw new Error('Execution requires a local absolute backup directory.');

const app = getApps().find(item => item.name === 'academy-clean-slate') ?? initializeApp({ projectId, storageBucket: bucketName }, 'academy-clean-slate');
if (app.options.projectId !== projectId) throw new Error(`Initialized project ${app.options.projectId} does not match ${projectId}.`);
const db = getFirestore(app, databaseId);
const bucket = getStorage(app).bucket(bucketName);
const collectionNames = ['academyLearningPaths', 'academyAssessmentAttempts', 'academyInteractiveAttempts', 'pythonLabDrafts', 'pythonLabPublications', 'pythonLabProfiles', 'computerLabGroups', 'computerLabAssignments', 'computerLabSubmissions', 'computerLabJoinCodes'];
const candidates = new Map();
const storageRefs = new Map();
const serialize = v => {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(serialize);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, serialize(x)]));
  return v;
};
async function collect(ref, target = true) {
  const snap = await ref.get();
  if (!snap.exists) return;
  if (target) candidates.set(ref.path, { ref, data: snap.data() });
  const data = snap.data();
  if (data) {
    const scan = (v, key = '') => {
      if (typeof v === 'string') {
        const decoded = v.match(/https?:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?]+)/i)?.[1];
        const gs = v.match(/^gs:\/\/[^/]+\/(.+)$/)?.[1];
        const object = decoded ? decodeURIComponent(decoded) : gs;
        if (object && /storage|asset|image|video|audio|file|url/i.test(key)) storageRefs.set(object, (storageRefs.get(object) ?? 0) + 1);
      } else if (Array.isArray(v)) v.forEach(item => scan(item, key));
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, item]) => scan(item, k));
    };
    scan(data);
  }
  for (const child of await ref.listCollections()) for (const doc of (await child.get()).docs) await collect(doc.ref, target);
}
const authors = await db.collection('studioAuthors').get();
for (const author of authors.docs) for (const course of (await author.ref.collection('courses').get()).docs) await collect(course.ref);
for (const capsule of (await db.collection('academyCapsules').get()).docs) await collect(capsule.ref);
for (const name of collectionNames) for (const doc of (await db.collection(name).get()).docs) await collect(doc.ref);

// Check other top-level documents for references to candidate IDs or asset paths.
const ids = new Set([...candidates.keys()].map(key => key.split('/').at(-1)));
const references = [];
const walkOther = async ref => {
  if (candidates.has(ref.path)) return;
  const snap = await ref.get();
  if (!snap.exists) return;
  const text = JSON.stringify(serialize(snap.data()));
  const matchedIds = [...ids].filter(id => id && text.includes(id));
  const matchedObjects = [...storageRefs.keys()].filter(object => text.includes(object));
  if (matchedIds.length || matchedObjects.length) references.push({ path: ref.path, ids: matchedIds, storage: matchedObjects });
  for (const child of await ref.listCollections()) for (const doc of (await child.get()).docs) await walkOther(doc.ref);
};
for (const collection of await db.listCollections()) {
  if (['studioAuthors', 'academyCapsules', ...collectionNames].includes(collection.id)) continue;
  for (const doc of (await collection.get()).docs) await walkOther(doc.ref);
}
const report = { projectId, databaseId, bucket: bucketName, dryRun: !execute, candidates: [...candidates.keys()].sort(), candidateCount: candidates.size, storageObjects: [...storageRefs.entries()].map(([object, references]) => ({ object, references })).sort((a, b) => a.object.localeCompare(b.object)), references, referenceCount: references.length };
console.log(JSON.stringify(report, null, 2));
if (!execute) process.exit(0);
if (references.length) throw new Error('External references remain. Resolve the inventory and rerun before deletion.');
const backupRoot = path.resolve(backupDir);
await fs.mkdir(backupRoot, { recursive: true });
const stamp = new Date().toISOString().replaceAll(':', '-');
const exportDir = path.join(backupRoot, `academy-clean-slate-${projectId}-${stamp}`);
await fs.mkdir(exportDir, { recursive: false });
await fs.writeFile(path.join(exportDir, 'firestore.json'), JSON.stringify([...candidates.entries()].map(([docPath, item]) => ({ path: docPath, data: serialize(item.data) })), null, 2), { flag: 'wx' });
const objectsDir = path.join(exportDir, 'storage');
await fs.mkdir(objectsDir);
for (const object of storageRefs.keys()) {
  const safeName = Buffer.from(object).toString('base64url');
  await bucket.file(object).download({ destination: path.join(objectsDir, safeName) });
  await fs.appendFile(path.join(objectsDir, 'manifest.jsonl'), JSON.stringify({ object, file: safeName }) + '\n');
}
await fs.writeFile(path.join(exportDir, 'inventory.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
const logPath = path.join(exportDir, 'deletion.log');
for (const { ref } of [...candidates.values()]) {
  try { await db.recursiveDelete(ref); await fs.appendFile(logPath, `deleted ${ref.path}\n`); }
  catch (error) { await fs.appendFile(logPath, `retryable error ${ref.path}: ${String(error)}\n`); throw error; }
}
for (const object of storageRefs.keys()) { await bucket.file(object).delete({ ignoreNotFound: true }); await fs.appendFile(logPath, `deleted gs://${bucketName}/${object}\n`); }
const remaining = [];
for (const name of collectionNames) if (!(await db.collection(name).limit(1).get()).empty) remaining.push(name);
if (remaining.length) throw new Error(`Post-deletion verification found records in: ${remaining.join(', ')}`);
console.log(JSON.stringify({ backup: exportDir, deletedDocuments: candidates.size, deletedStorageObjects: storageRefs.size, verifiedEmpty: true }, null, 2));
