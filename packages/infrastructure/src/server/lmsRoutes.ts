import { createHash } from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { resolveActiveOrganizationMembership } from './organizationAccess';
import { assertAccountActive, assertTenantActive } from './accountStatus';
import { evaluatePublishedVideoCompletion } from '../../../domain/src/publishing';
import { normalizeLmsEvidence } from './lmsEvidence';
import { LTI_CLAIM, httpsUrl, ltiSettings, opaqueToken, selectRegistration, sendLtiScore, toolJwks, validateLaunchClaims, validatedGradeEndpoint, validateTarget, verifyLaunch } from './ltiProtocol';
import { countLearnerStart, entitlementError } from './entitlements';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const SESSION_MS = 8 * 60 * 60 * 1000;
const tokenFrom = (req: Request) => /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(String(req.headers.authorization || ''))?.[1];
const safeHandler = (handler: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try { await handler(req, res); }
  catch (error) {
    if (entitlementError(error)) { res.status(409).json({ message: 'This workspace has reached its monthly new learner limit.' }); return; }
    const status = (error as { status?: number }).status || 400;
    res.status(status).json({ message: status >= 500 ? 'LMS request failed. Please retry.' : error instanceof Error ? error.message : 'Invalid LMS request.' });
  }
};
function reject(message: string, status = 400): never { throw Object.assign(new Error(message), { status }); }

async function lesson(id: string, orgId?: string) {
  if (!/^[a-zA-Z0-9_-]{1,150}$/.test(id)) reject('Invalid lesson.');
  const data = (await adminFirestore.collection('publishedVideoDeployments').doc(id).get()).data();
  if (!data || data.status !== 'published' || (orgId && data.orgId !== orgId)) reject('This LMS lesson is unavailable.', 404);
  if (!data.orgId) reject('LMS delivery requires an organization lesson.', 403);
  const organization = (await adminFirestore.collection('organizations').doc(data.orgId).get()).data();
  if (!organization || organization.archivedAt) reject('The organization is unavailable.', 403);
  await assertTenantActive(data.orgId);
  await assertAccountActive(data.ownerUid);
  return data;
}
function runtimeDeployment(data: FirebaseFirestore.DocumentData) {
  const projectSnapshot = structuredClone(data.projectSnapshot);
  if (projectSnapshot.publishing?.certification) projectSnapshot.publishing.certification.questions = [];
  return { id: data.id, status: data.status, manifest: data.manifest, projectSnapshot };
}
async function ltiSession(req: Request) {
  const token = tokenFrom(req);
  if (!token) reject('LMS session required.', 401);
  const ref = adminFirestore.collection('ltiSessions').doc(hash(token));
  const session = (await ref.get()).data();
  if (!session || session.expiresAt <= Date.now()) reject('Your LMS session expired. Relaunch the lesson from your LMS.', 401);
  const settings = ltiSettings();
  const registration = selectRegistration(settings.registrations, session.issuer, session.clientId, session.platformDeploymentId);
  if (registration.orgId !== session.orgId) reject('LMS registration changed. Relaunch the lesson.', 403);
  if (session.gradeEndpoint && !(registration.serviceOrigins || [new URL(registration.issuer).origin]).includes(httpsUrl(session.gradeEndpoint).origin)) reject('LMS grade service configuration changed. Relaunch the lesson.', 403);
  const deployment = await lesson(session.deploymentId, session.orgId);
  return { session, deployment, registration, ref };
}

export function registerLmsRoutes(app: Express) {
  app.get('/api/lti/configuration/:orgId', authenticateServerUser, safeHandler(async (req: AuthenticatedRequest, res) => {
    const membership = await resolveActiveOrganizationMembership({ uid: req.user?.uid, email: req.user?.email, orgId: req.params.orgId });
    if (membership?.orgId !== req.params.orgId || membership.role !== 'organization_admin') reject('Organization administrator access required.', 403);
    try {
      const settings = ltiSettings();
      const registrations = settings.registrations.filter(item => item.orgId === req.params.orgId);
      res.json({ configured: registrations.length > 0, loginUrl: `${settings.origin}/api/lti/login`, launchUrl: `${settings.origin}/api/lti/launch`, jwksUrl: `${settings.origin}/api/lti/jwks`, registrations: registrations.map(item => ({ issuer: item.issuer, clientId: item.clientId, deploymentId: item.deploymentId, gradeSyncEnabled: Boolean(item.gradeSyncEnabled) })) });
    } catch { res.json({ configured: false, registrations: [] }); }
  }));
  // Public standards endpoints are registered before the Firebase-only /api/lms middleware.
  app.get('/api/lti/jwks', safeHandler(async (_req, res) => {
    try { res.json(await toolJwks()); } catch { reject('LTI is not configured on this server.', 503); }
  }));

  const login = safeHandler(async (req, res) => {
    const input = req.method === 'POST' ? req.body : req.query;
    const settings = ltiSettings();
    const registration = selectRegistration(settings.registrations, String(input.iss || ''), input.client_id ? String(input.client_id) : undefined, input.lti_deployment_id ? String(input.lti_deployment_id) : undefined);
    const target = String(input.target_link_uri || '');
    const deploymentId = validateTarget(target, settings.origin);
    await lesson(deploymentId, registration.orgId);
    if (typeof input.login_hint !== 'string' || !input.login_hint || input.login_hint.length > 4096) reject('LMS login hint required.');
    const state = opaqueToken(), nonce = opaqueToken(), binding = opaqueToken();
    await adminFirestore.collection('ltiLoginStates').doc(hash(state)).set({ issuer: registration.issuer, clientId: registration.clientId, platformDeploymentId: registration.deploymentId, target, deploymentId, nonce, binding: hash(binding), expiresAt: Date.now() + 5 * 60 * 1000, deleteAfter: new Date(Date.now() + 5 * 60 * 1000) });
    res.cookie(`vlearn_lti_${hash(state).slice(0, 16)}`, binding, { httpOnly: true, secure: true, sameSite: 'none', path: '/api/lti/launch', maxAge: 5 * 60 * 1000 });
    const url = new URL(registration.authorizationUrl);
    for (const [key, value] of Object.entries({ scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none', client_id: registration.clientId, redirect_uri: `${settings.origin}/api/lti/launch`, login_hint: input.login_hint, state, nonce })) url.searchParams.set(key, value);
    if (typeof input.lti_message_hint === 'string') url.searchParams.set('lti_message_hint', input.lti_message_hint);
    res.redirect(302, url.toString());
  });
  app.get('/api/lti/login', login);
  app.post('/api/lti/login', express.urlencoded({ extended: false, limit: '32kb' }), login);

  app.post('/api/lti/launch', express.urlencoded({ extended: false, limit: '64kb' }), safeHandler(async (req, res) => {
    const { state, id_token: token } = req.body || {};
    if (typeof state !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(state) || typeof token !== 'string' || token.length > 60_000) reject('Invalid LTI launch.');
    const stateRef = adminFirestore.collection('ltiLoginStates').doc(hash(state));
    const pending = (await stateRef.get()).data();
    if (!pending || pending.expiresAt <= Date.now()) reject('LTI login expired. Relaunch from your LMS.', 401);
    const cookieName = `vlearn_lti_${hash(state).slice(0, 16)}`;
    const binding = String(req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!binding || hash(binding) !== pending.binding) reject('LMS browser session could not be verified. Allow cross-site cookies or open the lesson in a new tab.', 401);
    const settings = ltiSettings();
    const registration = selectRegistration(settings.registrations, pending.issuer, pending.clientId, pending.platformDeploymentId);
    const payload = await verifyLaunch(token, registration);
    validateLaunchClaims(payload, registration, pending.nonce, pending.target);
    await lesson(pending.deploymentId, registration.orgId);
    const gradeEndpoint = validatedGradeEndpoint(payload, registration);
    const sessionToken = opaqueToken();
    const resourceId = (payload[LTI_CLAIM + 'resource_link'] as { id: string }).id;
    const progressId = hash(JSON.stringify([registration.orgId, registration.issuer, registration.clientId, registration.deploymentId, resourceId, payload.sub, pending.deploymentId]));
    const learnerKey = `lti:${hash(JSON.stringify([registration.issuer, registration.clientId, payload.sub]))}`;
    await countLearnerStart({ kind: 'organization', id: registration.orgId }, learnerKey, async transaction => {
      const fresh = (await transaction.get(stateRef)).data();
      if (!fresh || fresh.expiresAt <= Date.now()) reject('This LTI login has already been used or expired.', 401);
      transaction.delete(stateRef);
      transaction.set(adminFirestore.collection('ltiSessions').doc(hash(sessionToken)), {
        issuer: registration.issuer, clientId: registration.clientId, platformDeploymentId: registration.deploymentId,
        orgId: registration.orgId, deploymentId: pending.deploymentId, userId: payload.sub, resourceId, progressId,
        gradeEndpoint, createdAt: Date.now(), expiresAt: Date.now() + SESSION_MS, deleteAfter: new Date(Date.now() + SESSION_MS),
      });
    });
    res.clearCookie(cookieName, { httpOnly: true, secure: true, sameSite: 'none', path: '/api/lti/launch' });
    res.redirect(303, `${pending.target}#lti=${sessionToken}`);
  }));

  app.get('/api/lti/session', safeHandler(async (req, res) => {
    const { session, deployment, registration } = await ltiSession(req);
    const progress = (await adminFirestore.collection('ltiProgress').doc(session.progressId).get()).data();
    res.json({ deployment: runtimeDeployment(deployment), evidence: progress?.evidence || null, gradeSyncAvailable: Boolean(registration.gradeSyncEnabled && session.gradeEndpoint) });
  }));

  app.post('/api/lti/activity', express.json({ limit: '64kb' }), safeHandler(async (req, res) => {
    if (JSON.stringify(req.body || {}).length > 64 * 1024) reject('Lesson update too large.', 413);
    const { session, deployment, registration } = await ltiSession(req);
    const progressRef = adminFirestore.collection('ltiProgress').doc(session.progressId);
    const result = await adminFirestore.runTransaction(async transaction => {
      const previous = (await transaction.get(progressRef)).data();
      const evidence = normalizeLmsEvidence(deployment.manifest, req.body?.evidence, previous?.evidence);
      const evaluation = evaluatePublishedVideoCompletion(deployment.manifest, evidence);
      const timestamp = new Date(Math.max(Date.now(), Number(previous?.timestampMs || 0) + 1)).toISOString();
      transaction.set(progressRef, { evidence, evaluation, timestampMs: Date.parse(timestamp), updatedAt: Date.now() }, { merge: true });
      return { evidence, evaluation, timestamp };
    });
    // Grade only the evaluated lesson checkpoints; never accept a browser-supplied score.
    let gradeSync: 'unavailable' | 'pending' | 'sent' | 'failed' = registration.gradeSyncEnabled && session.gradeEndpoint ? 'pending' : 'unavailable';
    if (gradeSync === 'pending' && req.body?.syncGrade === true) {
      // Serialize grade delivery across sessions and instances using a short Firestore lease.
      const lease = opaqueToken();
      const acquired = await adminFirestore.runTransaction(async transaction => {
        const progress = (await transaction.get(progressRef)).data();
        if (progress?.gradeLeaseExpiresAt > Date.now()) return false;
        transaction.update(progressRef, { gradeLease: lease, gradeLeaseExpiresAt: Date.now() + 60_000 });
        return true;
      });
      if (acquired) {
        try {
          const latest = (await progressRef.get()).data()!;
          const evaluation = latest.evaluation;
          const score = { userId: session.userId, scoreGiven: evaluation.score.percent, scoreMaximum: 100, timestamp: new Date(latest.timestampMs).toISOString(), activityProgress: evaluation.completed ? 'Completed' as const : 'InProgress' as const, gradingProgress: 'FullyGraded' as const };
          await sendLtiScore(registration, session.gradeEndpoint, score);
          gradeSync = 'sent';
          await progressRef.update({ lastGradeSentAt: score.timestamp, gradeStatus: 'sent' });
        } catch { gradeSync = 'failed'; await progressRef.update({ gradeStatus: 'failed' }); }
        finally {
          await adminFirestore.runTransaction(async transaction => {
            const progress = (await transaction.get(progressRef)).data();
            if (progress?.gradeLease === lease) transaction.update(progressRef, { gradeLeaseExpiresAt: 0 });
          });
        }
      }
    }
    res.json({ ...result, gradeSync });
  }));

  app.post('/api/scorm/deployments/:deploymentId/access', authenticateServerUser, safeHandler(async (req: AuthenticatedRequest, res) => {
    const deployment = await lesson(req.params.deploymentId);
    if (deployment.ownerUid !== req.user?.uid || deployment.deliveryMode !== 'scorm12') reject('Only the publishing creator can export this SCORM lesson.', 403);
    const membership = await resolveActiveOrganizationMembership({ uid: req.user!.uid, email: req.user!.email, orgId: deployment.orgId });
    if (!membership || membership.orgId !== deployment.orgId || !['organization_admin', 'organization_creator'].includes(membership.role)) reject('Active creator membership required.', 403);
    const token = opaqueToken();
    await adminFirestore.collection('scormDeliveryGrants').doc(hash(token)).set({ deploymentId: deployment.id, orgId: deployment.orgId, createdAt: Date.now() });
    res.json({ token });
  }));

  app.get('/api/scorm/deployments/:deploymentId/runtime', safeHandler(async (req, res) => {
    const token = tokenFrom(req);
    if (!token) reject('SCORM package access required.', 401);
    const snapshot = await adminFirestore.collection('scormDeliveryGrants').doc(hash(token)).get();
    const access = snapshot.data();
    if (!access || access.deploymentId !== req.params.deploymentId) reject('Invalid SCORM package access.', 403);
    const deployment = await lesson(req.params.deploymentId, access.orgId);
    if (deployment.deliveryMode !== 'scorm12') reject('This lesson does not support SCORM delivery.', 403);
    res.json({ deployment: runtimeDeployment(deployment) });
  }));
}
