import { beforeEach, expect, test, vi } from 'vitest';
import type { Express } from 'express';
const mocks = vi.hoisted(() => ({records:[] as any[]}));
vi.mock('../firebaseRuntime', () => {
  const collection = (_name:string, filters:any[] = []):any => ({
    where:(field:string, _op:string, value:any) => collection(_name, [...filters,[field,value]]),
    limit:() => collection(_name, filters), orderBy:() => collection(_name,filters), startAfter:() => collection(_name,filters),
    doc:(id:string) => ({id}),
    get:async () => ({docs:mocks.records.filter(record => filters.every(([field,value]) => record[field] === value)).map(record => ({id:record.sessionId, data:() => record}))}),
  });
  return {adminFirestore:{collection, getAll:async () => []}};
});
vi.mock('../rbacMiddleware', () => ({authenticateServerUser:vi.fn(), requireRole:(...roles:string[]) => Object.assign(vi.fn(),{roles})}));
vi.mock('../organizationAccess', () => ({resolveActiveOrganizationMembership:vi.fn()}));
import { registerRbacAndSessionRoutes } from '../rbacRoutes';
const handlers = new Map<string, any[]>();
const response = () => ({status:vi.fn().mockReturnThis(), json:vi.fn().mockReturnThis()});
beforeEach(() => {
  handlers.clear();
  mocks.records = [
    {sessionId:'own', creatorId:'creator', orgId:'org', projectId:'p', learnerId:'one'},
    {sessionId:'colleague', creatorId:'other', orgId:'org', projectId:'p2', learnerId:'two'},
    {sessionId:'outside', creatorId:'other', orgId:'elsewhere', projectId:'p3', learnerId:'three'},
  ];
  registerRbacAndSessionRoutes({use:vi.fn(), get:(path:string,...args:any[]) => handlers.set(path,args), post:vi.fn()} as unknown as Express);
});
for (const path of ['/api/analytics/creator-sessions','/api/analytics/interaction-events']) {
  test(`${path}: organization creators see only their own lessons`, async () => {
    const res = response();
    await handlers.get(path)!.at(-1)({user:{uid:'creator', role:'organization_creator', orgId:'org'}, query:{}},res);
    const data = res.json.mock.calls[0][0];
    expect((data.sessions || data.events).map((item:any) => item.creatorId)).toEqual(['creator']);
  });
  test(`${path}: organization admins see their organization and platform admins see all`, async () => {
    for (const [role, count] of [['organization_admin',2], ['platform_admin',3]] as const) {
      const res = response();
      await handlers.get(path)!.at(-1)({user:{uid:'admin', role, orgId:'org'}, query:{}},res);
      const data = res.json.mock.calls[0][0];
      expect(data.sessions || data.events).toHaveLength(count);
    }
  });
  test(`${path}: organization roles without membership cannot read reports`, async () => {
    const res = response();
    await handlers.get(path)!.at(-1)({user:{uid:'creator', role:'organization_creator'},query:{}},res);
    expect(res.status).toHaveBeenCalledWith(403);
  });
}
test('support roles cannot request private interaction answers', () => {
  expect(handlers.get('/api/analytics/interaction-events')![0].roles).not.toContain('organization_support');
});
