import { beforeEach, expect, test, vi } from 'vitest';
const state = vi.hoisted(() => ({ records: new Map<string, any[]>(), queries: [] as any[] }));
vi.mock('../firebaseRuntime', () => {
  const query = (name: string, group = false): any => {
    const current = { name, group, fields: [] as string[], filters: [] as any[], count: Infinity,
      select(...fields: string[]) { this.fields = fields; return this; },
      where(field: string, _op: string, value: any) { this.filters.push([field, value]); return this; },
      orderBy() { return this; }, limit(count: number) { this.count = count; return this; },
      async get() { state.queries.push(this); return { docs: (state.records.get(name) || []).filter(data => this.filters.every(([field, value]) => data[field] === value)).slice(0, this.count).map(data => ({ id: data.id, data: () => data, ref: { parent: { parent: { id: data.parentOrg || '' } } } })) }; },
    }; return current;
  };
  return { adminFirestore: { collection: (name: string) => query(name), collectionGroup: (name: string) => query(name, true) } };
});
import { platformUserDirectory, platformActiveInvitations } from '../platformUserDirectory';
beforeEach(() => { state.records.clear(); state.queries = []; });
test('initial directory reads only projected user profiles and organization names', async () => {
  state.records.set('users', [{ id: 'user', email: 'user@example.test', accessStatus: 'suspended', creditTransactions: ['private'], customSettings: 'secret' }]);
  state.records.set('organizations', [{ id: 'org', name: 'Workspace', ltiConfig: { secret: 'private' } }]);
  const result = await platformUserDirectory();
  expect(state.queries.map(query => query.name).sort()).toEqual(['organizations', 'users']);
  expect(state.queries.find(query => query.name === 'users').fields).not.toContain('creditTransactions');
  expect(state.queries.find(query => query.name === 'organizations').fields).toEqual(['name']);
  expect(result.users[0]).toMatchObject({ uid: 'user', status: 'suspended', accountScope: 'individual' });
  expect(result.organizations).toEqual([{ id: 'org', name: 'Workspace' }]);
  expect(JSON.stringify(result)).not.toMatch(/private|secret/);
});
test('invitation lists preserve recipient, scope and expiry semantics without tokens or codes', async () => {
  state.records.set('organizations', [{ id: 'org', name: 'Workspace' }]);
  state.records.set('members', [{ id: 'member', parentOrg: 'org', status: 'invited', email: 'member@example.test', role: 'organization_creator', invitationToken: 'secret', invitedAt: 10 }, { id: 'active', status: 'active' }]);
  state.records.set('publishedVideoInvites', [
    { id: 'live', status: 'sent', orgId: 'org', recipientEmail: 'learner@example.test', expiresAt: Date.now() + 60000, tokenHash: 'secret', createdAt: 20 },
    { id: 'expired', status: 'sent', expiresAt: 1 }, { id: 'revoked', status: 'revoked', expiresAt: Date.now() + 60000 },
  ]);
  const result = await platformActiveInvitations();
  expect(result.map(invite => invite.id)).toEqual(['live', 'member']);
  expect(result[0]).toMatchObject({ type: 'lesson', organizationName: 'Workspace' });
  expect(result[1]).toMatchObject({ type: 'organization', organizationName: 'Workspace', role: 'organization_creator' });
  expect(JSON.stringify(result)).not.toContain('secret');
  expect(state.queries.find(query => query.name === 'members').fields).not.toContain('invitationToken');
  expect(state.queries.map(query => query.name).sort()).toEqual(['members', 'organizations', 'publishedVideoInvites']);
});
test('existing 500-user and 200-organization limits remain bounded', async () => {
  state.records.set('users', Array.from({ length: 501 }, (_, i) => ({ id: String(i) })));
  state.records.set('organizations', Array.from({ length: 201 }, (_, i) => ({ id: String(i) })));
  const result = await platformUserDirectory();
  expect(result.users).toHaveLength(500); expect(result.organizations).toHaveLength(200);
});

test('invitation history includes accepted, expired and revoked records', async () => {
  state.records.set('members', [
    {id: 'accepted', parentOrg: 'org', status: 'active', acceptedByUid: 'member'},
    {id: 'plain-member', parentOrg: 'org', status: 'active'},
  ]);
  state.records.set('publishedVideoInvites', [
    {id: 'expired', status: 'sent', expiresAt: 1},
    {id: 'removed', status: 'revoked'},
  ]);
  expect((await platformActiveInvitations(true)).map(item => [item.id, item.status])).toEqual([
    ['accepted', 'accepted'], ['expired', 'expired'], ['removed', 'revoked'],
  ]);
});
