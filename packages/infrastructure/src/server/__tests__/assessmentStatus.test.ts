import { beforeEach, test, expect, vi } from 'vitest';
import type { Express } from 'express';
import { createHash } from 'node:crypto';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>(), completed: true }));
vi.mock('../emailTemplates', () => ({ sendEmail: vi.fn(), assessmentResultEmail: () => ({ subject: 'Result', html: 'Result' }) }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: () => vi.fn() }));
vi.mock('../../../../domain/src/publishing', () => ({ evaluatePublishedVideoCompletion: () => ({ completed: mocks.completed, requirementsSatisfied: mocks.completed, watch: { satisfied: mocks.completed, percent: 100 }, interactions: { satisfied: mocks.completed, requiredCompleted: 0, requiredTotal: 0 }, score: { satisfied: mocks.completed, percent: 100 } }) }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop()!, exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const collection = (path: string, filters: any[] = []): any => ({
    doc: (id: string) => ({ path: `${path}/${id}`, get: async () => snapshot(`${path}/${id}`), update: async (value: any) => mocks.records.set(`${path}/${id}`, { ...mocks.records.get(`${path}/${id}`), ...value }) }),
    where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]]),
    limit: () => collection(path, filters),
    get: async () => {
      const docs = [...mocks.records].filter(([key, value]) => key.startsWith(`${path}/`) && filters.every(([field, expected]) => value[field] === expected)).map(([key]) => snapshot(key));
      return { docs, size: docs.length, empty: !docs.length };
    },
  });
  return { adminFirestore: { collection, getAll: async (...args: any[]) => args.filter(arg => arg.path).map(arg => snapshot(arg.path)), runTransaction: async (work: any) => {
    const writes: (() => void)[] = [];
    const result = await work({ get: (ref: any) => ref.get(), create: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, value)), update: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...value })), set: (ref: any, value: any) => writes.push(() => mocks.records.set(ref.path, { ...mocks.records.get(ref.path), ...value })) });
    writes.forEach(write => write()); return result;
  } }, adminAuth: { getUser: async () => ({ displayName: 'Learner', email: 'learner@example.com' }) } };
});
import { registerAssessmentRoutes } from '../assessmentRoutes';
let handler: any;
const posts = new Map<string, any>();
const gets = new Map<string, any>();
beforeEach(() => {
  mocks.records.clear();
  mocks.records.set('users/learner', { fullName: 'Test Learner', fullNameConfirmed: true });
  mocks.completed = true;
  mocks.records.set('publishedVideoDeployments/lesson', { status: 'published', ownerUid: 'individual-creator', manifest: { project: { title: 'Lesson' }, interactions: [], media: { duration: 46 }, completion: { requiredWatchPercent: 90, requirePassingScore: false, passingScorePercent: 70 }, certification: { enabled: true, maxAttempts: 1, cooldownSeconds: 60 } } });
  mocks.records.set('publishedVideoLearnerSessions/session', { deploymentId: 'lesson', learnerId: 'learner', evidence: { currentTime: 46 } });
  posts.clear();
  gets.clear();
  registerAssessmentRoutes({ get: (path: string, ...handlers: any[]) => { gets.set(path, handlers.at(-1)); if (path.endsWith('/status')) handler = handlers.at(-1); }, put: (path: string, ...handlers: any[]) => posts.set(path, handlers.at(-1)), post: (path: string, ...handlers: any[]) => posts.set(path, handlers.at(-1)) } as unknown as Express);
});
async function status() {
  const res = { json: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await handler({ params: { deploymentId: 'lesson' }, user: { uid: 'learner' } }, res);
  return res;
}
test('returns only the signed-in learner result and exhausted attempt policy', async () => {
  mocks.records.set('certificationAssessmentAttempts/own', { learnerId: 'learner', deploymentId: 'lesson', submittedAt: 1000, score: 80, passed: true });
  mocks.records.set('certificationAssessmentAttempts/other', { learnerId: 'other', deploymentId: 'lesson', submittedAt: 2000, score: 20, passed: false });
  expect((await status()).json).toHaveBeenCalledWith(expect.objectContaining({ result: expect.objectContaining({ score: 80, passed: true, certificateId: 'cert_own' }), canRetake: false, availableAt: 61000, attempt: null }));
});

test('restores the active assessment with original expiry and public questions', async () => {
  const expiresAt = Date.now() + 60000;
  mocks.records.set('certificationAssessmentAttempts/active', { learnerId: 'learner', deploymentId: 'lesson', expiresAt, startedAt: 1000, questionIds: ['q'], questions: [{ id: 'q', question: 'Choose', options: [{ id: 'a', text: 'A' }] }] });
  expect((await status()).json).toHaveBeenCalledWith(expect.objectContaining({ attempt: { attemptId: 'active', expiresAt, draftResponses: {}, draftRevision: 0, focusLossCount: 0, questions: [{ id: 'q', question: 'Choose', options: [{ id: 'a', text: 'A' }] }] }, canRetake: false }));
});
test('returns latest submitted grade and counts unsubmitted attempts against the limit', async () => {
  mocks.records.get('publishedVideoDeployments/lesson').manifest.certification.maxAttempts = 3;
  mocks.records.set('certificationAssessmentAttempts/old', { learnerId: 'learner', deploymentId: 'lesson', submittedAt: 1000, score: 20 });
  mocks.records.set('certificationAssessmentAttempts/new', { learnerId: 'learner', deploymentId: 'lesson', submittedAt: 2000, score: 60 });
  expect((await status()).json).toHaveBeenCalledWith(expect.objectContaining({ result: expect.objectContaining({ score: 60, passed: false, certificateId: null }), canRetake: true }));
  mocks.records.set('certificationAssessmentAttempts/active', { learnerId: 'learner', deploymentId: 'lesson', startedAt: 3000, questionIds: [] });
  expect((await status()).json).toHaveBeenCalledWith(expect.objectContaining({ canRetake: false }));
});

function prepareAssessment() {
  const manifest = mocks.records.get('publishedVideoDeployments/lesson').manifest;
  manifest.interactions = [];
  manifest.media = { duration: 46 };
  Object.assign(manifest.certification, { timeLimitSeconds: 60, passingScorePercent: 70, questionIds: ['q'], questions: [{ id: 'q', type: 'true-false', question: 'Correct?', isTrue: true }] });
  mocks.records.set('publishedVideoLearnerSessions/session', { deploymentId: 'lesson', learnerId: 'learner', evidence: { currentTime: 46 } });
  const key = createHash('sha256').update('learner:lesson').digest('hex');
  mocks.records.set(`lessonSessionLocks/${key}`, { lease: 'current-lease', expiresAt: Date.now() + 90000 });
}
async function post(path: string, params: any, lease = 'current-lease', role = 'individual_learner') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await posts.get(path)({ params, user: { uid: 'learner', role }, headers: { 'x-lesson-lease': lease }, body: { responses: { q: 'true' } } }, res);
  return res;
}
test('assessment cannot start before video end even when completion criteria are satisfied', async () => {
  prepareAssessment();
  mocks.records.get('publishedVideoLearnerSessions/session').evidence.currentTime = 42;
  const response = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  expect(response.status).toHaveBeenCalledWith(403);
  expect(response.json).toHaveBeenCalledWith({ error: 'LESSON_REQUIREMENTS_NOT_MET' });
});

test('assessment requires a confirmed full name and never accepts an email as the certificate name', async () => {
  prepareAssessment();
  mocks.records.set('users/learner', { displayName: 'learner@example.com', fullName: 'learner@example.com', fullNameConfirmed: true });
  const response = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  expect(response.status).toHaveBeenCalledWith(400);
  expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'FULL_NAME_REQUIRED' }));
});

test('starting again resumes the same attempt without resetting its timer or consuming another attempt', async () => {
  prepareAssessment();
  const first = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  const original = first.json.mock.calls[0][0];
  expect(first.status).toHaveBeenCalledWith(201);
  const next = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  expect(next.json).toHaveBeenCalledWith(expect.objectContaining(original));
  expect([...mocks.records.keys()].filter(key => key.startsWith('certificationAssessmentAttempts/'))).toHaveLength(1);
});
async function saveDraft(attemptId: string, revision: number, responses = { q: 'true' }, lease = 'current-lease') {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await posts.get('/api/certification/attempts/:attemptId/draft')({ params: { attemptId }, user: { uid: 'learner' }, headers: { 'x-lesson-lease': lease }, body: { revision, responses } }, res);
  return res;
}

test('drafts resume and older revisions cannot overwrite newer answers', async () => {
  prepareAssessment();
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  const attemptId = started.json.mock.calls[0][0].attemptId;
  expect((await saveDraft(attemptId, 2)).json).toHaveBeenCalledWith({ saved: true, revision: 2 });
  await saveDraft(attemptId, 1, { q: 'false' });
  expect((await status()).json).toHaveBeenCalledWith(expect.objectContaining({ attempt: expect.objectContaining({ draftResponses: { q: 'true' }, draftRevision: 2 }) }));
});

test('deadline freezes drafts and late submission grades only saved answers', async () => {
  prepareAssessment();
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  const attemptId = started.json.mock.calls[0][0].attemptId;
  await saveDraft(attemptId, 1, { q: 'false' });
  mocks.records.get(`certificationAssessmentAttempts/${attemptId}`).expiresAt = Date.now() - 1;
  expect((await saveDraft(attemptId, 2)).status).toHaveBeenCalledWith(409);
  const submitted = await post('/api/certification/attempts/:attemptId/submit', { attemptId });
  expect(submitted.json).toHaveBeenCalledWith(expect.objectContaining({ score: 0, passed: false }));
  expect(mocks.records.get(`certificationAssessmentAttempts/${attemptId}`)).toMatchObject({ timedOut: true, responses: { q: 'false' } });
});

test('a transferred lesson lease cannot save a draft', async () => {
  prepareAssessment();
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  const attemptId = started.json.mock.calls[0][0].attemptId;
  expect((await saveDraft(attemptId, 1, { q: 'true' }, 'old-lease')).status).toHaveBeenCalledWith(409);
  expect(mocks.records.get(`certificationAssessmentAttempts/${attemptId}`).draftResponses).toBeUndefined();
});

test('old player cannot start or submit assessments after takeover', async () => {
  prepareAssessment();
  const denied = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'old-lease');
  expect(denied.status).toHaveBeenCalledWith(409);
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' });
  const attemptId = started.json.mock.calls[0][0].attemptId;
  const submission = await post('/api/certification/attempts/:attemptId/submit', { attemptId }, 'old-lease');
  expect(submission.status).toHaveBeenCalledWith(409);
  expect(mocks.records.get(`certificationAssessmentAttempts/${attemptId}`).submittedAt).toBeUndefined();
  expect([...mocks.records.keys()].some(key => key.startsWith('issuedCertificates/'))).toBe(false);
});

function invitedCreator() {
  prepareAssessment();
  mocks.records.get('publishedVideoLearnerSessions/session').inviteId = 'invitation';
  mocks.records.set('publishedVideoInvites/invitation', { status: 'redeemed', learnerUid: 'learner', deploymentId: 'lesson' });
  mocks.records.set('users/learner', { fullName: 'Test Learner', fullNameConfirmed: true, accountRole: 'organization_creator', accountScope: 'organization', orgId: 'existing-org', persona: 'educator' });
}

test.each(['organization_creator', 'individual_creator', 'organization_admin', 'platform_admin', 'organization_support', 'platform_support'])('an enrolled %s can start and submit without changing workspace authority', async role => {
  invitedCreator();
  mocks.records.get('users/learner').accountRole = role;
  const profile = JSON.stringify(mocks.records.get('users/learner'));
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', role);
  expect(started.status).toHaveBeenCalledWith(201);
  const attemptId = started.json.mock.calls[0][0].attemptId;
  const submitted = await post('/api/certification/attempts/:attemptId/submit', { attemptId }, 'current-lease', role);
  expect(submitted.json).toHaveBeenCalledWith(expect.objectContaining({ score: 100, passed: true, certificateId: `cert_${attemptId}` }));
  expect(mocks.records.get(`issuedCertificates/cert_${attemptId}`)).toMatchObject({ learnerId: 'learner', creatorId: 'individual-creator', orgId: null });
  expect(JSON.stringify(mocks.records.get('users/learner'))).toBe(profile);
});

test.each(['revoked', 'sent'])('a %s invitation cannot authorize a creator assessment', async status => {
  invitedCreator(); mocks.records.get('publishedVideoInvites/invitation').status = status;
  const response = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator');
  expect(response.status).toHaveBeenCalledWith(403);
  expect(response.json).toHaveBeenCalledWith({ error: 'LESSON_NOT_AVAILABLE' });
});

test('revoking an accepted invitation blocks subsequent assessment submission', async () => {
  invitedCreator();
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator');
  const attemptId = started.json.mock.calls[0][0].attemptId;
  mocks.records.get('publishedVideoInvites/invitation').status = 'revoked';
  const submitted = await post('/api/certification/attempts/:attemptId/submit', { attemptId }, 'current-lease', 'organization_creator');
  expect(submitted.status).toHaveBeenCalledWith(403);
  expect(mocks.records.get(`certificationAssessmentAttempts/${attemptId}`).submittedAt).toBeUndefined();
});

test('workspace authority cannot substitute for lesson enrollment', async () => {
  invitedCreator(); mocks.records.delete('publishedVideoLearnerSessions/session');
  expect((await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'platform_admin')).status).toHaveBeenCalledWith(403);
});

test('enrollment belonging to another identity cannot authorize the invited creator', async () => {
  invitedCreator(); mocks.records.get('publishedVideoInvites/invitation').learnerUid = 'someone-else';
  expect((await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator')).status).toHaveBeenCalledWith(403);
});

test('creator must still meet lesson completion requirements', async () => {
  invitedCreator(); mocks.completed = false;
  const response = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator');
  expect(response.json).toHaveBeenCalledWith({ error: 'LESSON_REQUIREMENTS_NOT_MET' });
});

test('a creator cannot submit an attempt owned by another user', async () => {
  invitedCreator();
  const started = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator');
  const attemptId = started.json.mock.calls[0][0].attemptId;
  mocks.records.get(`certificationAssessmentAttempts/${attemptId}`).learnerId = 'other-user';
  const response = await post('/api/certification/attempts/:attemptId/submit', { attemptId }, 'current-lease', 'organization_creator');
  expect(response.json).toHaveBeenCalledWith({ error: 'ATTEMPT_UNAVAILABLE' });
  expect(response.status).toHaveBeenCalledWith(403);
});

test('a suspended publishing organization cannot provide assessments to enrolled creators', async () => {
  invitedCreator(); mocks.records.get('publishedVideoDeployments/lesson').orgId = 'publisher-org';
  mocks.records.set('platformTenantControls/publisher-org', { status: 'suspended' });
  const response = await post('/api/certification/:deploymentId/start', { deploymentId: 'lesson' }, 'current-lease', 'organization_creator');
  expect(response.status).toHaveBeenCalledWith(403);
  expect(response.json).toHaveBeenCalledWith({ error: 'TENANT_SUSPENDED' });
});

test('a creator can read their own certificate library without seeing another learner certificates', async () => {
  invitedCreator();
  mocks.records.set('issuedCertificates/own', { learnerId: 'learner', deploymentId: 'lesson', issuedAt: 1000, score: 100, verificationCode: 'OWN' });
  mocks.records.set('issuedCertificates/other', { learnerId: 'other', deploymentId: 'lesson', issuedAt: 2000, score: 100 });
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await gets.get('/api/learner/certificates')({ user: { uid: 'learner', role: 'organization_creator' } }, res);
  expect(res.json).toHaveBeenCalledWith({ certificates: [expect.objectContaining({ certificateId: 'own', score: 100 })] });
});

function assessmentReportsFixture() {
  for (const [id, ownerUid, orgId] of [
    ['own-individual', 'creator', null], ['other-individual', 'other', null],
    ['own-org', 'creator', 'org'], ['colleague-org', 'other', 'org'],
    ['other-org', 'creator', 'other-org'],
  ]) {
    mocks.records.set(`publishedVideoDeployments/${id}`, { ownerUid, orgId, manifest: { project: { title: id } } });
    // Legacy attempts lack ownership fields: authority comes from the lesson.
    mocks.records.set(`certificationAssessmentAttempts/${id}`, { deploymentId: id, learnerId: 'student', submittedAt: 2000, startedAt: 1000, score: 80, passed: true, questionResults: [{ questionId: 'q', response: 'answer', expectedAnswer: 'answer', correct: true }] });
    mocks.records.set(`issuedCertificates/cert_${id}`, { learnerId: 'student', deploymentId: id, score: 80 });
  }
  // An incorrect attempt org must never grant access to another tenant's lesson.
  mocks.records.get('certificationAssessmentAttempts/other-org').orgId = 'org';
}
async function reports(role: string, orgId?: string) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  await gets.get('/api/admin/assessment-attempts')({ user: { uid: 'creator', role, orgId }, query: { orgId: 'other-org', creatorId: 'other' } }, res);
  return res;
}
test.each([
  ['individual_creator', undefined, ['own-individual']],
  ['organization_creator', 'org', ['own-org']],
  ['organization_admin', 'org', ['own-org', 'colleague-org']],
  ['platform_admin', undefined, ['own-individual', 'other-individual', 'own-org', 'colleague-org', 'other-org']],
])('%s assessment reporting returns only authorized lesson records', async (role, orgId, expected) => {
  assessmentReportsFixture();
  const res = await reports(role as string, orgId as string | undefined);
  const attempts = res.json.mock.calls[0][0].attempts;
  expect(attempts.map((attempt: any) => attempt.deploymentId).sort()).toEqual((expected as string[]).slice().sort());
  expect(attempts[0]).toMatchObject({ score: 80, questionResults: [expect.objectContaining({ response: 'answer' })], certificate: expect.objectContaining({ score: 80 }) });
});
test.each(['individual_learner', 'organization_learner', 'organization_support', 'platform_support'])('%s cannot read assessment reporting', async role => {
  assessmentReportsFixture();
  expect((await reports(role, 'org')).status).toHaveBeenCalledWith(403);
});
test('organization reporting requires organization access and rejects suspended tenants', async () => {
  assessmentReportsFixture();
  expect((await reports('organization_creator')).status).toHaveBeenCalledWith(403);
  mocks.records.set('platformTenantControls/org', { status: 'suspended' });
  const res = await reports('organization_admin', 'org');
  expect(res.status).toHaveBeenCalledWith(403);
  expect(res.json).toHaveBeenCalledWith({ error: 'TENANT_SUSPENDED' });
});
