import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), users: new Map<string, any>(), emails: [] as any[], setClaims: vi.fn(), updateUser: vi.fn(), revoke: vi.fn(), verify: vi.fn(), create: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string): any => ({ id: path.split('/').pop(), exists: mocks.records.has(path), data: () => { const record = mocks.records.get(path); return record?.expiresAt instanceof Date ? { ...record, expiresAt: { toMillis: () => record.expiresAt.getTime() } } : record; } });
  const ref = (path: string): any => ({ path, id: path.split('/').pop(), get: async () => snapshot(path), create: async (value: any) => { if (mocks.records.has(path)) throw new Error('Already exists'); mocks.records.set(path, value); }, set: async (value: any) => mocks.records.set(path, value), update: async (value: any) => mocks.records.set(path, { ...mocks.records.get(path), ...value }), delete: async () => mocks.records.delete(path) });
  const collection = (path: string, filters: any[] = [], after = '', max = Infinity): any => ({
    doc: (id: string) => ref(`${path}/${id}`),
    where: (field: string, _operator: string, value: any) => collection(path, [...filters, [field, value]], after, max),
    orderBy: () => collection(path, filters, after, max),
    select: () => collection(path, filters, after, max),
    startAfter: (id: string) => collection(path, filters, id, max),
    limit: (size: number) => collection(path, filters, after, size),
    get: async () => {
      const docs = [...mocks.records].filter(([key, value]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 &&
        filters.every(([field, expected]) => value[field] === expected)).map(([key]) => snapshot(key))
        .filter(doc => doc.id > after).sort((a, b) => a.id.localeCompare(b.id)).slice(0, max);
      return { docs, empty: !docs.length };
    },
  });
  const runTransaction = async (callback: any) => { const writes: any[] = []; const value = await callback({ get: (document: any) => document.get(), set: (document: any, data: any, options?: any) => writes.push(() => mocks.records.set(document.path, options?.merge ? { ...mocks.records.get(document.path), ...data } : data)), create: (document: any, data: any) => writes.push(() => mocks.records.set(document.path, data)), update: (document: any, data: any) => writes.push(() => mocks.records.set(document.path, { ...mocks.records.get(document.path), ...data })) }); writes.forEach(write => write()); return value; };
  return { adminFirestore: { collection, runTransaction }, adminAuth: {
    getUserByEmail: async (email: string) => { const user = mocks.users.get(email); if (!user) throw { code: 'auth/user-not-found' }; return user; },
    createUser: async (value: any) => { mocks.create(value); const user = { ...value, uid: 'new-user', providerData: [] }; mocks.users.set(value.email, user); return user; },
    verifyIdToken: mocks.verify, createCustomToken: async (uid: string, claims: any) => `token:${uid}:${claims.role || ''}`, setCustomUserClaims: mocks.setClaims, updateUser: mocks.updateUser, revokeRefreshTokens: mocks.revoke,
  } };
});
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../emailTemplates', () => ({ sendEmail: async (message: any) => mocks.emails.push(message), accountVerificationCodeEmail: (value: any) => value }));
vi.mock('../deploymentRoutes', () => ({ publicDeployment: ({ ownerUid, projectId, certificationAnswerKey, ...data }: any) => data }));
vi.mock('../entitlements', async () => { const { adminFirestore } = await import('../firebaseRuntime'); return { countLearnerStart: async (_workspace: any, _uid: string, callback: any) => adminFirestore.runTransaction(callback), workspaceForCreator: async () => ({}), entitlementError: () => false }; });
vi.mock('../learnerInviteRoutes', () => ({ normalizeEvidence: (input: any, manifest: any) => ({ currentTime: Math.min(manifest.media.duration, Math.max(0, input?.currentTime || 0)), furthestWatchedTime: Math.min(manifest.media.duration, Math.max(0, input?.furthestWatchedTime || 0)), activePlaybackSeconds: Math.max(0, input?.activePlaybackSeconds || 0), interactionAttempts: input?.interactionAttempts || {} }), mergeEvidence: (previous: any, incoming: any) => ({ ...incoming, furthestWatchedTime: Math.max(previous.furthestWatchedTime, incoming.furthestWatchedTime), activePlaybackSeconds: Math.max(previous.activePlaybackSeconds, incoming.activePlaybackSeconds), interactionAttempts: { ...previous.interactionAttempts, ...incoming.interactionAttempts } }) }));
vi.mock('../../../../domain/src/publishing', () => ({ evaluatePublishedVideoCompletion: () => ({ passed: false, completed: false, score: { percent: 0 } }) }));
import { registerAccountRoutes } from '../accountRoutes';
import { registerPasswordlessAuthRoutes } from '../passwordlessAuth';
import { registerPublicLessonRoutes } from '../publicLessonRoutes';
import { consumeLimits } from '../accessProtection';
const handlers = new Map<string, any>(); let testNumber = 0;
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() });
const request = (body: any = {}, params: any = {}, headers: any = {}) => ({ body, params, headers, ip: `ip-${testNumber}`, protocol: 'https', get: () => 'vlearn.example.com' });
const run = async (path: string, req: any) => { const res = response(); await handlers.get(path)(req, res); return res; };
const json = (res: any) => res.json.mock.calls.at(-1)?.[0];
beforeEach(() => {
  testNumber++; vi.clearAllMocks(); mocks.records.clear(); mocks.users.clear(); mocks.emails.length = 0; handlers.clear();
  mocks.verify.mockResolvedValue({ uid: 'account', email: 'learner@example.com', email_verified: true, firebase: { sign_in_provider: 'custom' } });
  mocks.records.set('publishedVideoDeployments/lesson', { id: 'lesson', ownerUid: 'creator', projectId: 'project', status: 'published', learnerVisibility: 'free_platform', manifest: { project: { title: 'Public lesson' }, media: { duration: 100 }, interactions: [] }, projectSnapshot: {} });
  const app = { use: vi.fn(), get: (path: string, handler: any) => handlers.set(path, handler), post: (path: string, handler: any) => handlers.set(path, handler) } as unknown as Express;
  registerPasswordlessAuthRoutes(app); registerPublicLessonRoutes(app); registerAccountRoutes(app);
});
async function emailChallenge(intent: 'register' | 'sign-in' = 'register') { const res = await run('/api/auth/passwordless/request', request({ email: 'learner@example.com', intent, displayName: 'Learner' })); expect(res.status).toHaveBeenCalledWith(202); return { challengeId: json(res).challengeId, code: mocks.emails.at(-1).code }; }
async function startGuest() { const res = await run('/api/public-lessons/:deploymentId/start', request({}, { deploymentId: 'lesson' })); const value = json(res); const cookie = res.setHeader.mock.calls.find((call: any[]) => call[0] === 'Set-Cookie')?.[1].split(';')[0]; return { res, ...value, cookie }; }
test('guest catalog lists only public lesson summaries without exposing content or ownership data', async () => {
  const lesson = mocks.records.get('publishedVideoDeployments/lesson');
  Object.assign(lesson, { certificationAnswerKey: { secret: 'private' } });
  for (const visibility of ['organization', 'invite_only']) {
    mocks.records.set('publishedVideoDeployments/' + visibility, { ...lesson, learnerVisibility: visibility, orgId: 'school' });
  }
  mocks.records.set('publishedVideoDeployments/archived', { ...lesson, status: 'archived' });
  const res = await run('/api/public-lessons', { ...request(), query: {} });
  expect(json(res)).toEqual({ lessons: [{ id: 'lesson', title: 'Public lesson', author: 'VLearn creator', description: '',
    thumbnailUrl: '', durationSeconds: 100 }], next: null });
  expect(mocks.verify).not.toHaveBeenCalled();
});
test('creates no account until the email code is verified and consumes the code once', async () => {
  const challenge = await emailChallenge(); expect(mocks.create).not.toHaveBeenCalled();
  const res = await run('/api/auth/passwordless/verify', request(challenge)); expect(json(res).customToken).toContain('new-user');
  expect(mocks.create).toHaveBeenCalledWith({ email: 'learner@example.com', emailVerified: true, displayName: 'Learner' });
  expect(mocks.records.get('users/new-user')).toMatchObject({ accountRole: 'individual_creator', onboardingCompleted: false });
  const replay = await run('/api/auth/passwordless/verify', request(challenge)); expect(replay.status).toHaveBeenCalledWith(400);
});
test('preserves assigned admin identity and removes legacy password credentials', async () => {
  mocks.users.set('learner@example.com', { uid: 'admin', emailVerified: false, providerData: [{ providerId: 'password' }], customClaims: { role: 'organization_admin', orgId: 'org', passwordChangeRequired: true } });
  mocks.records.set('users/admin', { accountRole: 'organization_admin', orgId: 'org', credits: 90, passwordChangeRequired: true });
  const challenge = await emailChallenge(); const res = await run('/api/auth/passwordless/verify', request(challenge));
  expect(json(res).customToken).toBe('token:admin:organization_admin');
  expect(mocks.updateUser).toHaveBeenCalledWith('admin', { providersToUnlink: ['password'], emailVerified: true }); expect(mocks.revoke).toHaveBeenCalledWith('admin');
  expect(mocks.records.get('users/admin')).toMatchObject({ accountRole: 'organization_admin', orgId: 'org', credits: 90, passwordChangeRequired: false });
});
test('locks a challenge after five incorrect attempts and rejects expired challenges', async () => {
  const challenge = await emailChallenge();
  for (let i = 0; i < 5; i++) await run('/api/auth/passwordless/verify', request({ ...challenge, code: '000000' }));
  expect((await run('/api/auth/passwordless/verify', request(challenge))).status).toHaveBeenCalledWith(400);
  const next = await emailChallenge(); mocks.records.get(`passwordlessChallenges/${next.challengeId}`).expiresAt = new Date(1);
  expect((await run('/api/auth/passwordless/verify', request(next))).status).toHaveBeenCalledWith(400); expect(mocks.create).not.toHaveBeenCalled();
});
test('shared quotas limit the same recipient across different IP addresses', async () => {
  for (let i = 0; i < 5; i++) { const req = request({ email: 'learner@example.com' }); req.ip = `different-${i}`; await run('/api/auth/passwordless/request', req); }
  const res = await run('/api/auth/passwordless/request', request({ email: 'learner@example.com' })); expect(res.status).toHaveBeenCalledWith(429); expect(mocks.emails).toHaveLength(5);
});
test('guest access creates no Firebase account and is bound to an HttpOnly browser cookie', async () => {
  const guest = await startGuest(); expect(guest.sessionId).toMatch(/^guest_/); expect(mocks.create).not.toHaveBeenCalled(); expect([...mocks.records.keys()].some(key => key.startsWith('users/'))).toBe(false);
  expect(guest.res.setHeader).toHaveBeenCalledWith('Set-Cookie', expect.stringContaining('HttpOnly; SameSite=Lax'));
  const res = await run('/api/public-learner-sessions/:sessionId/activity', request({ evidence: { currentTime: 40, furthestWatchedTime: 40 } }, { sessionId: guest.sessionId }, { cookie: 'vlearn_guest=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' })); expect(res.status).toHaveBeenCalledWith(401);
});
test('reopening a guest lesson reuses its record and private lessons reject guest access', async () => {
  const guest = await startGuest(); const path = `publishedVideoGuestSessions/${guest.sessionId}`; mocks.records.get(path).evidence.furthestWatchedTime = 50;
  const res = await run('/api/public-lessons/:deploymentId/start', request({}, { deploymentId: 'lesson' }, { cookie: guest.cookie })); expect(json(res).sessionId).toBe(guest.sessionId); expect(json(res).deployment.learnerEvidence.furthestWatchedTime).toBe(50);
  mocks.records.get('publishedVideoDeployments/lesson').learnerVisibility = 'invite_only'; const blocked = await run('/api/public-lessons/:deploymentId/start', request({}, { deploymentId: 'lesson' })); expect(blocked.status).toHaveBeenCalledWith(403);
});
test('guest activity is bounded and stops when a lesson is made private', async () => {
  const guest = await startGuest(); const res = await run('/api/public-learner-sessions/:sessionId/activity', request({ evidence: { currentTime: 99999, furthestWatchedTime: 99999, activePlaybackSeconds: 99999 } }, { sessionId: guest.sessionId }, { cookie: guest.cookie })); expect(json(res).success).toBe(true);
  expect(mocks.records.get(`publishedVideoGuestSessions/${guest.sessionId}`).evidence.currentTime).toBe(100);
  expect(mocks.records.get(`publishedVideoGuestSessions/${guest.sessionId}`).evidence.activePlaybackSeconds).toBeLessThan(60);
  mocks.records.get('publishedVideoDeployments/lesson').learnerVisibility = 'organization'; expect((await run('/api/public-learner-sessions/:sessionId/activity', request({}, { sessionId: guest.sessionId }, { cookie: guest.cookie }))).status).toHaveBeenCalledWith(403);
});
test('upgrading a guest preserves existing account progress and prevents transfer to another account', async () => {
  const guest = await startGuest(); mocks.records.get(`publishedVideoGuestSessions/${guest.sessionId}`).evidence.furthestWatchedTime = 50;
  mocks.records.set('publishedVideoLearnerSessions/prior', { learnerId: 'account', deploymentId: 'lesson', evidence: { currentTime: 80, furthestWatchedTime: 80, activePlaybackSeconds: 20, interactionAttempts: { checkpoint: { completed: true } } }, lastActivityAt: 1 });
  mocks.records.set('users/account', { accountRole: 'organization_creator', orgId: 'org' });
  const res = await run('/api/public-learner-sessions/:sessionId/upgrade', request({}, { sessionId: guest.sessionId }, { cookie: guest.cookie, authorization: 'Bearer account' })); expect(json(res).sessionId).toBe('prior');
  expect(mocks.records.get('publishedVideoLearnerSessions/prior').evidence).toMatchObject({ furthestWatchedTime: 80, interactionAttempts: { checkpoint: { completed: true } } });
  expect(mocks.records.get('users/account')).toEqual({ accountRole: 'organization_creator', orgId: 'org' });
  mocks.verify.mockResolvedValue({ uid: 'other', email: 'other@example.com', email_verified: true });
  expect((await run('/api/public-learner-sessions/:sessionId/upgrade', request({}, { sessionId: guest.sessionId }, { cookie: guest.cookie, authorization: 'Bearer other' }))).status).toHaveBeenCalledWith(403);
});
test('durable quotas reject excess usage and password setting is retired', async () => {
  const quota = [{ key: 'test-quota', max: 2, windowMs: 3600000 }]; await consumeLimits(quota); await consumeLimits(quota); await expect(consumeLimits(quota)).rejects.toThrow('access limit');
  expect((await run('/api/account/first-login-password', request({ password: 'ignored' }))).status).toHaveBeenCalledWith(410);
});


test.each(['register', 'sign-in'] as const)('new email-code %s and Google profile creation both require setup with identical defaults', async intent => {
  const challenge = await emailChallenge(intent);
  await run('/api/auth/passwordless/verify', request(challenge));
  const google = await run('/api/account/profile', { ...request({ persona: 'educator' }), user: { uid: 'google-user', email: 'google@example.com', displayName: 'Google User', role: 'individual_creator' } });
  const fields = ['persona', 'accountRole', 'accountScope', 'credits', 'subscriptionTier', 'onboardingCompleted'];
  const emailProfile = mocks.records.get('users/new-user');
  const googleProfile = json(google).profile;
  expect(google.status).toHaveBeenCalledWith(201);
  const expected = { persona: 'educator', accountRole: 'individual_creator', accountScope: 'individual', credits: 20, subscriptionTier: 'free', onboardingCompleted: false };
  expect(Object.fromEntries(fields.map(key => [key, emailProfile[key]]))).toEqual(expected);
  expect(Object.fromEntries(fields.map(key => [key, googleProfile[key]]))).toEqual(expected);
});

test.each(['individual_learner', 'organization_admin'] as const)('email and Google sign-in preserve the existing %s account and completed onboarding', async role => {
  const profile = { uid: 'existing', persona: role === 'individual_learner' ? 'student' : 'educator', accountRole: role, accountScope: role.startsWith('organization_') ? 'organization' : 'individual', ...(role.startsWith('organization_') ? { orgId: 'org' } : {}), credits: 93, onboardingCompleted: true, progress: { lesson: 'completed' } };
  mocks.users.set('learner@example.com', { uid: 'existing', emailVerified: true, providerData: [], customClaims: { role } });
  mocks.records.set('users/existing', profile);
  const challenge = await emailChallenge('sign-in');
  await run('/api/auth/passwordless/verify', request(challenge));
  const google = await run('/api/account/profile', { ...request({ persona: 'educator' }), user: { uid: 'existing', role, email: 'learner@example.com' } });
  expect(json(google).profile).toEqual(profile);
  expect(mocks.records.get('users/existing')).toEqual(profile);
  expect(mocks.create).not.toHaveBeenCalled();
});


test('a leftover Google persona preference does not skip or preselect first-time setup', async () => {
  const response = await run('/api/account/profile', { ...request({ persona: 'student', accountRole: 'organization_admin', orgId: 'other' }), user: { uid: 'first-time', email: 'new@example.com', role: 'individual_creator' } });
  expect(json(response).profile).toMatchObject({ persona: 'educator', accountRole: 'individual_creator', accountScope: 'individual', onboardingCompleted: false, credits: 20 });
  expect(json(response).profile.orgId).toBeUndefined();
});

test('server-owned persona and onboarding updates preserve product roles and balances', async () => {
  mocks.records.set('users/academy-user', { uid: 'academy-user', accountRole: 'individual_learner', accountScope: 'individual', persona: 'student', credits: 47, onboardingCompleted: false });
  const actor = { uid: 'academy-user', email: 'academy@example.com', role: 'individual_learner' };
  const persona = await run('/api/account/persona', { ...request({ persona: 'educator' }), user: actor });
  expect(json(persona).profile).toMatchObject({ persona: 'educator', accountRole: 'individual_learner', credits: 47, onboardingCompleted: false });
  const completed = await run('/api/account/onboarding', { ...request({ persona: 'student' }), user: actor });
  expect(json(completed).profile).toMatchObject({ persona: 'student', accountRole: 'individual_learner', credits: 47, onboardingCompleted: true });
  expect((await run('/api/account/onboarding', { ...request({ persona: 'admin' }), user: actor })).status).toHaveBeenCalledWith(400);
});


test('repeated lesson reads and reopens bypass full quotas and burst limits', async () => {
  const guest = await startGuest();
  await consumeLimits([{key:'guest-new-global',max:1,windowMs:86400_000}]);
  for (const [path, value] of mocks.records) {
    if (path.startsWith('publicAccessLimits/')) mocks.records.set(path, { ...value, count: 1000000 });
  }
  const before = JSON.stringify([...mocks.records].filter(([key]) => key.startsWith('publicAccessLimits/')));
  for(let i=0;i<100;i++){
    const read=await run('/api/public-lessons/:deploymentId',request({}, {deploymentId:'lesson'}));
    expect(json(read).title).toBe('Public lesson');
    const resumed = await run('/api/public-lessons/:deploymentId/start', request({}, { deploymentId: 'lesson' }, { cookie: guest.cookie }));
    expect(json(resumed).sessionId).toBe(guest.sessionId);
  }
  expect(JSON.stringify([...mocks.records].filter(([key]) => key.startsWith('publicAccessLimits/')))).toBe(before);
});

test('a classroom can start more than twenty guests from the same network', async () => {
  for (let i = 0; i < 25; i++) {
    const guest = await startGuest();
    expect(guest.sessionId).toMatch(/^guest_/);
  }
  expect([...mocks.records.keys()].filter(key => key.startsWith('publishedVideoGuestSessions/'))).toHaveLength(25);
});


test('new guests open above previous daily limits even when stored quotas are exhausted', async () => {
  await consumeLimits([{key:'guest-new-global',max:1,windowMs:86400_000}]);
  const quotas=JSON.stringify([...mocks.records].filter(([key])=>key.startsWith('publicAccessLimits/')));
  for(let i=0;i<205;i++)expect((await startGuest()).sessionId).toMatch(/^guest_/);
  expect([...mocks.records.keys()].filter(key=>key.startsWith('publishedVideoGuestSessions/'))).toHaveLength(205);
  expect(JSON.stringify([...mocks.records].filter(([key])=>key.startsWith('publicAccessLimits/')))).toBe(quotas);
});

test('playback activity saves above the former per-session burst limit',async()=>{
  const guest=await startGuest();
  for(let i=0;i<30;i++){
    const result=await run('/api/public-learner-sessions/:sessionId/activity',request({evidence:{currentTime:i,furthestWatchedTime:i}},{sessionId:guest.sessionId},{cookie:guest.cookie}));
    expect(json(result).success).toBe(true);
  }
  expect(mocks.records.get(`publishedVideoGuestSessions/${guest.sessionId}`).evidence.furthestWatchedTime).toBe(29);
  expect([...mocks.records.keys()].some(key=>key.startsWith('publicAccessLimits/'))).toBe(false);
});
