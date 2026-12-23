import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const state = vi.hoisted(() => ({ records: new Map<string, any>(), queries: [] as any[], user: vi.fn(), suspended: false }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: () => vi.fn() }));
vi.mock('../accountStatus', () => ({ assertTenantActive: async () => { if (state.suspended) throw Object.assign(new Error('TENANT_SUSPENDED'), { status: 403 }); } }));
vi.mock('../firebaseRuntime', () => {
  const project = (data: any, fields?: string[]) => {
    if (!data || !fields) return data;
    const output: any = {};
    for (const field of fields) {
      const parts = field.split('.'); let value = data;
      for (const part of parts) value = value?.[part];
      if (value === undefined) continue;
      let target = output;
      for (const part of parts.slice(0, -1)) target = target[part] ||= {};
      target[parts.at(-1)!] = value;
    }
    return output;
  };
  const snapshot = (path: string, fields?: string[]) => ({ id: path.split('/').at(-1)!, exists: state.records.has(path), data: () => project(state.records.get(path), fields) });
  const collection = (path: string, filters: any[] = [], fields?: string[], after = '', limit = Infinity): any => ({
    doc: (id: string) => ({ path: `${path}/${id}`, get: async () => snapshot(`${path}/${id}`) }),
    where: (field: string, op: string, value: any) => collection(path, [...filters, [field, op, value]], fields, after, limit),
    select: (...fields: string[]) => collection(path, filters, fields, after, limit),
    orderBy: () => collection(path, filters, fields, after, limit),
    startAfter: (id: string) => collection(path, filters, fields, id, limit),
    limit: (value: number) => collection(path, filters, fields, after, value),
    get: async () => {
      state.queries.push({ path, filters, fields, after, limit });
      return { docs: [...state.records].filter(([key, data]) => key.startsWith(`${path}/`) && key.split('/').length === 2 && key.split('/')[1] > after && filters.every(([field, op, value]) => op === 'in' ? value.includes(data[field]) : data[field] === value)).sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b))).slice(0, limit).map(([key]) => snapshot(key, fields)) };
    },
  });
  return { adminFirestore: { collection, getAll: async (...args: any[]) => {
    const fields = args.at(-1)?.fieldMask;
    return args.filter(arg => arg.path).map(arg => snapshot(arg.path, fields));
  } }, adminAuth: { getUser: state.user } };
});
import { registerAssessmentReportingRoutes } from '../assessmentReportingRoutes';
let routes: Map<string, any>;
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() });
beforeEach(() => {
  vi.clearAllMocks(); state.records.clear(); state.queries = []; state.suspended = false;
  state.user.mockResolvedValue({ displayName: 'Legacy learner', email: 'legacy@example.com' });
  routes = new Map(); registerAssessmentReportingRoutes({ get: (path: string, ...handlers: any[]) => routes.set(path, handlers.at(-1)) } as unknown as Express);
});
function lesson(id: string, ownerUid = 'creator', orgId: string | null = 'org') {
  state.records.set(`publishedVideoDeployments/${id}`, { ownerUid, orgId, manifest: { project: { title: id } }, projectSnapshot: { transcript: ['large content'] } });
}
function attempt(id: string, deploymentId: string, extra = {}) {
  state.records.set(`certificationAssessmentAttempts/${id}`, { deploymentId, learnerId: 'learner', startedAt: 1, submittedAt: 2, score: 80, passed: true, questionResults: [{ questionId: 'q', response: 'secret', correct: true }], responses: { q: 'secret' }, ...extra });
}
async function read(role = 'organization_admin', query = {}, path = '/api/admin/assessment-summaries', params = {}) {
  const res = response(); await routes.get(path)({ user: { uid: 'creator', role, orgId: 'org' }, query, params }, res); return res;
}

test('projects minimal fields, preserves legacy attempts and never joins learner identities for the list', async () => {
  lesson('own'); attempt('a', 'own');
  const res = await read(); const page = res.json.mock.calls[0][0];
  expect(page.attempts).toHaveLength(1);
  expect(page.attempts[0]).not.toHaveProperty('questionResults'); expect(page.attempts[0]).not.toHaveProperty('responses');
  expect(state.user).not.toHaveBeenCalled();
  expect(state.queries.find(query => query.path === 'publishedVideoDeployments').fields).not.toContain('projectSnapshot');
  expect(state.queries.find(query => query.path === 'certificationAssessmentAttempts').fields).not.toContain('questionResults');
});

test('pagination merges multiple lesson groups without gaps or duplicates', async () => {
  for (let i = 0; i < 12; i++) lesson(`lesson-${i}`);
  for (let i = 0; i < 75; i++) attempt(`a-${String(i).padStart(3, '0')}`, `lesson-${i % 12}`);
  const first = (await read()).json.mock.calls[0][0];
  const second = (await read('organization_admin', { cursor: first.nextCursor })).json.mock.calls[0][0];
  expect(first.attempts).toHaveLength(50); expect(second.attempts).toHaveLength(25); expect(second.nextCursor).toBeNull();
  expect(new Set([...first.attempts, ...second.attempts].map(item => item.attemptId)).size).toBe(75);
  expect(state.queries.filter(query => query.path === 'certificationAssessmentAttempts')).toHaveLength(4);
});

test('organization creators cannot read colleague or cross-tenant records, even with forged attempt org fields', async () => {
  lesson('own'); lesson('colleague', 'other'); lesson('outside', 'creator', 'other-org');
  attempt('a', 'own'); attempt('b', 'colleague'); attempt('c', 'outside', { orgId: 'org' });
  const page = (await read('organization_creator')).json.mock.calls[0][0];
  expect(page.attempts.map(item => item.attemptId)).toEqual(['a']);
  const denied = await read('organization_creator', {}, '/api/admin/assessment-attempts/:attemptId', { attemptId: 'c' });
  expect(denied.status).toHaveBeenCalledWith(403);
});

test('details authorize against the deployment and resolve answers and legacy display fields on expansion', async () => {
  lesson('own'); attempt('a', 'own');
  const res = await read('organization_admin', {}, '/api/admin/assessment-attempts/:attemptId', { attemptId: 'a' });
  expect(res.json).toHaveBeenCalledWith({ attempt: expect.objectContaining({ learnerName: 'Legacy learner', questionResults: [expect.objectContaining({ response: 'secret' })] }) });
  expect(state.user).toHaveBeenCalledOnce();
});

test('invalid cursors and suspended tenants fail without querying attempts', async () => {
  expect((await read('organization_admin', { cursor: 'invalid' })).status).toHaveBeenCalledWith(400);
  state.suspended = true;
  expect((await read()).status).toHaveBeenCalledWith(403);
  expect(state.queries).toEqual([]);
});

test('roles without reporting permission cannot request summaries or details', async () => {
  for (const role of ['individual_learner', 'organization_learner', 'organization_support', 'platform_support']) expect((await read(role)).status).toHaveBeenCalledWith(403);
  expect(state.queries).toEqual([]);
});
