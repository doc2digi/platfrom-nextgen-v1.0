// @vitest-environment node
// @vitest-environment node
import { generateKeyPairSync } from 'node:crypto';
import type { Express } from 'express';
import { beforeEach, afterEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), verify: vi.fn(), send: vi.fn(), membership: vi.fn(), active: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const ref = (path: string): any => ({ path, get: async () => ({ exists: mocks.records.has(path), data: () => structuredClone(mocks.records.get(path)) }), set: async (data: any, options?: any) => mocks.records.set(path, options?.merge ? { ...mocks.records.get(path), ...data } : structuredClone(data)), update: async (data: any) => mocks.records.set(path, { ...mocks.records.get(path), ...structuredClone(data) }), delete: async () => mocks.records.delete(path) });
  return { adminFirestore: { collection: (name: string) => ({ doc: (id: string) => ref(`${name}/${id}`) }), runTransaction: async (callback: any) => {
    const writes: Array<() => unknown> = [];
    const result = await callback({ get: (target: any) => target.get(), set: (target: any, data: any, options?: any) => writes.push(() => target.set(data, options)), update: (target: any, data: any) => writes.push(() => target.update(data)), delete: (target: any) => writes.push(() => target.delete()) });
    for (const write of writes) await write();
    return result;
  } } };
});
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: mocks.membership }));
vi.mock('../accountStatus', () => ({ assertAccountActive: mocks.active, assertTenantActive: vi.fn() }));
vi.mock('../entitlements', async () => {
  const { adminFirestore } = await import('../firebaseRuntime');
  return { countLearnerStart: async (_workspace: unknown, _learner: unknown, callback: any) => adminFirestore.runTransaction(callback), entitlementError: () => false };
});
vi.mock('../ltiProtocol', async importOriginal => ({ ...await importOriginal<typeof import('../ltiProtocol')>(), verifyLaunch: mocks.verify, sendLtiScore: mocks.send }));
import { registerLmsRoutes } from '../lmsRoutes';
import { AGS_CLAIM, LTI_CLAIM, SCORE_SCOPE } from '../ltiProtocol';
const handlers = new Map<string, any>();
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const registration = { orgId: 'org', issuer: 'https://moodle.example.edu', clientId: 'client', deploymentId: 'platform-deployment', authorizationUrl: 'https://moodle.example.edu/mod/lti/auth.php', keysetUrl: 'https://moodle.example.edu/mod/lti/certs.php', tokenUrl: 'https://moodle.example.edu/mod/lti/token.php', gradeSyncEnabled: true };
const target = 'https://studio.example.com/embed/lesson';
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn(), cookie: vi.fn(), clearCookie: vi.fn(), redirect: vi.fn() });
async function call(method: string, path: string, overrides: any = {}) {
  const res = response();
  await handlers.get(`${method} ${path}`)({ method, params: {}, query: {}, body: {}, headers: {}, ...overrides }, res);
  return res;
}
const body = (res: ReturnType<typeof response>) => res.json.mock.calls.at(-1)?.[0];
beforeEach(() => {
  vi.clearAllMocks(); mocks.records.clear(); handlers.clear();
  mocks.membership.mockResolvedValue({ orgId: 'org', role: 'organization_creator' });
  mocks.send.mockResolvedValue(undefined); mocks.active.mockResolvedValue(undefined);
  vi.stubEnv('LTI_TOOL_ORIGIN', 'https://studio.example.com');
  vi.stubEnv('LTI_PRIVATE_KEY', keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
  vi.stubEnv('LTI_REGISTRATIONS', JSON.stringify([registration]));
  const app = { get: (path: string, ...callbacks: any[]) => handlers.set(`GET ${path}`, callbacks.at(-1)), post: (path: string, ...callbacks: any[]) => handlers.set(`POST ${path}`, callbacks.at(-1)) } as unknown as Express;
  registerLmsRoutes(app);
  mocks.records.set('organizations/org', { id: 'org' });
  mocks.records.set('publishedVideoDeployments/lesson', {
    id: 'lesson', ownerUid: 'creator', orgId: 'org', status: 'published', deliveryMode: 'scorm12', projectSnapshot: { title: 'Lesson' },
    manifest: { media: { duration: 60 }, completion: { requiredWatchPercent: 90, requireRequiredInteractions: true, requirePassingScore: true, passingScorePercent: 70 }, scoring: { gradedInteractionIds: ['quiz'], requiredInteractionIds: ['quiz'], totalAvailablePoints: 1 }, interactions: [{ id: 'quiz', type: 'multiple-choice', rule: { graded: true, required: true, points: 1 }, payload: { type: 'multiple-choice', options: [{ id: 'right', isCorrect: true }, { id: 'wrong', isCorrect: false }] } }] },
  });
});
afterEach(() => vi.unstubAllEnvs());

async function login() {
  const res = await call('GET', '/api/lti/login', { query: { iss: registration.issuer, client_id: 'client', login_hint: 'opaque-user', target_link_uri: target } });
  const authorization = new URL(res.redirect.mock.calls[0][1]);
  const state = authorization.searchParams.get('state')!;
  const nonce = authorization.searchParams.get('nonce')!;
  const [cookieName, cookieValue] = res.cookie.mock.calls[0];
  mocks.verify.mockResolvedValue({ iss: registration.issuer, aud: 'client', sub: 'lms-user', nonce, [LTI_CLAIM + 'deployment_id']: registration.deploymentId, [LTI_CLAIM + 'version']: '1.3.0', [LTI_CLAIM + 'message_type']: 'LtiResourceLinkRequest', [LTI_CLAIM + 'target_link_uri']: target, [LTI_CLAIM + 'resource_link']: { id: 'resource' }, [LTI_CLAIM + 'roles']: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'], [AGS_CLAIM]: { lineitem: 'https://moodle.example.edu/lineitems/1', scope: [SCORE_SCOPE] } });
  return { state, cookie: `${cookieName}=${cookieValue}`, authorization };
}
async function launch() {
  const pending = await login();
  const res = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'signed-token' }, headers: { cookie: pending.cookie } });
  const token = new URL(res.redirect.mock.calls[0][1]).hash.slice('#lti='.length);
  return { ...pending, token, headers: { authorization: `Bearer ${token}` } };
}

test('OIDC login issues a browser-bound state and exact redirect URI', async () => {
  const pending = await login();
  expect(pending.authorization.searchParams.get('redirect_uri')).toBe('https://studio.example.com/api/lti/launch');
  expect(pending.authorization.searchParams.get('response_mode')).toBe('form_post');
  expect(mocks.records.size).toBe(3);
});
test('LTI launch rejects missing browser binding and consumes state only once', async () => {
  const pending = await login();
  const missing = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'signed-token' } });
  expect(missing.status).toHaveBeenCalledWith(401);
  const launched = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'signed-token' }, headers: { cookie: pending.cookie } });
  expect(launched.redirect).toHaveBeenCalledWith(303, expect.stringContaining('#lti='));
  const replay = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'signed-token' }, headers: { cookie: pending.cookie } });
  expect(replay.status).toHaveBeenCalledWith(401);
});
test('launch rejects expired login state and wrong signed nonce', async () => {
  const pending = await login();
  mocks.verify.mockResolvedValue({ ...(await mocks.verify()), nonce: 'wrong' });
  const invalid = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'token' }, headers: { cookie: pending.cookie } });
  expect(invalid.status).toHaveBeenCalledWith(400);
  for (const [key, value] of mocks.records) if (key.startsWith('ltiLoginStates/')) value.expiresAt = 0;
  const expired = await call('POST', '/api/lti/launch', { body: { state: pending.state, id_token: 'token' }, headers: { cookie: pending.cookie } });
  expect(expired.status).toHaveBeenCalledWith(401);
});
test('session loads the scoped lesson, rejects archive and does not expose owner credentials', async () => {
  const launched = await launch();
  const result = await call('GET', '/api/lti/session', { headers: launched.headers });
  expect(body(result).deployment.id).toBe('lesson');
  expect(body(result).deployment).not.toHaveProperty('ownerUid');
  mocks.records.get('publishedVideoDeployments/lesson').status = 'archived';
  expect((await call('GET', '/api/lti/session', { headers: launched.headers })).status).toHaveBeenCalledWith(404);
});
test('grade sync recomputes correctness and binds grade recipient to the verified launch', async () => {
  const launched = await launch();
  const evidence = { currentTime: 60, furthestWatchedTime: 60, interactionAttempts: { quiz: { attempts: 1, completed: true, correct: true, score: 1, response: { selectedOptionId: 'wrong' } } } };
  const result = await call('POST', '/api/lti/activity', { headers: launched.headers, body: { evidence, score: 100, userId: 'another-user', syncGrade: true } });
  expect(body(result).gradeSync).toBe('sent');
  expect(body(result).evaluation.score.percent).toBe(0);
  expect(mocks.send).toHaveBeenCalledWith(expect.anything(), 'https://moodle.example.edu/lineitems/1/scores', expect.objectContaining({ userId: 'lms-user', scoreGiven: 0, scoreMaximum: 100 }));
  const relaunched = await launch();
  const resumed = await call('GET', '/api/lti/session', { headers: relaunched.headers });
  expect(body(resumed).evidence.furthestWatchedTime).toBe(60);
});
test('failed grade delivery preserves progress and can be retried', async () => {
  const launched = await launch();
  mocks.send.mockRejectedValueOnce(new Error('offline'));
  const input = { headers: launched.headers, body: { evidence: { currentTime: 20, furthestWatchedTime: 20, interactionAttempts: {} }, syncGrade: true } };
  expect(body(await call('POST', '/api/lti/activity', input)).gradeSync).toBe('failed');
  expect(body(await call('POST', '/api/lti/activity', input)).gradeSync).toBe('sent');
});
test('SCORM package capability is creator-only and bound to one publication', async () => {
  const unauthorized = await call('POST', '/api/scorm/deployments/:deploymentId/access', { params: { deploymentId: 'lesson' }, user: { uid: 'other', email: 'other@example.edu' } });
  expect(unauthorized.status).toHaveBeenCalledWith(403);
  const exported = await call('POST', '/api/scorm/deployments/:deploymentId/access', { params: { deploymentId: 'lesson' }, user: { uid: 'creator', email: 'creator@example.edu' } });
  const headers = { authorization: `Bearer ${body(exported).token}` };
  expect(body(await call('GET', '/api/scorm/deployments/:deploymentId/runtime', { params: { deploymentId: 'lesson' }, headers })).deployment.id).toBe('lesson');
  const wrong = await call('GET', '/api/scorm/deployments/:deploymentId/runtime', { params: { deploymentId: 'other' }, headers });
  expect(wrong.status).toHaveBeenCalledWith(403);
  mocks.records.get('publishedVideoDeployments/lesson').status = 'archived';
  expect((await call('GET', '/api/scorm/deployments/:deploymentId/runtime', { params: { deploymentId: 'lesson' }, headers })).status).toHaveBeenCalledWith(404);
});
test('LTI login cannot cross organization boundaries', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').orgId = 'other';
  const res = await call('GET', '/api/lti/login', { query: { iss: registration.issuer, client_id: 'client', login_hint: 'user', target_link_uri: target } });
  expect(res.status).toHaveBeenCalledWith(404);
});
test('SCORM export cannot use creator membership from another organization', async () => {
  mocks.membership.mockResolvedValue({ orgId: 'other', role: 'organization_creator' });
  const res = await call('POST', '/api/scorm/deployments/:deploymentId/access', { params: { deploymentId: 'lesson' }, user: { uid: 'creator', email: 'creator@example.edu' } });
  expect(res.status).toHaveBeenCalledWith(403);
});
