import { beforeEach, expect, test, vi } from 'vitest';

const state = vi.hoisted(() => ({ records: new Map<string, any>() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').at(-1)!, exists: state.records.has(path), data: () => state.records.get(path) });
  const collection = (name: string, filters: Array<[string, any]> = []): any => ({
    doc: (id: string) => ({ path: `${name}/${id}`, get: async () => snapshot(`${name}/${id}`) }),
    where: (field: string, _operator: string, value: any) => collection(name, [...filters, [field, value]]),
    select: () => collection(name, filters),
    get: async () => ({ docs: [...state.records.keys()].filter(path => path.startsWith(`${name}/`) && filters.every(([field, value]) => state.records.get(path)[field] === value)).map(snapshot) }),
  });
  return { adminFirestore: { collection, runTransaction: async (callback: any) => {
    const writes: Array<() => void> = [];
    await callback({
      get: async (ref: any) => ref.path ? snapshot(ref.path) : ref.get(),
      create: (ref: any, data: any) => writes.push(() => { if (state.records.has(ref.path)) throw new Error('already exists'); state.records.set(ref.path, structuredClone(data)); }),
      update: (ref: any, data: any) => writes.push(() => state.records.set(ref.path, { ...state.records.get(ref.path), ...data })),
    });
    writes.forEach(write => write());
  } } };
});

import { exampleCopyId, provisionExampleLessons, publishedExampleForProject } from '../exampleLessons';
import { assignmentId, hasDirectLessonAssignment } from '../lessonAssignments';
const creatorExample = { creatorId: 'admin', title: 'Creator example', description: '', videoUrl: 'video.mp4', videoType: 'direct', duration: 60, interactions: [], bookmarks: [], folderId: 'admin-folder', templateMeta: { audience: 'creator', visibility: 'platform', sourceProjectId: 'source' } };
beforeEach(() => {
  state.records.clear();
  state.records.set('users/admin', { accountRole: 'platform_admin' });
  state.records.set('users/new', { accountRole: 'individual_creator', persona: 'educator', onboardingCompleted: true, exampleLessonsProvisioning: 'pending' });
  state.records.set('projectTemplates/creator', structuredClone(creatorExample));
  state.records.set('projectTemplates/learner', { ...creatorExample, title: 'Learner example', templateMeta: { audience: 'learner', visibility: 'platform', deploymentId: 'published', sourceProjectId: 'source' } });
  state.records.set('publishedVideoDeployments/published', { id: 'published', projectId: 'source', ownerUid: 'admin', status: 'published', learnerVisibility: 'free_platform', orgId: 'admin-org', demo: { enabled: true }, createdAt: 1, manifest: { project: { title: 'Learner example' } }, projectSnapshot: { title: 'Learner example' }, certificationAnswerKey: { private: true } });
});

test('new creators receive independent editable copies of creator examples only, once', async () => {
  await provisionExampleLessons('new');
  const path = `projects/${exampleCopyId('new', 'creator')}`;
  const copy = state.records.get(path);
  expect(copy).toMatchObject({ creatorId: 'new', title: 'Creator example', interactions: [] });
  expect(copy).not.toHaveProperty('templateMeta');
  expect(copy).not.toHaveProperty('folderId');
  expect(state.records.has(`projects/${exampleCopyId('new', 'learner')}`)).toBe(false);
  copy.title = 'My edit';
  await provisionExampleLessons('new');
  expect(state.records.get(path).title).toBe('My edit');
  expect(state.records.get('projectTemplates/creator').title).toBe('Creator example');
});

test.each(['individual_learner', 'organization_learner'])('new %s receives a private playable copy and scoped access', async accountRole => {
  state.records.set('users/new', { accountRole, persona: 'student', onboardingCompleted: true, exampleLessonsProvisioning: 'pending' });
  await provisionExampleLessons('new');
  const id = exampleCopyId('new', 'learner');
  const deployment = state.records.get(`publishedVideoDeployments/${id}`);
  expect(deployment).toMatchObject({ ownerUid: 'admin', exampleLearnerUid: 'new', learnerVisibility: 'invite_only', certificationAnswerKey: { private: true } });
  expect(deployment).not.toHaveProperty('demo'); expect(deployment).not.toHaveProperty('orgId');
  expect(state.records.get(`lessonAssignments/${assignmentId(id, 'new')}`)).toMatchObject({ exampleLesson: true, learnerUid: 'new' });
  expect(await hasDirectLessonAssignment('new', id)).toBe(true);
  expect(await hasDirectLessonAssignment('other', id)).toBe(false);
  expect([...state.records.keys()].filter(path => path.startsWith('projects/'))).toEqual([]);
  state.records.get('publishedVideoDeployments/published').projectSnapshot.title = 'Changed original';
  expect(deployment.projectSnapshot.title).toBe('Learner example');
});

test('existing accounts and incomplete onboarding do not receive copies', async () => {
  state.records.set('users/existing', { accountRole: 'individual_creator', onboardingCompleted: true });
  state.records.get('users/new').onboardingCompleted = false;
  await provisionExampleLessons('existing'); await provisionExampleLessons('new');
  expect([...state.records.keys()].filter(path => path.startsWith('projects/'))).toEqual([]);
  expect(state.records.get('users/new').exampleLessonsProvisioning).toBe('pending');
});

test('the catalog provisions current examples for existing learners and preserves existing copies', async () => {
  state.records.set('users/existing', { accountRole: 'individual_learner', onboardingCompleted: true, exampleLessonsProvisioning: 'complete' });
  const refresh = { refreshLearnerExamples: true };
  const id = exampleCopyId('existing', 'learner');
  expect(await provisionExampleLessons('existing', refresh)).toEqual(new Set([id]));
  expect(await hasDirectLessonAssignment('existing', id)).toBe(true);
  const copy = state.records.get(`publishedVideoDeployments/${id}`);
  expect(await provisionExampleLessons('existing', refresh)).toEqual(new Set([id]));
  expect(state.records.get(`publishedVideoDeployments/${id}`)).toBe(copy);
  state.records.delete('projectTemplates/learner');
  expect(await provisionExampleLessons('existing', refresh)).toEqual(new Set());
  expect(state.records.get(`publishedVideoDeployments/${id}`)).toBe(copy);
});

test('non-platform content and organization-only examples are excluded', async () => {
  state.records.get('projectTemplates/creator').templateMeta.visibility = 'organization';
  state.records.set('users/creator', { accountRole: 'individual_creator' });
  state.records.set('projectTemplates/untrusted', { ...creatorExample, creatorId: 'creator' });
  await provisionExampleLessons('new');
  expect([...state.records.keys()].filter(path => path.startsWith('projects/'))).toEqual([]);
});

test('learner set requires a published platform-admin lesson', async () => {
  expect(await publishedExampleForProject('source')).toBe('published');
  state.records.get('publishedVideoDeployments/published').status = 'archived';
  await expect(publishedExampleForProject('source')).rejects.toThrow('Publish this lesson');
  state.records.get('publishedVideoDeployments/published').status = 'published';
  state.records.get('users/admin').accountRole = 'individual_creator';
  await expect(publishedExampleForProject('source')).rejects.toThrow('platform admin');
});

test('deleting a creator copy does not recreate it on the next login', async () => {
  await provisionExampleLessons('new');
  const path = `projects/${exampleCopyId('new', 'creator')}`;
  state.records.delete(path); await provisionExampleLessons('new');
  expect(state.records.has(path)).toBe(false);
});
