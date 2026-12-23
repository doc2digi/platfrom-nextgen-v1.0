import express from 'express';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
const mail = vi.hoisted(() => ({ send: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../packages/infrastructure/src/server/emailTemplates', () => ({ sendEmail: mail.send }));

vi.mock('../../packages/infrastructure/src/server/firebaseRuntime', async () => {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) return { adminFirestore: {} };
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  return { adminFirestore: getFirestore(initializeApp({ projectId: 'demo-academy-access-api' }, 'academy-rbac-integration')) };
});
vi.mock('../../packages/infrastructure/src/server/rbacMiddleware', () => ({ authenticateServerUser: (req: any, _res: any, next: () => void) => {
  const role = req.headers['test-role'] || 'platform_admin';
  req.user = { uid: req.headers['test-uid'] || (role.startsWith('organization_') ? 'org-actor' : 'admin'), email: req.headers['test-email'] || 'admin@example.com', role, orgId: role.startsWith('organization_') ? 'school-a' : undefined };
  req.accountResolution = req.user;
  next();
} }));
import { adminFirestore as db } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { registerAcademyAccess, syncAcademyBootstrap } from './access';
import { registerAcademyInvitations } from './invitations';

describe.skipIf(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ''))('Academy access API with real Firestore transactions', () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    const app = express(); app.use(express.json()); registerAcademyAccess(app); registerAcademyInvitations(app);
    await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  }, 30000);
  beforeEach(async () => {
    for (const collection of ['users', 'organizations', 'platformTenantControls', 'academyAccessAudit', 'academyOrganizationInvitations']) await db.recursiveDelete(db.collection(collection));
    mail.send.mockReset().mockResolvedValue(undefined);
    vi.stubEnv('ACADEMY_APP_ORIGIN', 'http://localhost:5174');
    await db.doc('users/member').set({ email: 'member@example.com', displayName: 'Member', accountRole: 'individual_learner', accountScope: 'individual' });
    await db.doc('users/foreign').set({ email: 'foreign@example.com', accountRole: 'organization_learner', accountScope: 'organization', orgId: 'school-b' });
    await db.doc('organizations/school-a').set({ name: 'School A' });
    await db.doc('organizations/school-b').set({ name: 'School B' });
    vi.stubEnv('ACADEMY_PLATFORM_ADMIN_EMAILS', '');
  }, 30000);
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.terminate();
  });
  const change = (uid: string, body: object, role = 'platform_admin') => fetch(`${base}/api/academy-access/users/${uid}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'test-role': role }, body: JSON.stringify(body),
  });
  test('assigns an organization role atomically and revokes its old membership on removal', async () => {
    const assigned = await change('member', { role: 'organization_creator', orgId: 'school-a', status: 'active' });
    expect(assigned.status, await assigned.text()).toBe(200);
    expect((await db.doc('users/member').get()).data()).toMatchObject({ accountRole: 'organization_creator', orgId: 'school-a' });
    expect((await db.doc('organizations/school-a/memberAccess/member').get()).data()).toMatchObject({ role: 'organization_creator', status: 'active' });
    const removed = await change('member', { role: 'individual_learner', status: 'active' });
    expect(removed.status, await removed.text()).toBe(200);
    expect((await db.doc('users/member').get()).data()).toMatchObject({ accountRole: 'individual_learner', orgId: null });
    expect((await db.doc('organizations/school-a/memberAccess/member').get()).get('status')).toBe('revoked');
    expect((await db.collection('organizations/school-a/members').get()).docs.every(doc => doc.get('status') === 'revoked')).toBe(true);
    expect((await db.collection('academyAccessAudit').get()).size).toBe(2);
  });
  test('organization administrators cannot change foreign members or create platform administrators', async () => {
    expect((await change('foreign', { role: 'organization_creator', orgId: 'school-a', status: 'active' }, 'organization_admin')).status).toBe(403);
    await db.doc('users/member').update({ accountRole: 'organization_learner', accountScope: 'organization', orgId: 'school-a' });
    expect((await change('member', { role: 'platform_admin', status: 'active' }, 'organization_admin')).status).toBe(403);
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('organization_learner');
    expect((await db.collection('academyAccessAudit').get()).empty).toBe(true);
  });
  test('rejects inactive tenants and invalid role requests without partial writes', async () => {
    await db.doc('platformTenantControls/school-a').set({ status: 'suspended' });
    expect((await change('member', { role: 'organization_creator', orgId: 'school-a', status: 'active' })).status).toBe(400);
    expect((await change('member', { role: 'Teacher', status: 'active' })).status).toBe(400);
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('individual_learner');
    expect((await db.collection('academyAccessAudit').get()).empty).toBe(true);
  });
  test('organization support sees only its own directory and cannot mutate roles', async () => {
    await db.doc('users/member').update({ accountRole: 'organization_learner', orgId: 'school-a' });
    // Directory scope is resolved by middleware, never a query parameter.
    const response = await fetch(`${base}/api/academy-access?orgId=school-b`, { headers: { 'test-role': 'organization_support' } });
    const result = await response.json();
    expect(result.users.map((user: { uid: string }) => user.uid)).toEqual(['member']);
    expect(result.canManage).toBe(false);
    expect((await change('member', { role: 'organization_admin', orgId: 'school-a', status: 'active' }, 'organization_support')).status).toBe(403);
  });
  test('bootstrap grants are persisted and audited without touching shared Firebase claims', async () => {
    vi.stubEnv('ACADEMY_PLATFORM_ADMIN_EMAILS', 'member@example.com');
    const profile = await syncAcademyBootstrap({ user: { uid: 'member', email: 'member@example.com', role: 'platform_admin' },
      accountProfile: { accountRole: 'individual_learner' } } as any);
    expect(profile).toMatchObject({ accountRole: 'platform_admin', accountScope: 'platform', orgId: null });
    expect((await db.collection('academyAccessAudit').get()).docs[0].get('action')).toBe('access.bootstrap');
    expect((await change('member', { role: 'individual_learner', status: 'active' })).status).toBe(403);
  });
  test('organization creation validates and stores contact and location details with its audit event', async () => {
    const details = { name: 'Academy School', type: 'School', adminName: 'School Admin', adminEmail: 'ADMIN@SCHOOL.COM', phoneNumber: '+91 1234567890', website: 'https://school.example', city: 'Kolkata', country: 'India' };
    const post = (body: object) => fetch(`${base}/api/academy-access/organizations`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect((await post({ name: 'Incomplete' })).status).toBe(400);
    const response = await post({ ...details, status: 'suspended', createdBy: 'browser' });
    expect(response.status).toBe(201);
    const { id } = await response.json();
    expect((await db.doc(`organizations/${id}`).get()).data()).toMatchObject({ ...details, adminEmail: 'admin@school.com', status: 'active', createdBy: 'admin' });
    expect((await db.collection('academyAccessAudit').get()).docs[0].get('targetId')).toBe(id);
  });
  const orgDetails = { name: 'Invited School', type: 'School', adminName: 'Member', adminEmail: 'member@example.com', country: 'India' };
  const post = (path: string, body: object, role = 'platform_admin', email = 'admin@example.com', uid = 'admin') => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'test-role': role, 'test-email': email, 'test-uid': uid }, body: JSON.stringify(body),
  });
  const invite = async () => {
    const response = await post('/api/academy-access/organizations', orgDetails);
    expect(response.status).toBe(201);
    const result = await response.json();
    const message = mail.send.mock.calls.at(-1)![0];
    const token = message.text.match(/#invite=([A-Za-z0-9_.-]+)/)[1];
    return { ...result, token, message };
  };
  const accept = (invitation: string, email = 'member@example.com', uid = 'member') => post('/api/academy-invitations/accept', { invitation }, 'individual_learner', email, uid);
  test('an Academy invitation grants admin access only after the invited email signs in and accepts', async () => {
    const created = await invite();
    expect(created.invitationDelivery).toBe('sent');
    expect(created.message.to).toBe('member@example.com');
    expect(created.message.subject).toContain('Academy');
    expect(created.message.text).toContain('http://localhost:5174/auth/invitation#invite=');
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('individual_learner');
    expect((await accept(created.token, 'wrong@example.com')).status).toBe(403);
    expect((await accept(created.token.slice(0, -1) + (created.token.endsWith('A') ? 'B' : 'A'))).status).toBe(404);
    expect((await accept(created.token)).status).toBe(200);
    expect((await db.doc('users/member').get()).data()).toMatchObject({ accountRole: 'organization_admin', orgId: created.id });
    expect((await db.doc(`organizations/${created.id}/memberAccess/member`).get()).data()).toMatchObject({ role: 'organization_admin', status: 'active' });
    expect((await accept(created.token)).status).toBe(200);
    await db.doc('users/member').update({ accountRole: 'individual_learner', orgId: null });
    expect((await accept(created.token)).status).toBe(409);
  });
  test('expired invitations cannot grant access; resending rotates and revokes the old link', async () => {
    const created = await invite();
    const [id] = created.token.split('.');
    const record = db.doc(`academyOrganizationInvitations/${id}`);
    expect(JSON.stringify((await record.get()).data())).not.toContain(created.token.split('.')[1]);
    await record.update({ expiresAt: Date.now() - 1 });
    expect((await accept(created.token)).status).toBe(410);
    expect((await post(`/api/academy-access/organizations/${created.id}/admin-invitation`, {})).status).toBe(429);
    await record.update({ lastSentAt: Date.now() - 61000 });
    expect((await post(`/api/academy-access/organizations/${created.id}/admin-invitation`, {})).status).toBe(200);
    const latest = mail.send.mock.calls.at(-1)![0].text.match(/#invite=([A-Za-z0-9_.-]+)/)[1];
    expect(latest).not.toBe(created.token);
    expect((await accept(created.token)).status).toBe(404);
    expect((await accept(latest)).status).toBe(200);
  });
  test('email failures preserve the organization and expose a failed delivery status', async () => {
    mail.send.mockRejectedValue(new Error('RESEND_NOT_CONFIGURED'));
    const response = await post('/api/academy-access/organizations', orgDetails);
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result.invitationDelivery).toBe('failed');
    expect((await db.doc(`organizations/${result.id}`).get()).get('adminInvitationStatus')).toBe('failed');
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('individual_learner');
  });
  test('individuals create their own organization and atomically become its administrator', async () => {
    const create = () => post('/api/academy-organizations', { ...orgDetails, adminEmail: 'attacker@example.com' }, 'individual_learner', 'member@example.com', 'member');
    const results = await Promise.all([create(), create()]);
    expect(results.map(response => response.status).sort()).toEqual([201, 409]);
    const response = results.find(response => response.status === 201)!;
    const { id } = await response.json();
    expect((await db.doc(`organizations/${id}`).get()).get('adminEmail')).toBe('member@example.com');
    expect((await db.doc('users/member').get()).data()).toMatchObject({ accountRole: 'organization_admin', orgId: id });
    expect((await db.doc(`organizations/${id}/memberAccess/member`).get()).get('status')).toBe('active');
    expect(mail.send).not.toHaveBeenCalled();
    expect((await post(`/api/academy-access/organizations/${id}/admin-invitation`, {})).status).toBe(409);
    expect((await post('/api/academy-organizations', orgDetails, 'organization_admin')).status).toBe(403);
  });
  test('only platform administrators can view and update organization details', async () => {
    const created = await invite();
    const endpoint = `/api/academy-access/organizations/${created.id}`;
    for (const role of ['organization_admin', 'platform_support', 'individual_creator', 'individual_learner']) {
      expect((await fetch(base + endpoint, { headers: { 'test-role': role } })).status).toBe(403);
      expect((await post(endpoint + '/update', orgDetails, role)).status).toBe(403);
      expect((await post(endpoint + '/delete', { confirmName: orgDetails.name }, role)).status).toBe(403);
    }
    const result = await (await fetch(base + endpoint)).json();
    expect(result.details).toMatchObject(orgDetails);
    expect(result).not.toHaveProperty('tokenHash');
    expect((await post(endpoint + '/update', { ...orgDetails, name: 'Updated School', city: 'Kolkata', ownerUid: 'attacker', createdAt: 0 })).status).toBe(200);
    const updated = await db.doc(`organizations/${created.id}`).get();
    expect(updated.get('name')).toBe('Updated School');
    expect(updated.get('city')).toBe('Kolkata');
    expect(updated.get('createdAt')).not.toBe(0);
    expect(updated.get('ownerUid')).not.toBe('attacker');
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('individual_learner');
  });
  test('changing a pending contact email revokes the original invitation without granting a role', async () => {
    const created = await invite();
    const result = await post(`/api/academy-access/organizations/${created.id}/update`, { ...orgDetails, adminEmail: 'new@example.com' });
    expect(result.status).toBe(200);
    expect((await accept(created.token)).status).toBe(404);
    expect((await db.doc(`organizations/${created.id}`).get()).get('adminInvitationStatus')).toBe('not_sent');
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect((await db.doc('users/member').get()).get('accountRole')).toBe('individual_learner');
  });
  test('deletion requires the name, blocks tenant access, invalidates invites and preserves audited records', async () => {
    const created = await invite();
    const endpoint = `/api/academy-access/organizations/${created.id}`;
    expect((await post(endpoint + '/delete', { confirmName: 'Wrong school' })).status).toBe(400);
    expect((await db.doc(`organizations/${created.id}`).get()).get('archivedAt')).toBeUndefined();
    expect((await post(endpoint + '/delete', { confirmName: orgDetails.name })).status).toBe(200);
    expect((await db.doc(`organizations/${created.id}`).get()).data()).toMatchObject({ name: orgDetails.name, status: 'deleted' });
    expect((await db.doc(`platformTenantControls/${created.id}`).get()).get('status')).toBe('suspended');
    expect((await accept(created.token)).status).toBe(404);
    expect((await post(endpoint + '/admin-invitation', {})).status).toBe(404);
    expect((await post(endpoint + '/update', orgDetails)).status).toBe(404);
    expect((await fetch(base + endpoint)).status).toBe(404);
    const directory = await (await fetch(base + '/api/academy-access')).json();
    expect(directory.organizations.some((org: { id: string }) => org.id === created.id)).toBe(false);
    expect((await db.collection('academyAccessAudit').where('action', '==', 'organization.delete').get()).size).toBe(1);
    expect((await post(endpoint + '/delete', { confirmName: orgDetails.name })).status).toBe(200);
    expect((await db.collection('academyAccessAudit').where('action', '==', 'organization.delete').get()).size).toBe(1);
  });
});
