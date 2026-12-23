import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, test, expect, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ library: vi.fn(), start: vi.fn(), navigate: vi.fn(), role: 'organization_creator' }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'creator' }, accountAccess: { role: mocks.role } }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ getLearnerLibrary: mocks.library, startLibraryLesson: mocks.start }));
import { MyLearningSection } from '../components/MyLearningSection';
const lesson = { deploymentId: 'invited', title: 'Invited safety lesson', visibility: 'invite_only', durationSeconds: 120, invited: true, invitationPending: false, assignedByName: 'Inviting Teacher' };
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); mocks.role = 'organization_creator';
  mocks.library.mockResolvedValue({ discoverable: [], enrolled: [{ ...lesson, sessionId: 'existing', watchPercent: 50 }] });
  mocks.start.mockResolvedValue({ deploymentId: 'invited', sessionId: 'existing' });
});
test.each([['organization_creator', '/app/org/learn/invited'], ['individual_creator', '/app/learn/invited']])('an %s resumes invited lessons inside its app workspace', async (role, path) => {
  mocks.role = role;
  render(<MyLearningSection />);
  expect(await screen.findByRole('heading', { name: 'Invited safety lesson' })).toBeVisible();
  expect(screen.getByText('Invited by Inviting Teacher')).toBeVisible();
  expect(screen.getByText('50% watched')).toBeVisible();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Continue lesson' }));
  expect(mocks.start).toHaveBeenCalledWith('invited');
  expect(mocks.navigate).toHaveBeenCalledWith(path);
  expect(sessionStorage.getItem('vlearn_active_learner_session_invited')).toBe('existing');
});
test('deduplicates invites and excludes unrelated discoverable lessons', async () => {
  mocks.library.mockResolvedValue({ discoverable: [lesson, { ...lesson, deploymentId: 'free', title: 'Open library', invited: false }], enrolled: [{ ...lesson, sessionId: 'existing', watchPercent: 60 }] });
  render(<MyLearningSection />);
  expect(await screen.findByText('60% watched')).toBeVisible();
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.queryByText('Open library')).not.toBeInTheDocument();
});
test('pending invitations direct the user to accept from their email', async () => {
  mocks.library.mockResolvedValue({ discoverable: [{ ...lesson, invitationPending: true }], enrolled: [] });
  render(<MyLearningSection />);
  expect(await screen.findByText('Invitation pending')).toBeVisible();
  expect(screen.getByText('Accept this invitation from your email to start learning.')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Start lesson|Continue lesson/ })).not.toBeInTheDocument();
  expect(mocks.start).not.toHaveBeenCalled();
});
test('load failure and start failure have recovery without navigation', async () => {
  mocks.library.mockRejectedValueOnce(new Error('Library unavailable'));
  render(<MyLearningSection />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Library unavailable');
  await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh my learning' }));
  await screen.findByRole('heading', { name: 'Invited safety lesson' });
  mocks.start.mockRejectedValueOnce(new Error('Invitation was revoked'));
  await userEvent.setup().click(screen.getByRole('button', { name: 'Continue lesson' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Invitation was revoked');
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Continue lesson' })).toBeEnabled();
});
test('empty library explains how invitations appear', async () => {
  mocks.library.mockResolvedValue({ discoverable: [], enrolled: [] });
  render(<MyLearningSection />);
  expect(await screen.findByText(/No invited lessons yet/)).toBeVisible();
});

test('assigned lessons also appear in creator My learning with their assignment source', async () => {
  mocks.library.mockResolvedValue({ discoverable: [{ ...lesson, invited: false, assigned: true, assignedByName: 'Assigning Admin' }], enrolled: [] });
  render(<MyLearningSection />);
  expect(await screen.findByText('Assigned by Assigning Admin')).toBeVisible();
  expect(screen.getByText(/Assigned lesson/)).toBeVisible();
});
