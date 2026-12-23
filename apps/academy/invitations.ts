import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Express, Response } from 'express';
import { adminFirestore as db } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from '../../packages/infrastructure/src/server/rbacMiddleware';
import { sendEmail } from '../../packages/infrastructure/src/server/emailTemplates';
import { validateOrganization } from './src/organizationDetails';

const lifetime = 7 * 24 * 60 * 60 * 1000;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const memberId = (email: string) => digest(email);
const tokenMatches = (token: string, hash: string) => /^[a-f0-9]{64}$/.test(hash) && timingSafeEqual(Buffer.from(digest(token), 'hex'), Buffer.from(hash, 'hex'));

export function newAdminInvitation(orgId: string, email: string, invitedBy: string) {
  const token = randomBytes(32).toString('base64url');
  const ref = db.collection('academyOrganizationInvitations').doc();
  return { ref, token, data: { orgId, email: email.toLowerCase(), invitedBy, role: 'organization_admin', status: 'pending',
    tokenHash: digest(token), expiresAt: Date.now() + lifetime, createdAt: Date.now(), deliveryStatus: 'pending', lastSentAt: Date.now() } };
}

export async function deliverAdminInvitation(invitation: ReturnType<typeof newAdminInvitation>, organization: { name: string; adminName: string }) {
  try {
  const origin = new URL(process.env.ACADEMY_APP_ORIGIN || (process.env.NODE_ENV === 'production' ? 'https://academy.cogverseai.com' : 'http://localhost:5174'));
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) throw new Error('Invalid Academy application origin.');
  const url = `${origin.origin}/auth/invitation#invite=${invitation.ref.id}.${invitation.token}`;
  const text = `Hello ${organization.adminName},\n\nYou are invited to join ${organization.name} as an Organization Admin on CogverseAI Academy.\n\nSign in with ${invitation.data.email}, then accept your invitation:\n${url}\n\nThis invitation expires in 7 days. If you were not expecting it, you can ignore this email.\n\nCogverseAI Academy`;
    await sendEmail({ to: invitation.data.email, subject: `Join ${organization.name} as an Academy organization admin`, text,
      idempotencyKey: `academy-org-invite-${invitation.ref.id}-${invitation.data.tokenHash.slice(0, 16)}`,
      html: `<html><body style="margin:0;padding:32px 16px;background:#f3f6f4;font-family:Arial,sans-serif;color:#18352e"><div style="max-width:600px;margin:auto;background:#fff;border-radius:16px;overflow:hidden"><div style="padding:24px;background:#031e2b;color:#fff;font-weight:bold">CogverseAI Academy</div><div style="padding:28px"><h1 style="font-size:26px">Your organization is ready.</h1><p>Hello ${escape(organization.adminName)},</p><p>You are invited to join <strong>${escape(organization.name)}</strong> as an <strong>Organization Admin</strong>.</p><p>Sign in with <strong>${escape(invitation.data.email)}</strong>, then accept your invitation to manage your organization on Academy.</p><p style="margin:28px 0"><a href="${escape(url)}" style="background:#194f3d;color:#fff;padding:14px 20px;border-radius:8px;text-decoration:none">Join organization</a></p><p>This invitation expires in 7 days. If you were not expecting it, you can ignore this email.</p><p style="font-size:12px;color:#607164">Sent by CogverseAI Academy using our current VLearn email address.</p></div></div></body></html>` });
    await invitation.ref.update({ deliveryStatus: 'sent' });
    await db.doc(`organizations/${invitation.data.orgId}`).update({ adminInvitationStatus: 'sent' });
    return 'sent' as const;
  } catch {
    await invitation.ref.update({ deliveryStatus: 'failed' });
    await db.doc(`organizations/${invitation.data.orgId}`).update({ adminInvitationStatus: 'failed' });
    return 'failed' as const;
  }
}

export function registerAcademyInvitations(app: Express) {
  const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    try { return await fn(req, res); }
    catch (error) { return res.status((error as { status?: number }).status || 503).json({ message: (error as { status?: number }).status ? (error as Error).message : 'Unable to complete this organization request. Please retry.' }); }
  };
  app.post('/api/academy-organizations', authenticateServerUser, handle(async (req, res) => {
    const actor = req.user!;
    if (!['individual_creator', 'individual_learner'].includes(actor.role)) fail(403, 'Only an individual Academy account can create its own organization.');
    const result = validateOrganization({ ...req.body, adminEmail: actor.email });
    if (!result.details) fail(400, result.error!);
    const details = result.details!;
    const ref = db.collection('organizations').doc();
    await db.runTransaction(async tx => {
      const profileRef = db.collection('users').doc(actor.uid);
      const profile = await tx.get(profileRef);
      const memberships = await tx.get(db.collectionGroup('memberAccess').where('uid', '==', actor.uid));
      if (!profile.exists || profile.get('accessStatus') === 'suspended' || !['individual_creator', 'individual_learner'].includes(profile.get('accountRole')) || memberships.docs.some(doc => doc.get('status') === 'active'))
        fail(409, 'This account already belongs to an organization or cannot create one.');
      tx.create(ref, { ...details, status: 'active', adminInvitationStatus: 'accepted', createdAt: Date.now(), createdBy: actor.uid, ownerUid: actor.uid });
      tx.set(ref.collection('members').doc(memberId(details.adminEmail)), { uid: actor.uid, email: details.adminEmail, name: details.adminName, role: 'organization_admin', status: 'active', joinedAt: Date.now() });
      tx.set(ref.collection('memberAccess').doc(actor.uid), { uid: actor.uid, orgId: ref.id, role: 'organization_admin', status: 'active' });
      tx.update(profileRef, { accountScope: 'organization', accountRole: 'organization_admin', orgId: ref.id, persona: 'educator', onboardingCompleted: true });
      tx.create(db.collection('academyAccessAudit').doc(), { action: 'organization.self-create', actorUid: actor.uid, targetId: ref.id, at: Date.now() });
    });
    return res.status(201).json({ id: ref.id, role: 'organization_admin' });
  }));
  const invitation = async (req: AuthenticatedRequest, accept: boolean) => {
    const [id, token, extra] = String(req.body?.invitation || '').split('.');
    if (extra || !/^[a-zA-Z0-9_-]{1,128}$/.test(id || '') || !/^[a-zA-Z0-9_-]{43}$/.test(token || '')) fail(400, 'This invitation link is invalid.');
    const actor = req.user!;
    return db.runTransaction(async tx => {
      const ref = db.collection('academyOrganizationInvitations').doc(id);
      const snapshot = await tx.get(ref);
      const data = snapshot.data();
      if (!data || !tokenMatches(token, data.tokenHash || data.acceptedTokenHash || '')) fail(404, 'This invitation is unavailable.');
      if (String(actor.email).toLowerCase() !== data.email) fail(403, 'Sign in with the email address that received this invitation.');
      const organizationRef = db.collection('organizations').doc(data.orgId);
      const profileRef = db.collection('users').doc(actor.uid);
      const [organization, control, profile, access] = await Promise.all([tx.get(organizationRef), tx.get(db.doc(`platformTenantControls/${data.orgId}`)), tx.get(profileRef), tx.get(organizationRef.collection('memberAccess').doc(actor.uid))]);
      if (!organization.exists || organization.get('archivedAt') || control.get('status') === 'suspended') fail(403, 'This organization is unavailable.');
      if (profile.get('accessStatus') === 'suspended') fail(403, 'This Academy account is suspended.');
      if (data.status === 'accepted') {
        if (data.acceptedByUid !== actor.uid || profile.get('orgId') !== data.orgId || profile.get('accountRole') !== 'organization_admin' || access.get('status') !== 'active' || access.get('role') !== 'organization_admin') fail(409, 'This invitation has already been used.');
        return { orgId: data.orgId, organizationName: organization.get('name'), accepted: true };
      }
      if (data.status !== 'pending') fail(410, 'This invitation is no longer active. Request a new invitation.');
      if (data.expiresAt <= Date.now()) fail(410, 'This invitation has expired. Request a new invitation.');
      if (actor.role.startsWith('platform_') || (profile.get('orgId') && profile.get('orgId') !== data.orgId)) fail(409, 'This account already has access in another scope. Use the invited individual account.');
      if (accept) {
        tx.set(profileRef, { uid: actor.uid, email: data.email, displayName: profile.get('displayName') || actor.displayName || data.email, accountScope: 'organization', accountRole: 'organization_admin', orgId: data.orgId, persona: 'educator', onboardingCompleted: true }, { merge: true });
        tx.set(organizationRef.collection('members').doc(memberId(data.email)), { uid: actor.uid, email: data.email, name: profile.get('displayName') || actor.displayName || '', role: 'organization_admin', status: 'active', acceptedByUid: actor.uid, joinedAt: Date.now() });
        tx.set(organizationRef.collection('memberAccess').doc(actor.uid), { uid: actor.uid, orgId: data.orgId, role: 'organization_admin', status: 'active' });
        tx.update(ref, { status: 'accepted', tokenHash: '', acceptedTokenHash: data.tokenHash, acceptedByUid: actor.uid, acceptedAt: Date.now() });
        tx.update(organizationRef, { adminInvitationStatus: 'accepted' });
        tx.create(db.collection('academyAccessAudit').doc(), { action: 'invitation.accept', actorUid: actor.uid, targetId: data.orgId, at: Date.now() });
      }
      return { orgId: data.orgId, organizationName: organization.get('name'), accepted: accept };
    });
  };
  app.post('/api/academy-invitations/inspect', authenticateServerUser, handle(async (req, res) => res.json(await invitation(req, false))));
  app.post('/api/academy-invitations/accept', authenticateServerUser, handle(async (req, res) => res.json(await invitation(req, true))));
  app.post('/api/academy-access/organizations/:orgId/admin-invitation', authenticateServerUser, handle(async (req, res) => {
    if (req.user!.role !== 'platform_admin') fail(403, 'Platform administrator access is required.');
    const orgId = String(req.params.orgId);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orgId)) fail(400, 'Invalid organization.');
    const organization = await db.collection('organizations').doc(orgId).get();
    if (!organization.exists || organization.get('archivedAt') || !organization.get('adminEmail')) fail(404, 'Organization contact details are unavailable.');
    if (organization.get('adminInvitationStatus') === 'accepted') fail(409, 'The organization administrator has already joined.');
    const next = newAdminInvitation(orgId, organization.get('adminEmail'), req.user!.uid);
    await db.runTransaction(async tx => {
      const currentOrganization = await tx.get(organization.ref);
      const old = await tx.get(db.collection('academyOrganizationInvitations').where('orgId', '==', orgId));
      if (!currentOrganization.exists || currentOrganization.get('archivedAt') || currentOrganization.get('adminEmail') !== organization.get('adminEmail')) fail(409, 'Organization details changed. Refresh and try again.');
      if (old.docs.some(doc => doc.get('status') === 'accepted')) fail(409, 'The organization administrator has already joined.');
      if (old.docs.some(doc => Date.now() - Number(doc.get('lastSentAt') || doc.get('createdAt') || 0) < 60000)) fail(429, 'Please wait a minute before sending another invitation.');
      for (const doc of old.docs) if (doc.get('status') === 'pending') tx.update(doc.ref, { status: 'revoked', tokenHash: '' });
      tx.create(next.ref, next.data);
    });
    const delivery = await deliverAdminInvitation(next, { name: organization.get('name'), adminName: organization.get('adminName') });
    return res.json({ delivery });
  }));
}
