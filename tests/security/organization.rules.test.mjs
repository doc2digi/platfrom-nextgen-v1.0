import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const address = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(address)) throw new Error('Run through test:rules against the local demo emulator only.');
const [host, port] = address.split(':');
let environment;
const claims = email => ({ email, email_verified: true, firebase: { sign_in_provider: 'custom' }, role: 'organization_admin' });
const db = (uid, email = `${uid}@example.com`) => environment.authenticatedContext(uid, claims(email)).firestore();
const seed = records => environment.withSecurityRulesDisabled(async context => {
  await Promise.all(Object.entries(records).map(([path, data]) => setDoc(doc(context.firestore(), path), data)));
});

before(async () => {
  environment = await initializeTestEnvironment({ projectId: 'demo-vlearn-rules', firestore: { host, port: Number(port), rules: await readFile('firestore.rules', 'utf8') } });
});
beforeEach(async () => {
  await environment.clearFirestore();
  await seed({
    'organizations/org': { adminEmail: 'nominated@example.com', name: 'Workspace' },
    'users/nominated': { accountRole: 'organization_admin', accountScope: 'organization', orgId: 'org' },
    'organizations/org/members/nominated': { email: 'nominated@example.com', role: 'organization_admin', status: 'invited' },
    'organizations/org/members/other': { email: 'other@example.com', role: 'organization_creator', status: 'active' },
  });
});
after(async () => { await environment?.cleanup(); });

test('VLearn lesson creation uses persisted roles, and organization templates are server-only', async () => {
  const roles = ['individual_creator', 'organization_creator', 'organization_admin', 'platform_admin',
    'organization_learner', 'organization_support', 'platform_support', 'individual_learner'];
  await seed(Object.fromEntries(roles.flatMap(role => {
    const organization = role.startsWith('organization_');
    return [[`users/${role}`, { accountRole: role, accountScope: organization ? 'organization' : 'individual', ...(organization && { orgId: 'org' }) }],
      ...(organization ? [[`organizations/org/memberAccess/${role}`, { orgId: 'org', status: 'active', role }]] : [])];
  })));
  await seed({
    'projectTemplates/platform': { templateMeta: { visibility: 'platform' } },
    'projectTemplates/private': { templateMeta: { visibility: 'organization', orgId: 'other' } },
    'lessonTemplateSubmissions/pending': { visibility: 'platform' },
  });
  for (const [index, role] of roles.entries()) {
    const client = db(role);
    const lesson = { id: role, creatorId: role, title: 'Lesson', description: '', videoUrl: '', videoType: 'direct',
      duration: 0, interactions: [], bookmarks: [], createdTimestamp: 1, updatedTimestamp: 1 };
    await (index < 4 ? assertSucceeds : assertFails)(setDoc(doc(client, `projects/${role}`), lesson));
    await assertSucceeds(getDoc(doc(client, 'projectTemplates/platform')));
    await assertFails(getDoc(doc(client, 'projectTemplates/private')));
    await assertFails(getDoc(doc(client, 'lessonTemplateSubmissions/pending')));
  }
});

test('an existing authenticated session loses database access when account or tenant is suspended', async () => {
  await seed({
    'organizations/org/memberAccess/nominated': { uid: 'nominated', orgId: 'org', status: 'active' },
    'organizations/org/members/nominated': { email: 'nominated@example.com', role: 'organization_admin', status: 'active' },
  });
  const session = db('nominated');
  await assertSucceeds(getDoc(doc(session, 'organizations/org')));
  await seed({ 'users/nominated': { accountScope: 'organization', orgId: 'org', accountRole: 'organization_admin', accessStatus: 'suspended' } });
  await assertFails(getDoc(doc(session, 'organizations/org')));
  await assertFails(getDoc(doc(session, 'users/nominated')));
  await seed({
    'users/nominated': { accountScope: 'organization', orgId: 'org', accountRole: 'organization_admin', accessStatus: 'active' },
    'platformTenantControls/org': { status: 'suspended' },
  });
  await assertFails(getDoc(doc(session, 'organizations/org')));
  await assertFails(getDoc(doc(session, 'users/nominated')));
  await seed({ 'platformTenantControls/org': { status: 'active' } });
  await assertSucceeds(getDoc(doc(session, 'organizations/org')));
});

test('nominated admin cannot read tenant or roster before accepting', async () => {
  const pending = db('nominated');
  await assertFails(getDoc(doc(pending, 'organizations/org')));
  await assertFails(getDoc(doc(pending, 'organizations/org/members/other')));
  await assertFails(getDoc(doc(pending, 'organizations/org/members/nominated')));
});

test('nominated admin cannot self-activate membership or create/rewrite a tenant', async () => {
  const pending = db('nominated');
  await assertFails(updateDoc(doc(pending, 'organizations/org/members/nominated'), { status: 'active' }));
  await assertFails(setDoc(doc(pending, 'organizations/org/memberAccess/nominated'), { uid: 'nominated', orgId: 'org', status: 'active' }));
  await assertFails(updateDoc(doc(pending, 'organizations/org'), { adminEmail: 'nominated@example.com', name: 'Changed' }));
  await assertFails(setDoc(doc(pending, 'organizations/new'), { adminEmail: 'nominated@example.com' }));
});

test('server-accepted administrator can read tenant and roster, but provisioning remains server-owned', async () => {
  await seed({
    'organizations/org/memberAccess/nominated': { uid: 'nominated', orgId: 'org', status: 'active' },
    'organizations/org/members/nominated': { email: 'nominated@example.com', role: 'organization_admin', status: 'active' },
  });
  const accepted = db('nominated');
  await assertSucceeds(getDoc(doc(accepted, 'organizations/org')));
  await assertSucceeds(getDoc(doc(accepted, 'organizations/org/members/other')));
  await assertFails(updateDoc(doc(accepted, 'organizations/org/members/other'), { role: 'organization_admin' }));
  await assertFails(updateDoc(doc(accepted, 'organizations/org'), { adminEmail: 'other@example.com' }));
});

test('active creator with stale admin claims cannot read another member or alter profile authority', async () => {
  await seed({
    'users/other': { accountRole: 'organization_creator', accountScope: 'organization', orgId: 'org' },
    'organizations/org/memberAccess/other': { uid: 'other', orgId: 'org', status: 'active' },
  });
  const creator = db('other');
  await assertSucceeds(getDoc(doc(creator, 'organizations/org')));
  await assertSucceeds(getDoc(doc(creator, 'organizations/org/members/other')));
  await assertFails(getDoc(doc(creator, 'organizations/org/members/nominated')));
  await assertFails(updateDoc(doc(creator, 'users/other'), { accountRole: 'organization_admin' }));
});

test('inactive, mismatched, or archived organization access is denied', async () => {
  const pending = db('nominated');
  await seed({ 'organizations/org/memberAccess/nominated': { uid: 'nominated', orgId: 'org', status: 'suspended' } });
  await assertFails(getDoc(doc(pending, 'organizations/org')));
  await seed({ 'organizations/org/memberAccess/nominated': { uid: 'nominated', orgId: 'other', status: 'active' } });
  await assertFails(getDoc(doc(pending, 'organizations/org')));
  await seed({
    'organizations/org/memberAccess/nominated': { uid: 'nominated', orgId: 'org', status: 'active' },
    'organizations/org': { adminEmail: 'nominated@example.com', archivedAt: Date.now() },
  });
  await assertFails(getDoc(doc(pending, 'organizations/org')));
});

test('knowledge chunks, caches, ontology and blueprints remain server-only even for organization admins', async () => {
 const root='contentStudioLibraries/org_test/curricula/curriculum';
 const paths=[root,`${root}/references/source/chunks/chunk`,`${root}/contextPacks/pack`,`${root}/unitBlueprints/blueprint`];
 await seed(Object.fromEntries(paths.map(path=>[path,{text:'Private curriculum knowledge',approved:true}])));
 for(const path of paths){await assertFails(getDoc(doc(db('nominated'),path)));await assertFails(setDoc(doc(db('nominated'),path),{approved:true}));}
});

test('library knowledge stores, sources, chunks and saved contexts remain server-only',async()=>{
 const root='contentStudioLibraries/org_test/knowledgeStores/store';
 const paths=['studioIngestionJobs/job','contentStudioLibraries/org_test/curriculumSources/config',root,`${root}/references/source/chapters/chapter`,`${root}/references/source`,`${root}/references/source/chunks/chunk`,`${root}/contexts/focus`,`${root}/contextPacks/pack`];
 await seed(Object.fromEntries(paths.map(path=>[path,{title:'Private knowledge',approved:true}])));
 for(const path of paths){await assertFails(getDoc(doc(db('nominated'),path)));await assertFails(setDoc(doc(db('nominated'),path),{approved:true}));}
});

test('global curriculum settings cannot be read or changed through client Firestore access',async()=>{
 const path='platformConfiguration/curriculumCatalog';await seed({[path]:{revision:1,catalog:{boards:['Private board']}}});
 for(const uid of ['nominated','creator','learner']){await assertFails(getDoc(doc(db(uid),path)));await assertFails(setDoc(doc(db(uid),path),{revision:2}));}
});
