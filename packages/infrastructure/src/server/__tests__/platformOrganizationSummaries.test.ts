import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ docs: [] as any[], reads: [] as string[], fields: [] as string[], limit: 0, getAll: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {
  collection: (name: string) => {
    state.reads.push(name);
    if (name === 'platformTenantControls') return { doc: (id: string) => ({ id, path: `${name}/${id}` }) };
    if (name !== 'organizations') throw new Error(`Unexpected collection: ${name}`);
    const query = { orderBy: vi.fn().mockReturnThis(), limit(count: number) { state.limit = count; return this; },
      select(...fields: string[]) { state.fields = fields; return this; },
      get: async () => ({ docs: state.docs.slice(0, state.limit).map(data => ({ id: data.id, data: () => data })) }),
    }; return query;
  }, getAll: state.getAll,
} }));
import { platformOrganizationSummaries } from '../platformOrganizationSummaries';
beforeEach(() => {
  state.docs = []; state.reads = []; state.fields = []; state.limit = 0;
  state.getAll.mockReset().mockImplementation(async (...args: any[]) => args.filter(arg => arg.path).map(ref => ({ id: ref.id, data: () => undefined })));
});
test('reads only organization metadata and matching control fields; integration secrets never leave the endpoint', async () => {
  state.docs = [{ id: 'one', name: 'One', type: 'corporate', createdAt: 100, adminEmail: 'admin@example.test', ltiConfig: { enabled: true, issuerUrl: 'issuer', keysetUrl: 'keys', clientSecret: 'secret' }, webhookConfig: { enabled: true, webhookUrl: 'private-endpoint', secret: 'secret' } }];
  state.getAll.mockResolvedValue([{ id: 'one', data: () => ({ status: 'suspended', seatLimit: 20, creditBalance: 12, creditTransactions: ['private ledger'] }) }]);
  const result = await platformOrganizationSummaries();
  expect(result[0]).toMatchObject({ id: 'one', integrations: { ltiConfigured: true, webhookConfigured: true }, control: { status: 'suspended', seatLimit: 20, creditBalance: 12 } });
  expect(JSON.stringify(result)).not.toMatch(/secret|private-endpoint|private ledger/);
  expect(state.reads).toEqual(['organizations', 'platformTenantControls']);
  expect(state.fields).not.toContain('ltiConfig.clientSecret');
  expect(state.getAll).toHaveBeenCalledWith({ id: 'one', path: 'platformTenantControls/one' }, { fieldMask: ['status', 'seatLimit', 'creditBalance', 'creditsGranted', 'creditsConsumed', 'updatedAt'] });
});
test('missing controls retain the existing active/unlimited/default credit semantics', async () => {
  state.docs = [{ id: 'one', type: 'unknown' }];
  const [result] = await platformOrganizationSummaries();
  expect(result).toMatchObject({ type: 'individual', integrations: { ltiConfigured: false, webhookConfigured: false }, control: { status: 'active', seatLimit: null, creditBalance: 0 } });
});
test('empty catalogs do not query tenant controls and the existing 200-record limit is retained', async () => {
  expect(await platformOrganizationSummaries()).toEqual([]); expect(state.getAll).not.toHaveBeenCalled();
  state.docs = Array.from({ length: 205 }, (_, i) => ({ id: String(i) }));
  expect(await platformOrganizationSummaries()).toHaveLength(200);
  expect(state.getAll.mock.calls.map(call => call.length)).toEqual([101, 101]);
});
