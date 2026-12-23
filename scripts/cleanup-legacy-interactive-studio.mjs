#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (!arg.startsWith('--')) continue;
  const [key, inline] = arg.slice(2).split('=', 2);
  if (inline !== undefined) args[key] = inline;
  else if (process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) args[key] = process.argv[++i];
  else args[key] = true;
}
const mode = args.execute ? 'execute' : 'dry-run';
const projectId = args.project;
const databaseId = args.database;
const bucketName = args.bucket;
const backupDir = args['backup-dir'] ? path.resolve(args['backup-dir']) : undefined;

if (!projectId || !databaseId || !bucketName) throw new Error('Pass explicit --project, --database and --bucket arguments.');
if (databaseId !== 'academy') throw new Error('This cleanup is limited to the Academy named database.');
if (projectId === 'vidinteract' || projectId !== process.env.COGVERSE_DEV_PROJECT_ID) {
  throw new Error('Target must exactly match COGVERSE_DEV_PROJECT_ID and cannot be vidinteract.');
}
if (mode === 'execute' && (!backupDir || !args.approved)) throw new Error('Execution requires --backup-dir and --approved after review.');
if (mode === 'execute' && args.approved !== 'yes') throw new Error('Use --approved=yes only after owner approval.');

const app = initializeApp({ credential: applicationDefault(), projectId }, `legacy-interactive-studio-cleanup-${process.pid}`);
const db = getFirestore(app, databaseId);
const storage = getStorage(app).bucket(bucketName);
const roots = new Map();
const affected = new Map();
const storageObjects = new Set();
const externalStorageRefs = [];
let logStream;
const log = entry => {
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  console.log(line);
  logStream?.write(`${line}\n`);
};

async function addCollection(name, accept = () => true) {
  const snapshot = await db.collection(name).get();
  for (const doc of snapshot.docs) {
    if (!accept(doc.data(), doc.id)) continue;
    roots.set(doc.ref.path, { ref: doc.ref, kind: name });
  }
  return snapshot.size;
}
async function countTree(ref, emit = false) {
  const snap = await ref.get();
  if (!snap.exists) return 0;
  if (emit) log({ event: 'recursive-delete-candidate', path: ref.path });
  let count = 1;
  for (const collection of await ref.listCollections()) {
    for (const doc of (await collection.get()).docs) count += await countTree(doc.ref, emit);
  }
  return count;
}

function legacyBlockRefs(page, docPath, container, key, capsuleState) {
  if (!page || !Array.isArray(page.blocks)) return [];
  const found = [];
  page.blocks.forEach((block, index) => {
    const libraryId = block?.fields?.libraryId;
    if (block?.kind !== 'interactive' || typeof libraryId !== 'string' || !libraryId) return;
    found.push({ docPath, container, key, capsuleState, blockIndex: index, blockId: block.id, libraryId });
  });
  return found;
}

const nodeSnapshot = await db.collectionGroup('nodes').get();
for (const doc of nodeSnapshot.docs) {
  if (!/^studioAuthors\/[^/]+\/courses\/[^/]+\/nodes\/[^/]+$/.test(doc.ref.path)) continue;
  const page = doc.data();
  if (page.kind !== 'page') continue;
  const refs = legacyBlockRefs(page, doc.ref.path, 'node-blocks');
  if (refs.length) affected.set(doc.ref.path, { ref: doc.ref, type: 'course-page', data: page, refs });
}

const capsuleSnapshot = await db.collection('academyCapsules').get();
for (const doc of capsuleSnapshot.docs) {
  const data = doc.data(), refs = [];
  for (const key of ['draft', 'published']) {
    if (typeof data[key] !== 'string') continue;
    try {
      const page = JSON.parse(data[key]);
      refs.push(...legacyBlockRefs(page, doc.ref.path, 'capsule-json', key));
    } catch { log({ event: 'unreadable-capsule-content', path: doc.ref.path, field: key }); }
  }
  if (refs.length) affected.set(doc.ref.path, { ref: doc.ref, type: 'capsule', data, refs });
}

const libraryCount = await addCollection('academyInteractiveLibrary', (_data, id) => {
  return true;
});
const templateCount = await addCollection('academyInteractiveTemplates');
const libraryAttemptCount = await addCollection('academyInteractiveLibraryAttempts');

function scanStorage(value, key = '', found = storageObjects, trackExternal = true) {
  if (typeof value === 'string') {
    let objectPath;
    if (/^gs:\/\//.test(value)) {
      const match = value.match(/^gs:\/\/([^/]+)\/(.+)$/);
      if (match) {
        if (!bucketName || match[1] !== bucketName) { if (trackExternal) { externalStorageRefs.push(value); log({ event: 'external-storage-reference', field: key, bucket: match[1], objectPath: decodeURIComponent(match[2]) }); } }
        else objectPath = decodeURIComponent(match[2]);
      }
    } else if (/storagePath|objectPath|assetPath|filePath/i.test(key) && value && !/^https?:\/\//i.test(value)) objectPath = value.replace(/^\//, '');
    else if (/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\//.test(value)) {
      const match = value.match(/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\/([^?]+)/);
      if (match) {
        if (!bucketName || match[1] !== bucketName) { if (trackExternal) { externalStorageRefs.push(value); log({ event: 'external-storage-reference', field: key, uri: value }); } }
        else objectPath = decodeURIComponent(match[2]);
      }
    }
    if (objectPath) found.add(objectPath);
    if (/^[\[{]/.test(value)) {
      try { scanStorage(JSON.parse(value), key, found, trackExternal); } catch { /* ordinary string field */ }
    }
    return;
  }
  if (Array.isArray(value)) return value.forEach(item => scanStorage(item, key, found, trackExternal));
  if (value && typeof value === 'object') for (const [childKey, child] of Object.entries(value)) scanStorage(child, childKey, found, trackExternal);
}

const sharedStorageObjects = new Set();
for (const doc of nodeSnapshot.docs) scanStorage(doc.data(), 'course-node', sharedStorageObjects, false);
for (const doc of capsuleSnapshot.docs) scanStorage(doc.data(), 'capsule', sharedStorageObjects, false);
let candidateDocumentCount = 0;
for (const root of roots.values()) candidateDocumentCount += await countTree(root.ref, true);
for (const [docPath, root] of roots) {
  const snap = await root.ref.get();
  scanStorage(snap.data());
}

const refDocs = [...affected.values()];
const totals = { libraryDocuments: libraryCount, governedTemplateDocuments: templateCount,
  libraryAttemptDocuments: libraryAttemptCount, affectedCourseOrCapsuleDocuments: refDocs.length,
  affectedBlocks: refDocs.reduce((sum, item) => sum + item.refs.length, 0),
  candidateDocumentsIncludingSubcollections: candidateDocumentCount, referencedStorageObjects: storageObjects.size,
  externalStorageReferences: externalStorageRefs.length };
log({ event: 'scope', mode, projectId, databaseId, bucket: bucketName ?? '(not selected)', backupDir: backupDir ?? '(execution only)', totals });
for (const root of roots.values()) log({ event: 'delete-candidate', path: root.ref.path, kind: root.kind });
for (const item of refDocs) for (const ref of item.refs) log({ event: 'block-reference', path: item.ref.path, state: ref.capsuleState ?? 'course-draft', blockId: ref.blockId, libraryId: ref.libraryId });
for (const objectPath of storageObjects) log({ event: 'storage-candidate', bucket: bucketName ?? '(bucket not selected)', objectPath });
if (!storage && storageObjects.size) throw new Error('Storage references exist; rerun with the explicit --bucket before approving cleanup.');
const sharedObjects = [...storageObjects].filter(objectPath => sharedStorageObjects.has(objectPath));
for (const objectPath of sharedObjects) log({ event: 'preserve-shared-storage-object', bucket: bucketName, objectPath });
if (sharedObjects.length) throw new Error('Some referenced Storage objects are also used by course or capsule records; remove them from this cleanup scope.');
if (mode === 'execute' && externalStorageRefs.length) throw new Error('External-bucket references need manual review before execution.');
if (mode === 'dry-run') process.exit(0);

async function exportTree(ref, outputRoot) {
  const snap = await ref.get();
  if (!snap.exists) return 0;
  const record = { path: ref.path, data: snap.data(), subcollections: [] };
  for (const collection of await ref.listCollections()) {
    const child = await collection.get();
    record.subcollections.push({ collection: collection.id, documents: child.docs.map(doc => doc.ref.path) });
    for (const doc of child.docs) await exportTree(doc.ref, outputRoot);
  }
  const target = path.join(outputRoot, `${ref.path.replaceAll('/', '__')}.json`);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(record, null, 2), { flag: 'wx' });
  return 1;
}

await mkdir(backupDir, { recursive: false });
logStream = createWriteStream(path.join(backupDir, 'cleanup-log.jsonl'), { flags: 'wx' });
let exported = 0;
for (const root of roots.values()) exported += await exportTree(root.ref, backupDir);
for (const item of refDocs) exported += await exportTree(item.ref, backupDir);
for (const objectPath of storageObjects) {
  const target = path.join(backupDir, 'storage', encodeURIComponent(objectPath));
  await mkdir(path.dirname(target), { recursive: true });
  const [exists] = await storage.file(objectPath).exists();
  if (!exists) { log({ event: 'storage-already-absent', bucket: bucketName, objectPath }); continue; }
  const [bytes] = await storage.file(objectPath).download();
  await writeFile(target, bytes, { flag: 'wx' });
}
await writeFile(path.join(backupDir, 'manifest.json'), JSON.stringify({ projectId, databaseId, bucket: bucketName ?? null, totals, exportedDocumentTrees: exported, storageObjects: [...storageObjects], roots: [...roots.keys()], references: refDocs.map(item => ({ path: item.ref.path, refs: item.refs })) }, null, 2), { flag: 'wx' });
log({ event: 'backup-complete', backupDir, exportedDocumentTrees: exported, storageObjects: storageObjects.size });

function retiredBlock(block) {
  const { libraryId, ...fields } = block.fields ?? {};
  return { ...block, kind: 'rich-text', fields: { title: fields.title || 'Interactive activity', body: 'This legacy shared activity was retired. Contact the course author for an alternative.' } };
}
for (const item of refDocs) {
  if (item.type === 'course-page') {
    const blocks = item.data.blocks.map(block => block?.fields?.libraryId ? retiredBlock(block) : block);
    await item.ref.update({ blocks, updatedAt: FieldValue.serverTimestamp() });
  } else {
    const next = { ...item.data };
    for (const key of ['draft', 'published']) {
      if (typeof next[key] !== 'string') continue;
      try {
        const page = JSON.parse(next[key]);
        page.blocks = page.blocks.map(block => block?.fields?.libraryId ? retiredBlock(block) : block);
        next[key] = JSON.stringify(page);
        if (key === 'published' && next.publishedMeta) next.publishedRevision = createHash('sha256').update(JSON.stringify([page, next.publishedMeta])).digest('hex');
      } catch { /* unreadable capsule JSON remains in backup and blocks deletion review */ }
    }
    next.updatedAt = Date.now();
    await item.ref.update(next);
  }
  log({ event: 'references-replaced', path: item.ref.path, blocks: item.refs.length });
}

for (const objectPath of storageObjects) {
  await storage.file(objectPath).delete({ ignoreNotFound: true });
  log({ event: 'deleted-storage-object', bucket: bucketName, objectPath });
}
const writer = db.bulkWriter();
writer.onWriteError(error => ({ retry: error.failedAttempts < 5 }));
for (const root of roots.values()) {
  const countBefore = await exportTreeCount(root.ref);
  await db.recursiveDelete(root.ref, writer);
  log({ event: 'deleted-tree', path: root.ref.path, documents: countBefore });
}
await writer.close();

async function exportTreeCount(ref) {
  const snap = await ref.get();
  if (!snap.exists) return 0;
  let count = 1;
  for (const collection of await ref.listCollections()) for (const doc of (await collection.get()).docs) count += await exportTreeCount(doc.ref);
  return count;
}

const remainingLibrary = await db.collection('academyInteractiveLibrary').get();
const remainingTemplates = await db.collection('academyInteractiveTemplates').get();
const remainingRefs = await db.collection('academyCapsules').get();
const remainingNodes = await db.collectionGroup('nodes').get();
const remainingAttempts = await db.collection('academyInteractiveLibraryAttempts').get();
const remaining = { remainingLibraryDocuments: remainingLibrary.size, remainingTemplateDocuments: remainingTemplates.size,
  remainingCapsuleDocumentsWithLegacyReferences: remainingRefs.docs.filter(doc => ['draft', 'published'].some(key => {
    try { return legacyBlockRefs(JSON.parse(doc.get(key)), doc.ref.path, 'capsule-json', key).length > 0; } catch { return false; }
  })).length, remainingCoursePageReferences: remainingNodes.docs.filter(doc => /^studioAuthors\/[^/]+\/courses\/[^/]+\/nodes\/[^/]+$/.test(doc.ref.path) && legacyBlockRefs(doc.data(), doc.ref.path, 'node-blocks').length).length,
  remainingLibraryAttemptDocuments: remainingAttempts.size,
  remainingStorageObjects: (await Promise.all([...storageObjects].map(async objectPath => (await storage.file(objectPath).exists())[0] ? 1 : 0))).reduce((a, b) => a + b, 0) };
log({ event: 'verification', ...remaining });
if (Object.values(remaining).some(value => value !== 0)) throw new Error('Post-deletion verification found remaining legacy records.');
await app.delete();
logStream.end();
