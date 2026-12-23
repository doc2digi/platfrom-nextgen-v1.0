import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, Record<string, any>>(), count: vi.fn(), create: vi.fn(), reads: [] as string[] }));
vi.mock('../auth', () => ({ requireAuthenticatedUser: async () => ({ uid: 'learner', email: 'learner@example.com' }), isAuthTokenError: () => false }));
vi.mock('../entitlements', () => ({ countLearnerStart: mocks.count, workspaceForCreator: async () => ({}), entitlementError: (error: Error) => error.message === 'MONTHLY_LEARNER_LIMIT' }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop(), exists: mocks.records.has(path), data: () => mocks.records.get(path) });
  const collection = (path: string, filters: [string, unknown][] = []): any => ({
    doc: (id: string) => ({ path: `${path}/${id}`, get: async () => { mocks.reads.push(`${path}/${id}`); return snapshot(`${path}/${id}`); }, update: async (data: any) => mocks.records.set(`${path}/${id}`, { ...mocks.records.get(`${path}/${id}`), ...data }), collection: (name: string) => collection(`${path}/${id}/${name}`) }),
    where: (field: string, _operator: string, value: unknown) => collection(path, [...filters, [field, value]]),
    select: () => collection(path, filters),
    get: async () => { const docs = [...mocks.records].filter(([key, value]) => key.startsWith(`${path}/`) && key.split('/').length === path.split('/').length + 1 && filters.every(([field, expected]) => value[field] === expected)).map(([key]) => snapshot(key)); return { docs, empty: !docs.length }; },
  });
  return { adminFirestore: { collection, runTransaction: async (callback: any) => callback({ get: (ref: any) => ref.get(), create: mocks.create }), getAll: async (...args: any[]) => args.slice(0, -1).map(ref => { mocks.reads.push(ref.path); return snapshot(ref.path); }) } };
});
import { registerLearnerLibraryRoutes } from '../learnerLibraryRoutes';
let libraryHandler: any, startHandler: any;
const lesson = { id: 'lesson', ownerUid: 'creator', projectId: 'project', status: 'published', learnerVisibility: 'invite_only', manifest: { project: { title: 'Invited lesson' }, media: { duration: 120 } }, projectSnapshot: {} };
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() });
beforeEach(() => {
  mocks.records.clear(); mocks.reads = []; vi.clearAllMocks();
  mocks.records.set('users/learner', { accountScope: 'individual', persona: 'student' });
  mocks.records.set('publishedVideoDeployments/lesson', lesson);
  mocks.count.mockImplementation(async (_workspace: any, _uid: string, callback: any) => callback({ get: (ref: any) => ref.get(), create: mocks.create }));
  registerLearnerLibraryRoutes({ get: (_path: string, handler: any) => { libraryHandler = handler; }, post: (_path: string, handler: any) => { startHandler = handler; } } as unknown as Express);
});
test('accepted invitations remain enrolled and resume the most recent session after expiry', async () => {
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'redeemed', learnerUid: 'learner', expiresAt: 1 });
  mocks.records.set('publishedVideoLearnerSessions/old', { sessionId: 'old', deploymentId: 'lesson', learnerId: 'learner', lastActivityAt: 10 });
  mocks.records.set('publishedVideoLearnerSessions/current', { sessionId: 'current', deploymentId: 'lesson', learnerId: 'learner', lastActivityAt: 20, evidence: { furthestWatchedTime: 60 } });
  const res = response(); await libraryHandler({}, res);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ enrolled: [expect.objectContaining({ sessionId: 'current', watchPercent: 50, invited: true, invitationPending: false })] }));
  const started = response(); await startHandler({ params: { deploymentId: 'lesson' } }, started);
  expect(started.json).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'current', deploymentId: 'lesson' }));
  expect(mocks.create).not.toHaveBeenCalled();
});

test('library returns published feature flags without assessment content or answer keys', async () => {
  mocks.records.set('publishedVideoDeployments/lesson', {
    ...lesson, learnerVisibility: 'free_platform',
    manifest: { ...lesson.manifest, certification: { enabled: true, questions: [{ secret: 'answer' }] }, playback: { sequentialViewing: true } },
    projectSnapshot: { aiTutorEnabled: true, publishing: { learnerExperience: { showAskAI: false } } },
    certificationAnswerKey: { secret: 'private' },
  });
  const res = response(); await libraryHandler({}, res);
  const payload = res.json.mock.calls[0][0];
  expect([...payload.enrolled, ...payload.discoverable][0]).toMatchObject({ durationSeconds: 120, assessmentEnabled: true, noSkipEnabled: true, aiHelpEnabled: false });
  expect(JSON.stringify(payload)).not.toContain('questions');
  expect(JSON.stringify(payload)).not.toContain('secret');
});

test('creator learning section can distinguish pending invitations from accepted ones', async () => {
  mocks.records.set('users/learner', { accountScope: 'organization', accountRole: 'organization_creator', orgId: 'existing-org' });
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'sent', expiresAt: Date.now() + 10000 });
  const res = response(); await libraryHandler({}, res);
  expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [expect.objectContaining({ deploymentId: 'lesson', invited: true, invitationPending: true })] });
  expect(mocks.records.get('users/learner')).toMatchObject({ accountRole: 'organization_creator', orgId: 'existing-org' });
});
test('revoked invitations cannot be resumed through an old session', async () => {
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'revoked', learnerUid: 'learner', expiresAt: Date.now() + 10000 });
  mocks.records.set('publishedVideoLearnerSessions/old', { sessionId: 'old', deploymentId: 'lesson', learnerId: 'learner' });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [] });
  const started = response(); await startHandler({ params: { deploymentId: 'lesson' } }, started); expect(started.status).toHaveBeenCalledWith(403);
});
test.each(['owned', 'public'])('opening a %s lesson saves it to the personal lesson list', async source => {
  mocks.records.set('publishedVideoDeployments/lesson', source === 'owned' ? { ...lesson, ownerUid: 'learner' } : { ...lesson, learnerVisibility: 'free_platform' });
  mocks.create.mockImplementationOnce((_ref, session) => {
    mocks.records.set(`publishedVideoLearnerSessions/${session.sessionId}`, session);
  });
  const started = response();
  await startHandler({ params: { deploymentId: 'lesson' } }, started);
  expect(started.status).toHaveBeenCalledWith(201);
  const res = response();
  await libraryHandler({ query: { view: 'personal' } }, res);
  expect(res.json).toHaveBeenCalledWith({ enrolled: [expect.objectContaining({ deploymentId: 'lesson', status: 'In Progress' })], discoverable: [] });
});
test('public and scoped organization publications are discoverable and starting an organization lesson enrolls once', async () => {
  mocks.records.set('users/learner', { accountScope: 'organization', orgId: 'school' });
  mocks.records.set('organizations/school', { name: 'School' });
  mocks.records.set('organizations/school/memberAccess/learner', { status: 'active', orgId: 'school' });
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, learnerVisibility: 'organization', orgId: 'school' });
  mocks.records.set('publishedVideoDeployments/other', { ...lesson, learnerVisibility: 'organization', orgId: 'other' });
  mocks.records.set('publishedVideoDeployments/public', { ...lesson, learnerVisibility: 'free_platform' });
  const catalog = response();
  await libraryHandler({ query: { view: 'catalog', orgId: 'other' } }, catalog);
  expect(catalog.json.mock.calls[0][0].discoverable.map((item: { deploymentId: string }) => item.deploymentId).sort()).toEqual(['lesson', 'public']);
  const unavailable = response();
  await startHandler({ params: { deploymentId: 'other' } }, unavailable);
  expect(unavailable.status).toHaveBeenCalledWith(403);
  mocks.create.mockImplementationOnce((ref, session) => mocks.records.set(ref.path, session));
  const first = response(), second = response();
  await startHandler({ params: { deploymentId: 'lesson' } }, first);
  await startHandler({ params: { deploymentId: 'lesson' } }, second);
  expect(second.json.mock.calls[0][0].sessionId).toBe(first.json.mock.calls[0][0].sessionId);
  expect(mocks.create).toHaveBeenCalledOnce();
  const personal = response();
  await libraryHandler({ query: { view: 'personal' } }, personal);
  expect(personal.json.mock.calls[0][0]).toEqual({
    enrolled: [expect.objectContaining({ deploymentId: 'lesson', status: 'In Progress' })], discoverable: [],
  });
});
test('ignores invitations whose deployment was deleted', async () => {
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'deleted', recipientEmail: 'learner@example.com', status: 'sent', expiresAt: Date.now() + 10000 });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [] });
});
test('an organization profile without active membership cannot discover organization lessons', async () => {
  mocks.records.set('users/learner', { accountScope: 'organization', orgId: 'org' });
  mocks.records.set('organizations/org', { name: 'Academy' });
  mocks.records.set('organizations/org/memberAccess/learner', { status: 'suspended' });
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, learnerVisibility: 'organization', orgId: 'org' });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [] });
});

import { assignmentId } from '../lessonAssignments';
function assign(uid = 'learner', orgId?: string) { mocks.records.set(`lessonAssignments/${assignmentId('lesson', uid)}`, { deploymentId: 'lesson', learnerUid: uid, status: 'active', orgId }); }

test('shows the actual assigner before starting and after enrollment, without exposing other learner data', async () => {
  assign(); Object.assign(mocks.records.get(`lessonAssignments/${assignmentId('lesson', 'learner')}`)!, { assignedByUid: 'admin', assignedAt: 123, learnerEmail: 'learner@example.com' });
  mocks.records.set('users/admin', { displayName: 'School Administrator', privateSecret: 'private-value' });
  mocks.records.set('lessonAssignments/other', { deploymentId: 'lesson', learnerUid: 'other', status: 'active', assignedByName: 'Wrong assigner' });
  const initial = response(); await libraryHandler({}, initial);
  expect(initial.json.mock.calls[0][0].discoverable[0]).toMatchObject({ assignedByName: 'School Administrator', assignedAt: 123 });
  mocks.records.set('publishedVideoLearnerSessions/current', { sessionId: 'current', deploymentId: 'lesson', learnerId: 'learner' });
  const enrolled = response(); await libraryHandler({}, enrolled);
  expect(enrolled.json.mock.calls[0][0].enrolled[0]).toMatchObject({ assignedByName: 'School Administrator', assignedAt: 123 });
  expect(JSON.stringify(enrolled.json.mock.calls[0][0])).not.toMatch(/private-value|Wrong assigner/);
});

test('invitations use recorded sender identity; legacy invitations do not invent an assigner', async () => {
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'sent', expiresAt: Date.now() + 10000, assignedByName: 'Inviting Admin', createdAt: 123 });
  const res = response(); await libraryHandler({}, res);
  expect(res.json.mock.calls[0][0].discoverable[0]).toMatchObject({ assignedByName: 'Inviting Admin', assignedAt: 123 });
  delete mocks.records.get('publishedVideoInvites/invite')!.assignedByName;
  const legacy = response(); await libraryHandler({}, legacy);
  expect(legacy.json.mock.calls[0][0].discoverable[0].assignedByName).toBe('Assignment source unavailable');
});
test('a direct assignment appears before starting and starts without an invitation or token', async () => {
  assign();
  const res = response(); await libraryHandler({}, res);
  expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [expect.objectContaining({ deploymentId: 'lesson', assigned: true })] });
  const started = response(); await startHandler({ params: { deploymentId: 'lesson' } }, started);
  expect(started.status).toHaveBeenCalledWith(201);
  expect(mocks.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ learnerId: 'learner', authMethod: 'library' }));
});

test('legacy publications resolve a publisher profile without mistaking the publisher for the inviter', async () => {
  mocks.records.set('users/creator', { displayName: 'Science Teacher', email: 'private@example.com', credits: 999 });
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'sent', expiresAt: Date.now() + 10000 });
  const res = response(); await libraryHandler({}, res);
  expect(res.json.mock.calls[0][0].discoverable[0]).toMatchObject({ publisherName: 'Science Teacher', assignedByName: 'Assignment source unavailable' });
  expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('private@example.com');
  expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('credits');
});

test('published creator names remain separate from assigner names and survive deleted creator profiles', async () => {
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, creatorName: 'Original Publisher' });
  assign(); Object.assign(mocks.records.get(`lessonAssignments/${assignmentId('lesson', 'learner')}`)!, { assignedByName: 'Organization Admin' });
  const res = response(); await libraryHandler({}, res);
  expect(res.json.mock.calls[0][0].discoverable[0]).toMatchObject({ publisherName: 'Original Publisher', assignedByName: 'Organization Admin' });
});
test('a direct grant resumes an existing session even when a previous invitation was revoked', async () => {
  assign(); mocks.records.set('publishedVideoLearnerSessions/old', { sessionId: 'old', deploymentId: 'lesson', learnerId: 'learner' });
  mocks.records.set('publishedVideoInvites/old', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'revoked' });
  const res = response(); await startHandler({ params: { deploymentId: 'lesson' } }, res);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'old', deploymentId: 'lesson' }));
});
test('another learner assignment does not grant access', async () => {
  assign('other'); const res = response(); await startHandler({ params: { deploymentId: 'lesson' } }, res); expect(res.status).toHaveBeenCalledWith(403);
});
test('legacy cross-organization assignments no longer grant lesson access', async () => {
  assign('learner', 'publisher'); mocks.records.set('organizations/publisher', { name: 'Publisher' });
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, orgId: 'publisher', learnerVisibility: 'organization' });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [] });
  expect(mocks.records.get('users/learner')).toEqual({ accountScope: 'individual', persona: 'student' });
});
test('archived publisher workspaces cannot grant assigned access', async () => {
  assign('learner', 'publisher'); mocks.records.set('organizations/publisher', { archivedAt: 1 });
  const res = response(); await startHandler({ params: { deploymentId: 'lesson' } }, res); expect(res.status).toHaveBeenCalledWith(403);
});

test('suspended publishing tenants hide assigned lessons and reject start', async () => {
  assign('learner', 'publisher'); mocks.records.set('organizations/publisher', {}); mocks.records.set('platformTenantControls/publisher', { status: 'suspended' });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [] });
  const started = response(); await startHandler({ params: { deploymentId: 'lesson' } }, started); expect(started.status).toHaveBeenCalledWith(403);
});

test('same organization assignment remains available to an active learner', async () => {
  assign('learner', 'org');
  mocks.records.get(`lessonAssignments/${assignmentId('lesson', 'learner')}`)!.learnerEmail = 'learner@example.com';
  mocks.records.set('users/learner', { accountScope: 'organization', orgId: 'org' });
  mocks.records.set('organizations/org', {});
  mocks.records.set('organizations/org/memberAccess/learner', { status: 'active', orgId: 'org' });
  mocks.records.set('organizations/org/members/learner', { email: 'learner@example.com', role: 'organization_learner', status: 'active' });
  const res = response(); await libraryHandler({}, res); expect(res.json).toHaveBeenCalledWith({ enrolled: [], discoverable: [expect.objectContaining({ assigned: true })] });
});

 test('library shares a deployment read across enrollment, invitation and assignment', async () => {
  assign();
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'redeemed', learnerUid: 'learner' });
  mocks.records.set('publishedVideoLearnerSessions/session', { sessionId: 'session', deploymentId: 'lesson', learnerId: 'learner' });
  const res = response(); await libraryHandler({}, res);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ enrolled: [expect.objectContaining({ assigned: true, invited: true })] }));
  expect(mocks.reads.filter(path => path === 'publishedVideoDeployments/lesson')).toHaveLength(1);
});

test('opening returns sanitized runtime and saved progress after one assignment validation and billing check', async () => {
  assign();
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, certificationAnswerKey: { q1: 'secret-answer' }, projectSnapshot: { publishing: { certification: { questions: [{ correctAnswer: 'secret-answer' }] } } } });
  mocks.records.set('publishedVideoLearnerSessions/current', { sessionId: 'current', deploymentId: 'lesson', learnerId: 'learner', assignmentId: assignmentId('lesson', 'learner'), evidence: { currentTime: 30, furthestWatchedTime: 45 }, lastActivityAt: 20 });
  const res = response(); await startHandler({ params: { deploymentId: 'lesson' } }, res);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'current', deployment: expect.objectContaining({ id: 'lesson', learnerEvidence: { currentTime: 30, furthestWatchedTime: 45 } }) }));
  const runtime = res.json.mock.calls[0][0].deployment;
  expect(runtime).not.toHaveProperty('ownerUid'); expect(runtime).not.toHaveProperty('projectId'); expect(runtime).not.toHaveProperty('certificationAnswerKey');
  expect(runtime.projectSnapshot.publishing.certification.questions).toEqual([]);
  expect(mocks.records.get('publishedVideoDeployments/lesson')!.certificationAnswerKey.q1).toBe('secret-answer');
  expect(mocks.reads.filter(path => path === `lessonAssignments/${assignmentId('lesson', 'learner')}`)).toHaveLength(1);
  expect(mocks.count).toHaveBeenCalledTimes(1);
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});

test.each([false, true])('billing rejection does not return runtime (existing session=%s)', async existing => {
  assign();
  if (existing) mocks.records.set('publishedVideoLearnerSessions/current', { sessionId: 'current', deploymentId: 'lesson', learnerId: 'learner' });
  mocks.count.mockRejectedValueOnce(new Error('MONTHLY_LEARNER_LIMIT'));
  const res = response(); await startHandler({ params: { deploymentId: 'lesson' } }, res);
  expect(res.status).toHaveBeenCalledWith(409);
  expect(res.json.mock.calls[0][0]).not.toHaveProperty('deployment');
});

test('personal library excludes open catalog entries but retains invited and assigned lessons', async () => {
  mocks.records.set('publishedVideoDeployments/open', { ...lesson, id: 'open', learnerVisibility: 'free_platform' });
  mocks.records.set('publishedVideoInvites/invite', { deploymentId: 'lesson', recipientEmail: 'learner@example.com', status: 'sent', expiresAt: Date.now() + 10000, assignedByName: 'Teacher' });
  const personal = response(); await libraryHandler({ query: { view: 'personal' } }, personal);
  expect(personal.json.mock.calls[0][0].discoverable.map((row: any) => row.deploymentId)).toEqual(['lesson']);
  expect(personal.json.mock.calls[0][0].discoverable[0].assignedByName).toBe('Teacher');
  const all = response(); await libraryHandler({}, all);
  expect(all.json.mock.calls[0][0].discoverable).toHaveLength(2);
});


test('private learner examples open without consuming publisher billing and stay scoped to the recipient', async () => {
  mocks.records.set('users/learner', { accountRole: 'individual_learner', persona: 'student', onboardingCompleted: true });
  mocks.records.set('publishedVideoDeployments/lesson', { ...lesson, exampleLearnerUid: 'learner', learnerVisibility: 'invite_only' });
  mocks.records.set(`lessonAssignments/${assignmentId('lesson', 'learner')}`, { learnerUid: 'learner', deploymentId: 'lesson', status: 'active', exampleLesson: true });
  const library = response(); await libraryHandler({}, library);
  expect(library.json.mock.calls[0][0].discoverable).toEqual([expect.objectContaining({ deploymentId: 'lesson', assigned: true })]);
  const opened = response(); await startHandler({ params: { deploymentId: 'lesson' } }, opened);
  expect(opened.status).toHaveBeenCalledWith(201);
  expect(mocks.create).toHaveBeenCalledTimes(1);
  expect(mocks.count).not.toHaveBeenCalled();
  expect(opened.json.mock.calls[0][0].deployment).not.toHaveProperty('exampleLearnerUid');
  mocks.records.get('publishedVideoDeployments/lesson')!.exampleLearnerUid = 'other';
  const denied = response(); await startHandler({ params: { deploymentId: 'lesson' } }, denied);
  expect(denied.status).toHaveBeenCalledWith(403);
});
