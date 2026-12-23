import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

const address = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^127\.0\.0\.1:\d+$/.test(address))
  throw Error('Run with the local Firestore emulator.');
let environment, db;
before(async () => {
  const config = JSON.parse(
    await readFile('apps/academy/firebase.json', 'utf8'),
  );
  assert.equal(config.firestore.database, 'academy');
  environment = await initializeTestEnvironment({
    projectId: 'demo-academy-rules',
    firestore: {
      host: '127.0.0.1',
      port: Number(address.split(':')[1]),
      rules: await readFile('apps/academy/firestore.rules', 'utf8'),
    },
  });
  db = environment
    .authenticatedContext('student', {
      email_verified: true,
      role: 'platform_admin',
    })
    .firestore();
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'users/student'), { accountRole: 'individual_creator', accessStatus: 'active' });
  });
});
after(async () => {
  await environment?.cleanup();
});
test('Academy permits a direct read of the signed-in user profile only', async () => {
  const own = await assertSucceeds(getDoc(doc(db, 'users/student')));
  assert.equal(own.id, 'student');
  await assertFails(getDoc(doc(db, 'users/other')));
});
test('shared identity claims cannot write Academy roles or financial records', async () => {
  await assertFails(
    setDoc(doc(db, 'users/student'), { accountRole: 'platform_admin' }),
  );
  await assertFails(
    setDoc(doc(db, 'billingSubscriptions/student'), { active: true }),
  );
  await assertFails(getDoc(doc(db, 'billingOrders/other')));
});

test('VLearn claims, learner roles, and suspension cannot authorize Studio writes', async () => {
  const { createCourseRepository } = await import('../../packages/infrastructure/src/course/courseRepository.ts');
  const { newCourse } = await import('../../packages/domain/src/course/courseModel.ts');
  for (const [uid, profile] of [
    ['claim-only', null],
    ['learner-only', { accountRole: 'individual_learner', accessStatus: 'active' }],
    ['suspended-author', { accountRole: 'individual_creator', accessStatus: 'suspended' }],
    ['support-only', { accountRole: 'platform_support', accessStatus: 'active' }],
    ['missing-membership', { accountRole: 'organization_creator', accountScope: 'organization', orgId: 'school', accessStatus: 'active' }],
  ]) {
    if (profile) await environment.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), `users/${uid}`), profile);
    });
    const client = environment.authenticatedContext(uid, { email_verified: true, role: 'platform_admin' }).firestore();
    await assertFails(createCourseRepository(client).save(uid, newCourse({ title: 'Denied', board: '', grade: '', subject: '', language: 'English' }), null));
  }
});

test('organization authors require matching active Academy membership and an active tenant', async () => {
  const { createCourseRepository } = await import('../../packages/infrastructure/src/course/courseRepository.ts');
  const { newCourse } = await import('../../packages/domain/src/course/courseModel.ts');
  const uid = 'academy-org-creator';
  const client = environment.authenticatedContext(uid, { email_verified: true }).firestore();
  const repository = createCourseRepository(client);
  const course = () => newCourse({ title: 'Organization course', board: '', grade: '', subject: '', language: 'English' });
  const seed = async (path, data) => environment.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), path), data));
  await seed(`users/${uid}`, { accountRole: 'organization_creator', accountScope: 'organization', orgId: 'active-school', accessStatus: 'active' });
  await seed('organizations/active-school', { name: 'Academy school' });
  const membership = { uid, orgId: 'active-school', role: 'organization_creator', status: 'active' };
  await seed(`organizations/active-school/memberAccess/${uid}`, membership);
  await assertSucceeds(repository.save(uid, course(), null));
  await seed(`organizations/active-school/memberAccess/${uid}`, { ...membership, role: 'organization_learner' });
  await assertFails(repository.save(uid, course(), null));
  await seed(`organizations/active-school/memberAccess/${uid}`, { ...membership, status: 'suspended' });
  await assertFails(repository.save(uid, course(), null));
  await seed(`organizations/active-school/memberAccess/${uid}`, membership);
  await seed('platformTenantControls/active-school', { status: 'suspended' });
  await assertFails(repository.save(uid, course(), null));
});

test('Studio persists scoped drafts, ignores retired courses and rejects stale saves', async () => {
  const { createCourseRepository, StudioConflict } = await import('../../packages/infrastructure/src/course/courseRepository.ts');
  const { newCourse, newNode } = await import('../../packages/domain/src/course/courseModel.ts');
  const own = createCourseRepository(db);
  const anonymous = createCourseRepository(environment.unauthenticatedContext().firestore());
  const other = createCourseRepository(environment.authenticatedContext('other', { email_verified: true }).firestore());
  const unverified = createCourseRepository(environment.authenticatedContext('student', { email_verified: false }).firestore());
  const fresh = newCourse({ title: 'Physics', board: 'CBSE', grade: 'VI', subject: 'Science', language: 'English' });
  const saved = await assertSucceeds(own.save('student', fresh, null));
  await assertFails(anonymous.load('student', fresh.id));
  await assertFails(other.load('student', fresh.id));
  await assertFails(unverified.load('student', fresh.id));
  await assertFails(other.save('student', { ...saved, title: 'Unauthorized edit' }, saved));
  const module = newNode('module', saved.id, 0);
  const topic = newNode('topic', module.id, 0);
  const section = newNode('section', topic.id, 0);
  const page = newNode('page', section.id, 0);
  const second = newNode('page', section.id, 1);
  const row = { id: 'row', parentId: page.id, kind: 'layout-row', fields: { height: '150' },
    objectiveIds: [], createdAt: 1, updatedAt: 1, schemaVersion: 2 };
  const cell = { ...row, id: 'cell', parentId: row.id, kind: 'layout-cell', fields: { width: '50' } };
  const text = { ...row, id: 'text', parentId: cell.id, kind: 'rich-text', fields: { body: 'Nested content' } };
  page.blocks = [row, cell, text];
  page.icon = 'book';
  page.cover = 'coast';
  page.learningObjectives = ['Explain friction'];
  const destination = newNode('section', topic.id, 1);
  const nested = await assertSucceeds(own.save('student', { ...saved, nodes: [module, topic, section, page, second, destination] }, saved));
  const reloaded = await assertSucceeds(own.load('student', fresh.id));
  assert.deepEqual(reloaded.nodes.map(node => node.id).sort(), nested.nodes.map(node => node.id).sort());
  assert.deepEqual(reloaded.nodes.find(node => node.id === page.id).blocks, page.blocks);
  assert.equal(reloaded.nodes.find(node => node.id === page.id).cover, 'coast');
  assert.deepEqual(reloaded.nodes.find(node => node.id === page.id).learningObjectives, ['Explain friction']);
  await assertFails(own.save('student', { ...reloaded, nodes: reloaded.nodes.map(node =>
    node.id === page.id ? { ...node, learningObjectives: ['x'.repeat(301)] } : node) }, reloaded));
  await assert.rejects(own.save('student', { ...reloaded, nodes: reloaded.nodes.map(node =>
    node.id === page.id ? { ...node, blocks: [row, text] } : node) }, reloaded), /its parent is missing/);
  await assert.rejects(own.save('student', { ...saved, title: 'Stale' }, saved), StudioConflict);
  const moved = await assertSucceeds(own.save('student', { ...reloaded, nodes: reloaded.nodes.map(node =>
    node.id === second.id ? { ...node, parentId: destination.id, position: 0 } : node) }, reloaded));
  assert.equal((await own.load('student', fresh.id)).nodes.find(node => node.id === second.id).parentId, destination.id);
  await assertSucceeds(own.save('student', { ...moved, nodes: moved.nodes.filter(node => node.id !== page.id) }, moved));
  assert.equal((await own.load('student', fresh.id)).nodes.length, 5);

  const outlineDraft = newCourse({ title: 'Six modules', board: 'CBSE', grade: 'VI', subject: 'Science', language: 'English' });
  const initialOutline = await assertSucceeds(own.save('student', outlineDraft, null));
  const outlineNodes = Array.from({ length: 6 }, (_, index) => {
    const module = newNode('module', outlineDraft.id, index);
    const topic = newNode('topic', module.id, 0);
    const section = newNode('section', topic.id, 0);
    return [module, topic, section, newNode('page', section.id, 0), newNode('page', section.id, 1)];
  }).flat();
  await assertSucceeds(own.save('student', { ...initialOutline, nodes: outlineNodes }, initialOutline));
  const reloadedOutline = await assertSucceeds(own.load('student', outlineDraft.id));
  assert.equal(reloadedOutline.nodes.filter(node => node.kind === 'module').length, 6);
  assert.equal(reloadedOutline.nodes.filter(node => node.kind === 'page').length, 12);

  const legacy = 'studioAuthors/student/courses/legacy';
  const { Timestamp } = await import('firebase/firestore');
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    const time = Timestamp.now();
    await setDoc(doc(admin, legacy), { title: 'Existing course', module: 'Module', topic: 'Topic', section: 'Section',
      status: 'draft', version: 1, ownerUid: 'student', updatedAt: time, createdAt: time });
    await setDoc(doc(admin, legacy, 'pages', 'existing-page'), { title: 'Existing page', position: 0, blocks: [], ownerUid: 'student', updatedAt: time });
  });
  assert.equal(await own.load('student', 'legacy'), null);
  assert.equal((await own.list('student')).some(item => item.id === 'legacy'), false);
});

test('Studio rules reject malformed drafts, orphan nodes and publishing through the client', async () => {
  const { serverTimestamp, writeBatch } = await import('firebase/firestore');
  const reference = doc(db, 'studioAuthors/student/courses/guarded');
  const metadata = { title: 'Guarded', description: '', board: '', subject: '', grade: '', language: '',
    objectives: [], archived: false, status: 'draft', version: 1, revision: 1, schemaVersion: 2, ownerUid: 'student',
    createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  await assertFails(setDoc(reference, { ...metadata, objectives: 'invalid' }));
  await assertFails(setDoc(reference, { ...metadata, status: 'published' }));
  await assertSucceeds(setDoc(reference, metadata));
  const batch = writeBatch(db);
  batch.update(reference, { revision: 2, updatedAt: serverTimestamp() });
  batch.set(doc(reference, 'nodes', 'orphan'), { id: 'orphan', ownerUid: 'student', parentId: 'missing', kind: 'page',
    title: 'Orphan', description: '', position: 0, objectiveIds: [], blocks: [], createdAt: 1, updatedAt: 1, schemaVersion: 2 });
  await assertFails(batch.commit());
});
