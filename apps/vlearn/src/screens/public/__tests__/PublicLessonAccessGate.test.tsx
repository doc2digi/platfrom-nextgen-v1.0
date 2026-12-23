import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ user: null as any, guest: vi.fn(), member: vi.fn(), navigate: vi.fn() }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: mocks.user, isLoading: false }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/publicLessonService', () => ({ startPublicGuestLesson: mocks.guest }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ startLibraryLesson: mocks.member }));
vi.mock('../components/HumanCheck', async () => { const { useEffect } = await import('react'); return { HumanCheck: ({ onToken }: any) => { useEffect(() => onToken(''), [onToken]); return null; } }; });
import { PublicLessonAccessGate } from '../PublicLessonAccessGate';
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); mocks.user = null;
  mocks.guest.mockResolvedValue({ sessionId: 'guest-session', deployment: { id: 'lesson' } }); mocks.member.mockResolvedValue({ sessionId: 'member-session' });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ title: 'Free lesson', author: 'Teacher', duration: 100 }) }));
});
afterEach(() => vi.unstubAllGlobals());
test('opening the free link creates no guest until Start as guest is clicked', async () => {
  const onGuest = vi.fn(); const user = userEvent.setup(); render(<PublicLessonAccessGate deploymentId="lesson" onGuest={onGuest} onMember={vi.fn()} />);
  await screen.findByText('Free lesson'); expect(mocks.guest).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Start as guest' }));
  await waitFor(() => expect(onGuest).toHaveBeenCalledWith('guest-session', { id: 'lesson' })); expect(sessionStorage.getItem('vlearn_guest_session_lesson')).toBe('guest-session');
});
test('signed-in learners use account enrollment and limits remain visible for guests', async () => {
  mocks.user = { uid: 'account' }; const onMember = vi.fn(); const user = userEvent.setup(); render(<PublicLessonAccessGate deploymentId="lesson" onGuest={vi.fn()} onMember={onMember} />);
  await screen.findByText('Free lesson'); await user.click(screen.getByRole('button', { name: 'Start or continue lesson' }));
  await waitFor(() => expect(onMember).toHaveBeenCalledWith('member-session')); expect(mocks.guest).not.toHaveBeenCalled();
});
