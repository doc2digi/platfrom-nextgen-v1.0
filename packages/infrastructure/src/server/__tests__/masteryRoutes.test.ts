import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({ records: new Map<string, any>() }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => {
  const snapshot = (path: string) => ({ id: path.split('/').pop(), data: () => mocks.records.get(path) });
  const collection = (path: string, filters: any[] = []): any => ({ select() { return this; }, doc: (id: string) => ({ path: `${path}/${id}`, get: async () => snapshot(`${path}/${id}`) }), where: (field: string, _op: string, value: any) => collection(path, [...filters, [field, value]]), get: async () => ({ docs: [...mocks.records].filter(([key, data]) => key.startsWith(`${path}/`) && filters.every(([field, value]) => data[field] === value)).map(([key]) => snapshot(key)) }) });
  return { adminFirestore: { collection, getAll: async (...args: any[]) => args.filter(arg => arg.path).map(arg => snapshot(arg.path)) } };
});
import { registerMasteryRoutes } from '../masteryRoutes';
let handler: any;
const response = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis() });
const payload = { id: 'check', type: 'multiple-choice', conceptTags: ['Fractions'], difficulty: 'advanced', options: [{ id: 'right', isCorrect: true }, { id: 'wrong', isCorrect: false }] };
const evidence = (correct = true, questionId = 'base') => ({ interactionAttempts: { check: { completed: true, completedAt: 100, correct: true, response: { adaptivePractice: { attempts: [{ questionId, answer: { selectedOptionIds: [correct ? 'right' : 'wrong'] }, hintUsed: false }] } } } } });
beforeEach(() => {
  mocks.records.clear();
  mocks.records.set('publishedVideoDeployments/lesson', { ownerUid: 'creator', manifest: { project: { title: 'Fractions lesson' }, interactions: [{ id: 'check', payload }] } });
  mocks.records.set('publishedVideoLearnerSessions/session', { learnerId: 'learner', projectId: 'project', deploymentId: 'lesson', evidence: evidence() });
  registerMasteryRoutes({ get: (_path: string, ...handlers: any[]) => { handler = handlers.at(-1); } } as unknown as Express);
});
const read = async (uid = 'learner', role = 'individual_learner', orgId?: string) => { const res = response(); await handler({ user: { uid, role, orgId } }, res); return res.json.mock.calls[0][0]; };
test('mastery is scoped to the authenticated learner', async () => { expect((await read()).lessons[0].concepts[0].concept).toBe('fractions'); expect((await read('other')).lessons).toEqual([]); });
test('server grades stored answers instead of accepting claimed correctness', async () => { mocks.records.get('publishedVideoLearnerSessions/session').evidence = evidence(false); expect((await read()).lessons[0].concepts[0].correct).toBe(0); });
test('duplicate completions do not multiply evidence; latest checkpoint replaces earlier record', async () => { mocks.records.set('publishedVideoLearnerSessions/again', { ...mocks.records.get('publishedVideoLearnerSessions/session'), evidence: evidence() }); expect((await read()).lessons[0].concepts[0].attempts).toBe(1); });
test('unknown branches, missing answers and cross-organization sessions do not count', async () => {
  mocks.records.get('publishedVideoLearnerSessions/session').evidence = evidence(true, 'invented'); expect((await read()).lessons[0].concepts).toEqual([]);
  mocks.records.get('publishedVideoLearnerSessions/session').orgId = 'other'; expect((await read('learner', 'organization_learner', 'org')).lessons).toEqual([]);
});

test('versions of the same project keep separate mastery for the same checkpoint and concept', async () => {
  const publication = mocks.records.get('publishedVideoDeployments/lesson');
  mocks.records.set('publishedVideoDeployments/lesson-v2', {...publication, manifest: {...publication.manifest, project: {title: 'Fractions lesson', versionLabel: '2'}}});
  mocks.records.set('publishedVideoLearnerSessions/session-v2', {...mocks.records.get('publishedVideoLearnerSessions/session'), deploymentId: 'lesson-v2', evidence: evidence(false)});
  const {lessons} = await read();
  expect(lessons.map((lesson: any) => [lesson.deploymentId, lesson.concepts[0].attempts, lesson.concepts[0].correct])).toEqual([
    ['lesson', 1, 1], ['lesson-v2', 1, 0],
  ]);
});
