import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ query: vi.fn(), organization: vi.fn(), allOrganizations: vi.fn(), roster: vi.fn(), where: vi.fn() }));
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {
  collectionGroup: () => ({ where: mocks.where }),
  collection: () => ({ doc: (id: string) => ({ get: () => mocks.organization(id) }), get: mocks.allOrganizations }),
} }));
import { invitationCandidates } from '../invitationDiscovery';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.where.mockReturnValue({ get: mocks.query });
  mocks.query.mockResolvedValue({ docs: [] });
  mocks.organization.mockImplementation(async id => ({ id, exists: true, data: () => ({ name: id }) }));
});

test('accounts without roster matches do not scan organizations', async () => {
  expect(await invitationCandidates('learner@example.com')).toEqual([]);
  expect(mocks.where).toHaveBeenCalledWith('email', '==', 'learner@example.com');
  expect(mocks.organization).not.toHaveBeenCalled();
  expect(mocks.allOrganizations).not.toHaveBeenCalled();
});

test('reads only matching organizations and ignores unrelated members collections', async () => {
  const member = (path: string) => ({ ref: { path } });
  mocks.query.mockResolvedValue({ docs: [member('organizations/a/members/one'), member('organizations/a/members/two'), member('organizations/b/members/three'), member('other/c/members/four')] });
  const result = await invitationCandidates('learner@example.com');
  expect(mocks.organization.mock.calls).toEqual([['a'], ['b']]);
  expect(result.map(value => value.members.docs.length)).toEqual([2, 1]);
  expect(mocks.allOrganizations).not.toHaveBeenCalled();
});

test('uses the previous lookup only when the email index is unavailable', async () => {
  mocks.query.mockRejectedValue({ code: 9 });
  mocks.roster.mockResolvedValue({ docs: [] });
  const organization = { id: 'a', ref: { collection: () => ({ where: () => ({ get: mocks.roster }) }) } };
  mocks.allOrganizations.mockResolvedValue({ docs: [organization] });
  expect(await invitationCandidates('learner@example.com')).toEqual([{ organization, members: { docs: [] } }]);
  expect(mocks.roster).toHaveBeenCalledTimes(1);
});

test('database failures remain actionable instead of hiding pending invitations', async () => {
  mocks.query.mockRejectedValue(new Error('Unavailable'));
  await expect(invitationCandidates('learner@example.com')).rejects.toThrow('Unavailable');
  expect(mocks.allOrganizations).not.toHaveBeenCalled();
});
