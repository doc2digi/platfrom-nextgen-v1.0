import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ demos: [] as any[], project: undefined as any, deployment: undefined as any }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: { collection: (name: string) => {
  const query: any = { where: () => query, limit: () => query, get: async () => ({docs:state.demos}) };
  return name === 'platformDemoLessons' ? query : { doc: () => ({ get: async () => ({ data: () => state.project }) }) };
} } }));
vi.mock('../learnerLibraryRoutes', () => ({ accessibleDeployment: async () => state.deployment }));
vi.mock('../aiProtection', () => ({ AIProtectionError: class extends Error { constructor(message: string, public status: number) { super(message); } } }));
import { aiLessonContext } from '../aiLessonContext';
beforeEach(() => { state.demos=[]; state.project=undefined; state.deployment=undefined; });
test('public demo lessons cannot obtain live AI context even for signed-in users', async () => {
  state.demos=[{}];
  await expect(aiLessonContext({uid:'u'}, {deploymentId:'demo'})).rejects.toMatchObject({status:403});
});
test('saved project context ignores browser overrides and requires ownership', async () => {
  state.project={creatorId:'u',transcript:[{text:'Saved authoritative context'}],title:'Saved title'};
  const lesson = await aiLessonContext({uid:'u'}, {projectId:'p',transcript:[{text:'Forged'}]});
  expect(lesson.transcript).toEqual(state.project.transcript);
  await expect(aiLessonContext({uid:'other'}, {projectId:'p'})).rejects.toMatchObject({status:403});
  await expect(aiLessonContext({uid:'u'}, {transcript:[]})).rejects.toMatchObject({status:400});
});
test('published context requires access and uses the saved snapshot', async () => {
  await expect(aiLessonContext({uid:'u'}, {deploymentId:'d'})).rejects.toMatchObject({status:403});
  state.deployment={projectSnapshot:{transcript:[{text:'Published context'}]},manifest:{project:{title:'Published title'}}};
  expect(await aiLessonContext({uid:'u'}, {deploymentId:'d'})).toMatchObject({title:'Published title',aiContextId:'deployment:d'});
});

test('publisher funding and required checkpoints come from the accessible deployment', async () => {
  state.deployment = { ownerUid: 'publisher', orgId: 'org', projectSnapshot: {}, manifest: { project: { title: 'Lesson' }, interactions: [{ id: 'check', rule: { required: true } }] } };
  const lesson = await aiLessonContext({ uid: 'learner' }, { deploymentId: 'lesson', aiFundingOwner: { kind: 'individual', id: 'forged' } });
  expect(lesson.aiFundingOwner).toEqual({ kind: 'organization', id: 'org' });
  expect(lesson.aiRequiredInteractionIds).toEqual(['check']);
});
