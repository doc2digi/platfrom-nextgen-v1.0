import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
import { createTestProject } from '../../../../legacy-shared/src/test/fixtures/projectFixtures';

const state = vi.hoisted(() => ({ actor: vi.fn(), queries: [] as any[], records: new Map<string, any[]>() }));
vi.mock('../exampleLessons', async importOriginal => ({ ...await importOriginal<typeof import('../exampleLessons')>(), provisionExampleLessons: vi.fn() }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: async (req: any, res: any, next: () => unknown) => {
  try { req.user = await state.actor(); } catch { return res.status(401).json({}); }
  return next();
} }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: { collection: (name: string) => {
  const query = { name, filters: [] as any[], fields: [] as string[],
    where(field: string, _op: string, value: string) { return { ...this, filters: [...this.filters, [field, value]] }; },
    select(...fields: string[]) { return { ...this, fields }; },
    async get() { state.queries.push(this); return { docs: (state.records.get(name) || []).filter(record =>
      this.filters.every(([field, value]) => field.split('.').reduce((object: any, key: string) => object?.[key], record) === value))
      .map(record => ({ id: record.id, data: () => record })) }; },
  }; return query;
} } }));
import { registerProjectLibraryRoutes } from '../projectLibraryRoutes';
let handler: any;
const response = () => ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() });
beforeEach(() => {
  vi.clearAllMocks(); state.queries = []; state.records.clear();
  state.actor.mockResolvedValue({ uid: 'creator', role: 'individual_creator' });
  registerProjectLibraryRoutes({ get: (_path: string, auth: any, fn: any) => {
    handler = (req: any, res: any) => auth(req, res, () => fn(req, res));
  } } as unknown as Express);
});
test('organization members receive only their organization and platform templates', async () => {
  state.actor.mockResolvedValue({ uid: 'creator', role: 'organization_creator', orgId: 'school' });
  const project = createTestProject();
  state.records.set('projectTemplates', [
    { ...project, id: 'platform', templateMeta: { visibility: 'platform' } },
    { ...project, id: 'school', templateMeta: { visibility: 'organization', orgId: 'school' } },
    { ...project, id: 'other', templateMeta: { visibility: 'organization', orgId: 'other' } },
  ]);
  const res = response(); await handler({ query: { orgId: 'other' } }, res);
  expect(res.json.mock.calls[0][0].templates.map((item: { id: string }) => item.id)).toEqual(['platform', 'school']);
});
test('scopes projects to the authenticated owner and sends accurate summaries without lesson content', async () => {
  const project = createTestProject({ creatorId: 'creator' });
  state.records.set('projects', [project, { ...project, id: 'other', creatorId: 'other' }]);
  state.records.set('projectTemplates', [{ ...project, id: 'template', templateMeta: { visibility: 'platform', audience: 'creator' } }]);
  const res = response(); await handler({ query: { uid: 'other' } }, res);
  const data = res.json.mock.calls[0][0];
  expect(data.projects).toHaveLength(1);
  expect(data.projects[0]).toMatchObject({ id: project.id, interactionCount: project.interactions.length, bookmarkCount: project.bookmarks.length });
  for (const item of [...data.projects, ...data.templates]) {
    expect(item).not.toHaveProperty('interactions'); expect(item).not.toHaveProperty('transcript');
    expect(item).not.toHaveProperty('publishing'); expect(item).not.toHaveProperty('notes');
  }
  expect(state.queries[0].fields).not.toContain('publishing');
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
});
test('unauthenticated requests do not read project or template data', async () => {
  state.actor.mockRejectedValue(new Error('UNAUTHORIZED'));
  const res = response(); await handler({}, res);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(state.queries).toEqual([]);
});
