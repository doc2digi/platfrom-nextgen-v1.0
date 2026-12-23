import type { Express } from 'express';
import { beforeEach, expect, test, vi } from 'vitest';
import { defaultCodingPreferences } from '../../../../domain/src/coding/preferences';

const state = vi.hoisted(() => ({ updates: [] as object[], profile: {} as Record<string, unknown> }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({
  adminFirestore: {
    collection: () => ({ doc: (id: string) => ({ id }) }),
    runTransaction: async (run: (tx: any) => Promise<unknown>) => run({
      get: async () => ({ exists: true, data: () => state.profile }),
      update: (_ref: unknown, data: object) => state.updates.push(data),
    }),
  },
}));
import { registerAccountRoutes } from '../accountRoutes';

const routes = new Map<string, (req: unknown, res: unknown) => Promise<void>>();
registerAccountRoutes({ use: vi.fn(), post: (path: string, route: (req: unknown, res: unknown) => Promise<void>) => routes.set(path, route) } as unknown as Express);

async function save(body: object) {
  const response = { code: 200, status(code: number) { this.code = code; return this; }, json: vi.fn() };
  await routes.get('/api/account/coding-preferences')!({ user: { uid: 'learner', role: 'organization_learner' }, body }, response);
  return response;
}
beforeEach(() => { state.updates = []; state.profile = {}; });


test('saves the all-ages journey without changing the learner school class',async()=>{
 state.profile={learnerClassLevel:9};
 expect((await save(defaultCodingPreferences)).code).toBe(200);
 expect(state.updates[0]).toEqual({codingPreferences:defaultCodingPreferences});
});
test('rejects old placement fields and invalid journey settings',async()=>{
 for (const change of [{version:2},{classLevel:6},{board:'CBSE'},{level:'Expert'},{language:'xx'},{mode:'locked'}]) expect((await save({...defaultCodingPreferences,...change})).code).toBe(400);
 expect(state.updates).toHaveLength(0);
});
