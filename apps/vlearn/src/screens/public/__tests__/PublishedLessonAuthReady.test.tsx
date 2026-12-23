import { render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { handoffLesson } from '../../../../../../packages/infrastructure/src/client/lessonOpening';
import type { PublishedDeployment } from '../../../../../../packages/domain/src/deployment';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ loading: true, user: null as any, getDeployment: vi.fn(), startGuest: vi.fn(), startMember: vi.fn(), upgrade: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: mocks.user, isLoading: mocks.loading }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/publicLessonService', () => ({ publicGuestKey: (id: string) => `vlearn_guest_session_${id}`, startPublicGuestLesson: mocks.startGuest, upgradePublicGuest: mocks.upgrade }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ startLibraryLesson: mocks.startMember }));
vi.mock('../../../../../../packages/infrastructure/src/client/deploymentService', () => ({ getPublishedDeployment: mocks.getDeployment, startDemoSession: vi.fn() }));
vi.mock('../PublicLessonAccessGate', () => ({ PublicLessonAccessGate: () => <div>Verify lesson access</div> }));
vi.mock('../LessonSessionGate', () => ({ LessonSessionGate: ({ sessionId }: { sessionId: string }) => <div>Session lock required: {sessionId}</div> }));
import { PublishedEmbedScreen } from '../PublishedEmbedScreen';
beforeEach(() => { vi.clearAllMocks(); mocks.loading = true; mocks.user = null; sessionStorage.clear(); sessionStorage.setItem('vlearn_active_learner_session_lesson', 'saved-session'); mocks.getDeployment.mockImplementation(() => new Promise(() => {})); });
test('waits for sign-in restoration before reading a stored lesson session', async () => {
  const view = render(<PublishedEmbedScreen deploymentId="lesson" />);
  expect(screen.getByText(/Loading interactive lesson/)).toBeVisible();
  expect(mocks.getDeployment).not.toHaveBeenCalled();
  mocks.loading = false; mocks.user = { uid: 'learner' };
  view.rerender(<PublishedEmbedScreen deploymentId="lesson" />);
  await waitFor(() => expect(mocks.getDeployment).toHaveBeenCalledWith('lesson', 'saved-session'));
});
test('a stored session without a restored account returns to the access gate', async () => {
  mocks.loading = false;
  render(<PublishedEmbedScreen deploymentId="lesson" />);
  expect(await screen.findByText('Verify lesson access')).toBeVisible();
  expect(mocks.getDeployment).not.toHaveBeenCalled();
  expect(sessionStorage.getItem('vlearn_active_learner_session_lesson')).toBeNull();
});

test('successful start handoff skips deployment refetch and still requires the session lock in StrictMode', async () => {
  mocks.loading = false; mocks.user = { uid: 'learner' };
  handoffLesson('learner', 'saved-session', 'lesson', { id: 'lesson' } as PublishedDeployment);
  render(<StrictMode><PublishedEmbedScreen deploymentId="lesson" /></StrictMode>);
  expect(await screen.findByText('Session lock required: saved-session')).toBeVisible();
  expect(mocks.getDeployment).not.toHaveBeenCalled();
});


test('an expired guest cookie returns to the security check instead of trapping the learner', async () => {
  mocks.loading = false;
  sessionStorage.clear();
  sessionStorage.setItem('vlearn_guest_session_lesson', 'expired-guest');
  mocks.startGuest.mockRejectedValue(Object.assign(new Error('Complete the security check'), { status: 403 }));
  render(<StrictMode><PublishedEmbedScreen deploymentId="lesson" /></StrictMode>);
  expect(await screen.findByText('Verify lesson access')).toBeVisible();
  expect(sessionStorage.getItem('vlearn_guest_session_lesson')).toBeNull();
  expect(screen.queryByText('Lesson unavailable')).not.toBeInTheDocument();
});


test('a signed-in learner opens a shared link directly with their account', async () => {
  sessionStorage.clear();
  mocks.loading = false;
  mocks.user = { uid: 'learner' };
  mocks.startMember.mockResolvedValue({ sessionId: 'member-session' });
  mocks.getDeployment.mockResolvedValue({ id: 'lesson' });
  render(<PublishedEmbedScreen deploymentId="lesson" />);
  expect(await screen.findByText('Session lock required: member-session')).toBeVisible();
  expect(mocks.startGuest).not.toHaveBeenCalled();
  expect(sessionStorage.getItem('vlearn_active_learner_session_lesson')).toBe('member-session');
});

test('a stale guest record does not keep a signed-in learner out of their account session', async () => {
  sessionStorage.clear();
  sessionStorage.setItem('vlearn_guest_session_lesson', 'old-guest');
  mocks.loading = false;
  mocks.user = { uid: 'learner' };
  mocks.upgrade.mockRejectedValue(Object.assign(new Error('Expired'), { status: 401 }));
  mocks.startMember.mockResolvedValue({ sessionId: 'member-session' });
  mocks.getDeployment.mockResolvedValue({ id: 'lesson' });
  render(<PublishedEmbedScreen deploymentId="lesson" />);
  expect(await screen.findByText('Session lock required: member-session')).toBeVisible();
  expect(mocks.upgrade).toHaveBeenCalledWith('old-guest');
  expect(mocks.startGuest).not.toHaveBeenCalled();
});
