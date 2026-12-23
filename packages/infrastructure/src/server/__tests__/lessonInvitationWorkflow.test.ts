import { createHash } from 'node:crypto';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), user: { uid: 'learner', email: 'learner@example.com', emailVerified: true, customClaims: {} } as any, send: vi.fn(), getByEmail: vi.fn(), updateUser: vi.fn(), revoke: vi.fn(), createUser: vi.fn(), claims: vi.fn(), customToken: vi.fn(), count: vi.fn(), verify: vi.fn() }));
vi.mock('../auth', () => ({ requireAuthenticatedUid: async () => 'owner', isAuthTokenError: () => false }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../emailTemplates', () => ({ sendEmail: mocks.send, lessonInviteEmail: (value: any) => value, lessonAccessCodeEmail: (value: any) => value }));
vi.mock('../entitlements', () => ({ countLearnerStart: mocks.count, workspaceForCreator: async () => ({}), entitlementError: () => false }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop(), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const doc = (path: string): any => ({ path, get: async () => snapshot(path), set: async (value: any) => mocks.records.set(path, value), update: async (value: any) => mocks.records.set(path, { ...mocks.records.get(path), ...value }), collection: (name: string) => collection(`${path}/${name}`) });
  const collection = (path: string, filters: any[] = []): any => ({ doc: (id: string) => doc(`${path}/${id}`), select: () => collection(path, filters), where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]]), limit: () => collection(path, filters), get: async () => { const docs = [...mocks.records].filter(([key, value]) => key.startsWith(`${path}/`) && filters.every(([field, expected]) => value[field] === expected)).map(([key]) => snapshot(key)); return { docs, empty: !docs.length }; } });
  return { adminFirestore: { collection, runTransaction: async (callback: any) => {
    const writes: (() => void)[] = [];
    const result = await callback({ get: (ref: any) => ref.get(), update: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...value })), set: (ref: any, value: any, options: any) => writes.push(() => mocks.records.set(ref.path, options?.merge ? { ...mocks.records.get(ref.path), ...value } : value)) });
    writes.forEach(write => write()); return result;
  } }, adminAuth: { getUserByEmail: mocks.getByEmail, getUser: async () => mocks.user, createUser: mocks.createUser, setCustomUserClaims: mocks.claims, createCustomToken: mocks.customToken, updateUser: mocks.updateUser, revokeRefreshTokens: mocks.revoke, verifyIdToken: mocks.verify } };
});
import { registerLearnerInviteRoutes } from '../learnerInviteRoutes';
const handlers = new Map<string, any>();
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() });
const req = (body: any = {}, headers: any = {}) => ({ params: { token: 'invitation' }, body, headers });
const invite = () => mocks.records.get('publishedVideoInvites/invite');
beforeEach(() => {
  vi.clearAllMocks(); mocks.records.clear(); handlers.clear();
  mocks.user = { uid: 'learner', email: 'learner@example.com', emailVerified: true, customClaims: {} };
  mocks.getByEmail.mockImplementation(async () => mocks.user);
  mocks.customToken.mockResolvedValue('custom-token');
  mocks.verify.mockResolvedValue({ uid: 'learner', email: 'learner@example.com', email_verified: true });
  mocks.records.set('publishedVideoInvites/invite', { id: 'invite', tokenHash: hash('invitation'), recipientEmail: 'learner@example.com', recipientName: 'Learner', deploymentId: 'lesson', ownerUid: 'owner', projectId: 'project', orgId: 'org', status: 'sent', expiresAt: Date.now() + 86400000 });
  mocks.records.set('publishedVideoDeployments/lesson', { status: 'published', ownerUid: 'owner', projectId: 'project', projectSnapshot: {}, manifest: { project: { title: 'Lesson' } } });
  invite().accessChallengeId = 'iac_valid';
  mocks.records.set('publishedVideoAccessChallenges/iac_valid', { kind: 'email-code', attempts: 0, inviteId: 'invite', deploymentId: 'lesson', email: 'learner@example.com', tokenHash: hash('iac_valid:123456'), expiresAt: Date.now() + 900000 });
  mocks.count.mockImplementation(async (_workspace: any, _uid: string, callback: any) => {
    const writes: (() => void)[] = [];
    await callback({ get: (ref: any) => ref.get(), create: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, value)), update: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...value })) });
    writes.forEach(write => write());
  });
  registerLearnerInviteRoutes({ get: (path: string, ...args: any[]) => handlers.set(path, args.at(-1)), post: (path: string, ...args: any[]) => handlers.set(path, args.at(-1)) } as unknown as Express);
});
const redeem = async (body: any = { challengeId: 'iac_valid', code: '123456' }, headers = {}) => { const res = response(); await handlers.get('/api/invites/:token/redeem')(req(body, headers), res); return res; };

test('interaction activity requires a lesson and returns only this learner and publication', async () => {
  const handler = handlers.get('/api/learner/interaction-events');
  const missing = response(); await handler({ user: { uid: 'learner' }, query: {} }, missing);
  expect(missing.status).toHaveBeenCalledWith(400);
  for (let index = 0; index < 205; index++) mocks.records.set(`publishedVideoInteractionEvents/own-${index}`, { learnerId: 'learner', deploymentId: 'lesson', event: 'completed', recordedAt: index, interactionId: 'q1', response: 'private-answer', learnerEmail: 'private@example.com' });
  mocks.records.set('publishedVideoInteractionEvents/other-learner', { learnerId: 'other', deploymentId: 'lesson', recordedAt: 9999 });
  mocks.records.set('publishedVideoInteractionEvents/other-lesson', { learnerId: 'learner', deploymentId: 'different', recordedAt: 9999 });
  const res = response(); await handler({ user: { uid: 'learner' }, query: { deploymentId: 'lesson', learnerId: 'other' } }, res);
  const data = res.json.mock.calls[0][0];
  expect(data.events).toHaveLength(200);
  expect(data.events[0].recordedAt).toBe(204);
  expect(data.events[199].recordedAt).toBe(5);
  expect(JSON.stringify(data)).not.toMatch(/private-answer|private@example|other-learner|other-lesson/);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});
test('passwordless acceptance creates only a learner profile and lesson enrollment', async () => {
  const res = await redeem();
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ customToken: 'custom-token', sessionId: 'invite', deploymentId: 'lesson', deployment: expect.objectContaining({ id: 'lesson' }) }));
  expect(res.json.mock.calls[0][0].deployment).not.toHaveProperty('ownerUid');
  expect(mocks.records.get('users/learner')).toMatchObject({ accountRole: 'individual_learner', accountScope: 'individual', onboardingCompleted: true });
  expect([...mocks.records.keys()].some(key => key.startsWith('organizations/'))).toBe(false);
  expect(invite()).toMatchObject({ status: 'redeemed', learnerUid: 'learner' });
  expect(mocks.records.get('publishedVideoAccessChallenges/iac_valid').consumedAt).toBeTruthy();
});

test('revision returns frozen questions and own matching answers, excluding assessments and other learners', async () => {
  invite().status = 'redeemed'; invite().learnerUid = 'learner';
  mocks.records.set('publishedVideoDeployments/lesson', { status: 'published', learnerVisibility: 'invite_only', projectSnapshot: { interactions: [] }, manifest: { interactions: [{ id: 'q1', payload: { id: 'q1', title: 'Ocean check', type: 'multiple-choice', question: 'Which ocean is largest?', options: [{ id: 'a', text: 'Pacific', isCorrect: true }, { id: 'b', text: 'Atlantic', isCorrect: false }], explanation: 'The Pacific is the largest.' } }, { id: 'future', payload: { question: 'Future private question' } }], certification: { questions: [{ question: 'Private assessment question' }] } }, certificationAnswerKey: { secret: 'assessment-key' } });
  mocks.records.set('projects/project', { interactions: [{ question: 'Changed draft question' }] });
  mocks.records.set('publishedVideoLearnerSessions/session', { sessionId: 'session', learnerId: 'learner', deploymentId: 'lesson', inviteId: 'invite', evidence: { furthestWatchedTime: 30 } });
  mocks.records.set('publishedVideoInteractionEvents/own', { learnerId: 'learner', deploymentId: 'lesson', sessionId: 'session', interactionId: 'q1', event: 'completed', recordedAt: 1000 });
  mocks.records.set('publishedVideoLearnerAttempts/own', { learnerId: 'learner', deploymentId: 'lesson', sessionId: 'session', interactionId: 'q1', recordedAt: 1000, completed: true, response: { selectedOptionId: 'b', privateData: 'private-workspace' } });
  mocks.records.set('publishedVideoLearnerAttempts/other', { learnerId: 'other', deploymentId: 'lesson', sessionId: 'other', interactionId: 'q1', recordedAt: 1000, completed: true, response: { textAnswer: 'other-private-response' } });
  const res = response(); await handlers.get('/api/learner/interaction-events')({ user: { uid: 'learner' }, query: { deploymentId: 'lesson' } }, res);
  const data = res.json.mock.calls[0][0];
  expect(data.events[0].revision).toMatchObject({ question: 'Which ocean is largest?', learnerAnswer: 'Atlantic', correctAnswer: 'Pacific' });
  expect(JSON.stringify(data)).not.toMatch(/assessment-key|Private assessment|Future private|Changed draft|other-private|private-workspace/);
  invite().status = 'revoked';
  const revoked = response(); await handlers.get('/api/learner/interaction-events')({ user: { uid: 'learner' }, query: { deploymentId: 'lesson' } }, revoked);
  expect(revoked.json.mock.calls[0][0].events[0]).not.toHaveProperty('revision');
});
test('preserves creator role, claims and progress on repeat signed-in visits after invitation expiry', async () => {
  mocks.user.customClaims = { role: 'organization_creator', orgId: 'existing-org', persona: 'educator' };
  mocks.records.set('users/learner', { accountRole: 'organization_creator', orgId: 'existing-org', persona: 'educator' });
  await redeem();
  expect(mocks.customToken).toHaveBeenCalledWith('learner', expect.objectContaining({ role: 'organization_creator', orgId: 'existing-org' }));
  const session = mocks.records.get('publishedVideoLearnerSessions/invite'); session.score = 80; session.evidence.furthestWatchedTime = 120;
  invite().expiresAt = 1;
  const res = await redeem(undefined, { authorization: 'Bearer existing-token' });
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'invite', deploymentId: 'lesson', deployment: expect.objectContaining({ learnerEvidence: expect.objectContaining({ furthestWatchedTime: 120 }) }) }));
  expect(mocks.records.get('publishedVideoLearnerSessions/invite')).toMatchObject({ score: 80, evidence: { furthestWatchedTime: 120 } });
  expect(mocks.claims).not.toHaveBeenCalled();
});
test('rejects reused and expired sign-in proofs without granting access', async () => {
  await redeem(); const replay = await redeem(); expect(replay.status).toHaveBeenCalledWith(403);
  mocks.records.get('publishedVideoAccessChallenges/iac_valid').consumedAt = undefined;
  mocks.records.get('publishedVideoAccessChallenges/iac_valid').expiresAt = 1;
  expect((await redeem()).status).toHaveBeenCalledWith(403);
});
test('rejects incorrect codes and different signed-in account', async () => {
  expect((await redeem({ challengeId: 'iac_valid', code: '000000' })).status).toHaveBeenCalledWith(403);
  mocks.verify.mockResolvedValue({ uid: 'other', email: 'other@example.com', email_verified: true });
  expect((await redeem(undefined, { authorization: 'Bearer other-token' })).status).toHaveBeenCalledWith(403);
  expect(invite().status).toBe('sent');
});
test('rejects revoked invitations, disabled users and unavailable lessons', async () => {
  invite().status = 'revoked'; expect((await redeem()).status).toHaveBeenCalledWith(410);
  invite().status = 'sent'; mocks.user.disabled = true; expect((await redeem()).status).toHaveBeenCalledWith(403);
  mocks.user.disabled = false; mocks.records.get('publishedVideoDeployments/lesson').status = 'archived'; expect((await redeem()).status).toHaveBeenCalledWith(404);
});
test('sends lesson invitations without creating an account or temporary password', async () => {
  const res = response(); await handlers.get('/api/deployments/:deploymentId/invites')({ user: { uid: 'owner', role: 'individual_creator' }, params: { deploymentId: 'lesson' }, headers: {}, body: { recipients: [{ email: 'new@example.com' }] }, protocol: 'https', get: () => 'vlearn.example.com' }, res);
  expect(res.status).toHaveBeenCalledWith(201); expect(mocks.createUser).not.toHaveBeenCalled();
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: 'new@example.com', inviteUrl: expect.stringContaining('/invite/') }));
  expect(mocks.send.mock.calls[0][0].inviteUrl).not.toContain('?');
});

test.each(['platform_admin', 'organization_admin'])('%s can invite by email on an existing publication while preserving creator ownership', async role => {
  if (role === 'organization_admin') {
    mocks.records.get('publishedVideoDeployments/lesson').orgId = 'org';
    mocks.records.set('organizations/org', { name: 'Organization' });
    mocks.records.set('organizations/org/memberAccess/sharing-admin', { orgId: 'org', status: 'active' });
    mocks.records.set('organizations/org/members/sharing-admin', { email: 'admin@example.com', role, status: 'active' });
  }
  const res = response();
  await handlers.get('/api/deployments/:deploymentId/invites')({ user: { uid: 'sharing-admin', role, orgId: role === 'organization_admin' ? 'org' : undefined, email: 'admin@example.com' }, params: { deploymentId: 'lesson' }, body: { recipients: [{ email: 'new@example.com' }] }, protocol: 'https', get: () => 'vlearn.example.com' }, res);
  expect(res.status).toHaveBeenCalledWith(201);
  const created = [...mocks.records].find(([key]) => key.startsWith('publishedVideoInvites/inv_'))?.[1];
  expect(created).toMatchObject({ ownerUid: 'owner', deploymentId: 'lesson', recipientEmail: 'new@example.com', assignedByUid: 'sharing-admin', assignedByName: 'admin@example.com' });
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ inviterName: 'admin@example.com' }));
  expect(mocks.records.get('publishedVideoDeployments/lesson').ownerUid).toBe('owner');
});

test('an organization admin cannot invite learners to another organization publication', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'other-org';
  const res = response();
  await handlers.get('/api/deployments/:deploymentId/invites')({ user: { uid: 'admin', role: 'organization_admin', orgId: 'org' }, params: { deploymentId: 'lesson' }, body: { recipients: [{ email: 'new@example.com' }] } }, res);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(mocks.send).not.toHaveBeenCalled();
});

test('creates a verified Firebase identity only after email proof is validated', async () => {
  mocks.getByEmail.mockRejectedValueOnce({ code: 'auth/user-not-found' });
  mocks.createUser.mockResolvedValue({ ...mocks.user, uid: 'new-learner' });
  const res = await redeem(); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'invite' }));
  expect(mocks.createUser).toHaveBeenCalledWith({ email: 'learner@example.com', emailVerified: true, displayName: 'Learner' });
  expect(mocks.records.get('users/new-learner')).toMatchObject({ accountRole: 'individual_learner' });
});
test('verifying a pre-registered unverified password invalidates that password and old sessions', async () => {
  mocks.user.emailVerified = false; mocks.user.providerData = [{ providerId: 'password' }];
  await redeem();
  expect(mocks.updateUser).toHaveBeenCalledWith('learner', { emailVerified: true, providersToUnlink: ['password'] });
  expect(mocks.revoke).toHaveBeenCalledWith('learner');
});
test('an expired pending invitation cannot be revived by a valid sign-in proof', async () => {
  invite().expiresAt = 1; expect((await redeem()).status).toHaveBeenCalledWith(410);
  expect(mocks.createUser).not.toHaveBeenCalled(); expect(mocks.customToken).not.toHaveBeenCalled();
});

import { assignmentId } from '../lessonAssignments';
test('locks verification after five wrong guesses and rejects legacy emailed secrets', async () => {
  for (let i = 0; i < 5; i++) await redeem({ challengeId: 'iac_valid', code: '000000' });
  expect(mocks.records.get('publishedVideoAccessChallenges/iac_valid').attempts).toBe(5);
  expect((await redeem()).status).toHaveBeenCalledWith(403);
  expect((await redeem({ challengeId: 'iac_valid', verification: 'secret', email: 'learner@example.com' })).status).toHaveBeenCalledWith(403);
  expect(mocks.customToken).not.toHaveBeenCalled();
});

test('sends fresh codes only to the stored recipient and replaces earlier challenges', async () => {
  const res = response();
  await handlers.get('/api/invites/:token/access/request')(req({ email: 'attacker@example.com' }), res);
  expect(res.status).toHaveBeenCalledWith(202);
  const result = res.json.mock.calls[0][0];
  const message = mocks.send.mock.calls[0][0];
  expect(message.to).toBe('learner@example.com');
  expect(message.code).toMatch(/^\d{6}$/);
  expect(result.code).toBeUndefined();
  expect(result.expiresInSeconds).toBe(900);
  const stored = mocks.records.get(`publishedVideoAccessChallenges/${result.challengeId}`);
  expect(stored.tokenHash).toBe(hash(`${result.challengeId}:${message.code}`));
  expect(stored.code).toBeUndefined();
  const limited = response();
  await handlers.get('/api/invites/:token/access/request')(req(), limited);
  expect(limited.status).toHaveBeenCalledWith(429);
  expect(mocks.send).toHaveBeenCalledTimes(1);
  expect((await redeem()).status).toHaveBeenCalledWith(403);
  expect((await redeem({ challengeId: result.challengeId, code: message.code })).json).toHaveBeenCalledWith(expect.objectContaining({ customToken: 'custom-token' }));
});

function directSession(inviteId?: string) {
  mocks.records.set(`lessonSessionLocks/${hash('learner:lesson')}`, { lease: 'active-player', expiresAt: Date.now() + 90000 });
  mocks.records.set('users/learner', { accountScope: 'individual', persona: 'student' });
  mocks.records.set('publishedVideoLearnerSessions/direct', { sessionId: 'direct', assignmentId: assignmentId('lesson', 'learner'), ...(inviteId ? { inviteId } : {}), deploymentId: 'lesson', projectId: 'project', creatorId: 'owner', learnerId: 'learner', learnerEmail: 'learner@example.com', learnerName: 'Learner' });
  mocks.records.set(`lessonAssignments/${assignmentId('lesson', 'learner')}`, { deploymentId: 'lesson', learnerUid: 'learner', status: 'active' });
  mocks.records.get('publishedVideoDeployments/lesson').manifest = { project: { title: 'Lesson' }, media: { duration: 120 }, interactions: [], scoring: { gradedInteractionIds: [] }, completion: { requiredWatchPercent: 90, requireRequiredInteractions: false, requirePassingScore: false, passingScorePercent: 70 } };
}
async function recordDirectProgress(uid = 'learner') {
  const res = response(); await handlers.get('/api/learner-sessions/:sessionId/activity')({ params: { sessionId: 'direct' }, headers: { 'x-lesson-lease': 'active-player' }, user: { uid }, body: { type: 'progress', evidence: { currentTime: 30, furthestWatchedTime: 30, activePlaybackSeconds: 30, interactionAttempts: {} } } }, res); return res;
}
test('direct assignment records progress without an invitation', async () => {
  directSession(); const res = await recordDirectProgress(); expect(res.status).toHaveBeenCalledWith(201);
  expect(mocks.records.get('publishedVideoLearnerSessions/direct').evidence.furthestWatchedTime).toBe(30);
});

test('transferred lesson lock rejects previous player progress without writing activity or grades', async () => {
  directSession();
  mocks.records.get(`lessonSessionLocks/${hash('learner:lesson')}`).lease = 'replacement-player';
  const before = [...mocks.records.entries()].map(([key, value]) => [key, JSON.stringify(value)]);
  const res = await recordDirectProgress();
  expect(res.status).toHaveBeenCalledWith(409);
  expect([...mocks.records.entries()].map(([key, value]) => [key, JSON.stringify(value)])).toEqual(before);
});
test('a direct assignment recovers progress writes despite a revoked earlier invite', async () => {
  directSession('invite'); invite().status = 'revoked'; const res = await recordDirectProgress(); expect(res.status).toHaveBeenCalledWith(201);
});
test('direct assignment sessions remain bound to their learner UID', async () => {
  directSession(); const res = await recordDirectProgress('other'); expect(res.status).toHaveBeenCalledWith(403);
});
test('existing assignment sessions stop working when the publishing tenant is suspended', async () => {
  directSession(); mocks.records.get(`lessonAssignments/${assignmentId('lesson', 'learner')}`).orgId = 'org'; mocks.records.set('organizations/org', {}); mocks.records.set('platformTenantControls/org', { status: 'suspended' });
  const res = await recordDirectProgress(); expect(res.status).toHaveBeenCalledWith(403);
});
