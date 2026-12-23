import type { Express, NextFunction, Response } from 'express';
import { createHash } from 'node:crypto';
import { adminFirestore as db } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from '../../packages/infrastructure/src/server/rbacMiddleware';
import { type AccountAccess, type AccountRole } from '../../packages/domain/src/auth/accountAccess';
import { ACCOUNT_ROLES, academyAccess, canAssignAcademyRole } from './accessPolicy';
import { FieldPath } from 'firebase-admin/firestore';
import { emptyOrganization, validateOrganization } from './src/organizationDetails';
import { newAdminInvitation, deliverAdminInvitation } from './invitations';

type Permission = keyof AccountAccess['permissions'];
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const failure = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const principal = (req: AuthenticatedRequest) => req.accountResolution ?? req.user!;
const access = (req: AuthenticatedRequest) => academyAccess(principal(req).role, principal(req).orgId);
export function requireAcademyPermission(permission: Permission) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ message: 'Sign in to Academy.' });
    if (!access(req)?.permissions[permission]) return res.status(403).json({ message: 'Your Academy role does not allow this action.' });
    next();
  };
}

// The published players share endpoints with the authoring tools. Only their
// specific POST actions use learner permissions.
export function registerAcademyStudioAccess(app: Express) {
  app.use('/api/studio', authenticateServerUser, (req: AuthenticatedRequest, res, next) => {
    const action = req.body?.action;
    const publishedPlayer = req.method === 'POST' && (
      (req.path === '/capsules' && (action === 'view' || action === 'complete'))
    );
    const viewing = publishedPlayer || req.path === '/assessment' ||
      (req.path === '/page-share' && req.method === 'GET' && req.query.view === '1');
    const permission: Permission = viewing ? 'canUseLearnerMode' : req.path === '/page-share' ? 'canInviteLearners' :
      req.path === '/course-management' ? 'canDeleteLessons' : 'canEditLessons';
    return requireAcademyPermission(permission)(req, res, next);
  });
}

export async function syncAcademyBootstrap(req: AuthenticatedRequest) {
  if (req.user?.role !== 'platform_admin' || !req.accountProfile || req.accountProfile.accountRole === 'platform_admin') return req.accountProfile;
  const allowed = String(process.env.ACADEMY_PLATFORM_ADMIN_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(String(req.user.email).toLowerCase())) return req.accountProfile;
  const ref = db.collection('users').doc(req.user.uid);
  const profile = await db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const old = snapshot.data();
    if (!old || old.accountRole === 'platform_admin') return old ?? null;
    const roster = old.orgId ? await tx.get(db.collection('organizations').doc(old.orgId).collection('members').where('email', '==', String(old.email).toLowerCase())) : null;
    for (const member of roster?.docs ?? []) tx.update(member.ref, { status: 'revoked' });
    if (old.orgId) tx.set(db.collection('organizations').doc(old.orgId).collection('memberAccess').doc(req.user!.uid), { uid: req.user!.uid, orgId: old.orgId, status: 'revoked' }, { merge: true });
    const next = { accountRole: 'platform_admin', accountScope: 'platform', orgId: null, onboardingCompleted: true };
    tx.update(ref, next);
    tx.create(db.collection('academyAccessAudit').doc(), { actorUid: req.user!.uid, targetUid: req.user!.uid, action: 'access.bootstrap', at: Date.now() });
    return { ...old, ...next };
  });
  return profile;
}

export function registerAcademyAccess(app: Express) {
  app.get('/api/org/active', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    res.set('Cache-Control', 'private, no-store');
    const orgId = principal(req).orgId;
    if (!orgId || !access(req)) return res.json({ organization: null });
    try {
      const organization = await db.collection('organizations').doc(orgId).get();
      return res.json({ organization: organization.exists ? { id: organization.id, name: organization.get('name') ?? 'Organization' } : null });
    } catch { return res.status(503).json({ message: 'Unable to load your Academy organization.' }); }
  });
  app.use('/api/academy-access', authenticateServerUser);
  const handle = (fn: (req: AuthenticatedRequest, res: Response) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    try { return await fn(req, res); }
    catch (error) { return res.status((error as { status?: number }).status ?? 503).json({ message: (error as { status?: number }).status ? (error as Error).message : 'Academy access management is temporarily unavailable.' }); }
  };
  const directory = (req: AuthenticatedRequest) => {
    const actor = principal(req);
    if (!['platform_admin', 'platform_support', 'organization_admin', 'organization_support'].includes(actor.role) || !access(req))
      failure(403, 'Your role cannot view this directory.');
    return actor;
  };
  app.get('/api/academy-access', handle(async (req, res) => {
    const actor = directory(req);
    const users = db.collection('users');
    const cursor = req.query.cursor;
    if (cursor !== undefined && !validId(cursor)) failure(400, 'Invalid directory cursor.');
    let query = (actor.role.startsWith('organization_') ? users.where('orgId', '==', actor.orgId!) : users).orderBy(FieldPath.documentId());
    if (cursor) query = query.startAfter(cursor);
    const snapshots = await query.limit(201).get();
    const page = snapshots.docs.slice(0, 200);
    const organizations = actor.role.startsWith('organization_') ? [await db.collection('organizations').doc(actor.orgId!).get()] :
      (await db.collection('organizations').limit(200).get()).docs;
    return res.json({ roles: ACCOUNT_ROLES, users: page.map(doc => {
      const data = doc.data();
      return { uid: doc.id, email: data.email ?? '', displayName: data.displayName ?? '',
        role: data.accountRole ?? 'individual_learner', orgId: data.orgId ?? '', status: data.accessStatus ?? 'active' };
    }), organizations: organizations.filter(doc => doc.exists && !doc.get('archivedAt')).map(doc => ({ id: doc.id, name: doc.get('name') ?? doc.id, type: doc.get('type') ?? '', adminName: doc.get('adminName') ?? '', adminEmail: doc.get('adminEmail') ?? '', city: doc.get('city') ?? '', country: doc.get('country') ?? '', invitationStatus: doc.get('adminInvitationStatus') ?? '' })),
    canManage: actor.role === 'platform_admin' || actor.role === 'organization_admin', truncated: snapshots.size > 200, nextCursor: snapshots.size > 200 ? page.at(-1)!.id : null });
  }));
  app.post('/api/academy-access/organizations', requireAcademyPermission('canManagePlatform'), handle(async (req, res) => {
    const result = validateOrganization(req.body);
    if (!result.details) failure(400, result.error!);
    const details = result.details!;
    const ref = db.collection('organizations').doc();
    const audit = db.collection('academyAccessAudit').doc();
    const invitation = newAdminInvitation(ref.id, details.adminEmail, req.user!.uid);
    const batch = db.batch();
    batch.create(ref, { ...details, status: 'active', adminInvitationStatus: 'pending', createdAt: Date.now(), createdBy: req.user!.uid });
    batch.create(invitation.ref, invitation.data);
    batch.create(audit, { actorUid: req.user!.uid, action: 'organization.create', targetId: ref.id, at: Date.now() });
    await batch.commit();
    const delivery = await deliverAdminInvitation(invitation, details);
    return res.status(201).json({ id: ref.id, name: details.name, invitationDelivery: delivery });
  }));
  const organizationRef = (id: unknown) => {
    if (!validId(id)) failure(400, 'Invalid organization.');
    return db.collection('organizations').doc(id as string);
  };
  app.get('/api/academy-access/organizations/:orgId', requireAcademyPermission('canManagePlatform'), handle(async (req, res) => {
    const ref = organizationRef(req.params.orgId);
    const organization = await ref.get();
    if (!organization.exists || organization.get('archivedAt')) failure(404, 'Organization not found.');
    const details = Object.fromEntries(Object.keys(emptyOrganization).map(key => [key, organization.get(key) ?? emptyOrganization[key as keyof typeof emptyOrganization]]));
    return res.json({ id: ref.id, details, invitationStatus: organization.get('adminInvitationStatus') ?? '', createdAt: organization.get('createdAt') ?? null });
  }));
  app.post('/api/academy-access/organizations/:orgId/update', requireAcademyPermission('canManagePlatform'), handle(async (req, res) => {
    const ref = organizationRef(req.params.orgId);
    const result = validateOrganization(req.body);
    if (!result.details) failure(400, result.error!);
    await db.runTransaction(async tx => {
      const organization = await tx.get(ref);
      if (!organization.exists || organization.get('archivedAt')) failure(404, 'Organization not found.');
      const emailChanged = organization.get('adminEmail') !== result.details!.adminEmail;
      const pending = emailChanged ? await tx.get(db.collection('academyOrganizationInvitations').where('orgId', '==', ref.id)) : null;
      for (const invitation of pending?.docs ?? []) if (invitation.get('status') === 'pending') tx.update(invitation.ref, { status: 'revoked', tokenHash: '' });
      tx.update(ref, { ...result.details, updatedAt: Date.now(), updatedBy: req.user!.uid,
        ...(emailChanged && organization.get('adminInvitationStatus') !== 'accepted' ? { adminInvitationStatus: 'not_sent' } : {}) });
      tx.create(db.collection('academyAccessAudit').doc(), { actorUid: req.user!.uid, action: 'organization.update', targetId: ref.id, changedFields: Object.keys(result.details!).filter(key => organization.get(key) !== result.details![key as keyof typeof emptyOrganization]), at: Date.now() });
    });
    return res.json({ updated: true });
  }));
  app.post('/api/academy-access/organizations/:orgId/delete', requireAcademyPermission('canManagePlatform'), handle(async (req, res) => {
    const ref = organizationRef(req.params.orgId);
    await db.runTransaction(async tx => {
      const organization = await tx.get(ref);
      if (!organization.exists) failure(404, 'Organization not found.');
      if (req.body?.confirmName !== organization.get('name')) failure(400, 'Type the organization name exactly to confirm deletion.');
      if (organization.get('archivedAt')) return;
      const pending = await tx.get(db.collection('academyOrganizationInvitations').where('orgId', '==', ref.id));
      for (const invitation of pending.docs) if (invitation.get('status') === 'pending') tx.update(invitation.ref, { status: 'revoked', tokenHash: '' });
      tx.update(ref, { archivedAt: Date.now(), deletedBy: req.user!.uid, status: 'deleted', adminInvitationStatus: 'revoked' });
      tx.set(db.collection('platformTenantControls').doc(ref.id), { status: 'suspended', reason: 'organization_deleted', updatedAt: Date.now() }, { merge: true });
      tx.create(db.collection('academyAccessAudit').doc(), { actorUid: req.user!.uid, action: 'organization.delete', targetId: ref.id, at: Date.now() });
    });
    return res.json({ deleted: true });
  }));
  app.post('/api/academy-access/users/:uid', handle(async (req, res) => {
    const actor = { ...principal(req), uid: req.user!.uid };
    if (!['platform_admin', 'organization_admin'].includes(actor.role)) failure(403, 'Administrator access is required.');
    const uid = req.params.uid;
    const role = req.body?.role as AccountRole;
    const orgId = typeof role === 'string' && role.startsWith('organization_') ? req.body.orgId : undefined;
    const status = req.body?.status;
    if (!validId(uid) || !ACCOUNT_ROLES.includes(role) || (role.startsWith('organization_') && !validId(orgId)) || !['active', 'suspended'].includes(status))
      failure(400, 'Choose a valid role, organization, and access status.');
    const ref = db.collection('users').doc(uid);
    await db.runTransaction(async tx => {
      const doc = await tx.get(ref);
      if (!doc.exists) failure(404, 'This person must sign in to Academy before access can be assigned.');
      const old = doc.data()!;
      if (!canAssignAcademyRole(actor, { uid, role: old.accountRole ?? 'individual_learner', orgId: old.orgId }, role, orgId))
        failure(403, 'You cannot change this account or assign this role.');
      const bootstrap = String(process.env.ACADEMY_PLATFORM_ADMIN_EMAILS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
      if (bootstrap.includes(String(old.email).toLowerCase())) failure(403, 'Bootstrap administrators are managed through the server environment.');
      const email = String(old.email || '').trim().toLowerCase();
      if (!email) failure(409, 'This account has no verified profile email.');
      const memberId = createHash('sha256').update(email).digest('hex');
      const org = orgId ? await tx.get(db.collection('organizations').doc(orgId)) : null;
      const control = orgId ? await tx.get(db.collection('platformTenantControls').doc(orgId)) : null;
      if (orgId && (!org?.exists || org.get('archivedAt') || control?.get('status') === 'suspended')) failure(400, 'Choose an active Academy organization.');
      // Read the existing roster before writes; do not leave old roster entries granting authority.
      const oldRoster = old.orgId ? await tx.get(db.collection('organizations').doc(old.orgId).collection('members').where('email', '==', email)) : null;
      for (const member of oldRoster?.docs ?? []) tx.update(member.ref, { status: 'revoked', updatedAt: Date.now() });
      if (old.orgId) tx.set(db.collection('organizations').doc(old.orgId).collection('memberAccess').doc(uid), { uid, orgId: old.orgId, status: 'revoked' }, { merge: true });
      if (orgId) {
        tx.set(db.collection('organizations').doc(orgId).collection('members').doc(memberId), {
          uid, email, name: old.displayName ?? '', role, status, updatedAt: Date.now(),
        }, { merge: true });
        tx.set(db.collection('organizations').doc(orgId).collection('memberAccess').doc(uid), { uid, orgId, role, status }, { merge: true });
      }
      tx.update(ref, { accountRole: role, accountScope: role.startsWith('organization_') ? 'organization' : role.startsWith('platform_') ? 'platform' : 'individual',
        orgId: orgId ?? null, persona: role.endsWith('_learner') ? 'student' : 'educator', accessStatus: status, updatedAt: Date.now() });
      tx.create(db.collection('academyAccessAudit').doc(), { actorUid: actor.uid, targetUid: uid, action: 'access.update',
        before: { role: old.accountRole ?? 'individual_learner', orgId: old.orgId ?? null, status: old.accessStatus ?? 'active' },
        after: { role, orgId: orgId ?? null, status }, at: Date.now() });
    });
    return res.json({ updated: true });
  }));
}
