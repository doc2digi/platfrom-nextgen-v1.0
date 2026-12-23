import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: {} as any, listener: null as null | ((user: any) => Promise<void>),
  profile: vi.fn(), invitation: vi.fn(), create: vi.fn(), platform: vi.fn(), stopProfile: vi.fn(),
  access: vi.fn(), subscribe: vi.fn(), profileError: null as null | ((error: Error) => void), profileListener: null as null | ((profile: any) => void),
}));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: typeof mocks.listener) => {
    mocks.listener = callback;
    return () => {};
  },
  reload: vi.fn(), signOut: vi.fn(),
}));
vi.mock('../../../../../infrastructure/src/client/firebase', () => ({
  auth: mocks.auth, DEFAULT_INITIAL_CREDITS: 100,
  getUserProfile: mocks.profile, createUserProfile: mocks.create,
  subscribeToUserProfile: (...args: any[]) => mocks.subscribe(...args),
  deductCreditsFromUser: vi.fn(), signInWithGoogle: vi.fn(), completeGoogleRedirect: async () => null, logoutUser: async () => {},
  updateUserPersona: vi.fn(), completeUserOnboarding: vi.fn(),
}));
vi.mock('../../../../../infrastructure/src/client/platformAdminService', () => ({ fetchPlatformAdminAccess: mocks.platform }));
vi.mock('../../../../../infrastructure/src/client/rbacService', () => ({ fetchCurrentAccountAccess: mocks.access }));
vi.mock('../../../../../infrastructure/src/client/organizationService', () => ({
  OrganizationService: { getPendingInvitation: mocks.invitation },
}));
import { AuthProvider, useAuth } from '../AuthProvider';
import { signInWithGoogle as googleSignIn } from '../../../../../infrastructure/src/client/firebase';
import { AccountHydrationFailureScreen } from '../../../../../../apps/vlearn/src/screens/public/AccountHydrationFailureScreen';
import { buildAccountAccess } from '../../../../../domain/src/auth/accountAccess';

beforeEach(() => { delete mocks.auth.currentUser; vi.resetAllMocks(); vi.unstubAllEnvs(); mocks.profileError = null; mocks.profileListener = null;
  mocks.subscribe.mockImplementation((_uid: string, callback: typeof mocks.profileListener, onError: typeof mocks.profileError) => { mocks.profileError = onError; mocks.profileListener = callback; return mocks.stopProfile; });
  mocks.platform.mockResolvedValue(false); mocks.access.mockResolvedValue(null); mocks.invitation.mockResolvedValue(null); mocks.profile.mockResolvedValue({ uid: 'member', persona: 'educator', onboardingCompleted: false }); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs(); });

let context: ReturnType<typeof useAuth>;
function AccessState() {
  context = useAuth();
  return <div>{context.accountAccess.role}</div>;
}

function FocusWorkspace() {
  context = useAuth();
  if (context.isLoading) return <div>Loading account</div>;
  return <input aria-label="Unsaved workspace" defaultValue=""/>;
}

async function focusAccount() {
  vi.stubEnv('VITE_PRODUCT', 'academy');
  const user = accountUser('focus-member');
  mocks.auth.currentUser = user;
  const access = buildAccountAccess({ role: 'individual_creator' });
  mocks.access.mockImplementation(async onProfile => {
    onProfile?.({ uid: user.uid, persona: 'educator', onboardingCompleted: true, credits: 20 });
    return access;
  });
  render(<AuthProvider><FocusWorkspace/></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  return { user, access };
}

test('Academy focus checks keep unsaved workspace mounted and deduplicate slow checks', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const { access } = await focusAccount();
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(mocks.access).toHaveBeenCalledTimes(1);
  const input = screen.getByLabelText('Unsaved workspace');
  fireEvent.change(input, { target: { value: 'draft work' } });
  let resolve!: (access: any) => void;
  mocks.access.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(context.hydrationStatus).toBe('resolved');
  expect(screen.getByLabelText('Unsaved workspace')).toBe(input);
  expect(input).toHaveValue('draft work');
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(mocks.access).toHaveBeenCalledTimes(2);
  await act(async () => { resolve(access); });
  expect(screen.getByLabelText('Unsaved workspace')).toBe(input);
  expect(mocks.create).not.toHaveBeenCalled();
});

test('temporary Academy focus-check network errors preserve the loaded account', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  await focusAccount();
  mocks.access.mockRejectedValueOnce(new Error('Offline'));
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(context.hydrationStatus).toBe('resolved');
  expect(context.userProfile?.uid).toBe('focus-member');
});

test('a background focus response cannot restore access after sign-out', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  await focusAccount();
  let resolve!: (access: any) => void;
  mocks.access.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  mocks.auth.currentUser = null;
  await act(async () => { await mocks.listener!(null); });
  await act(async () => { resolve(buildAccountAccess({ role: 'platform_admin' })); });
  expect(context.isAuthenticated).toBe(false);
  expect(context.isSuperAdmin).toBe(false);
  expect(context.userProfile).toBeNull();
});

test('Academy focus checks still rehydrate changed access', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  await focusAccount();
  mocks.access.mockImplementation(async onProfile => {
    onProfile?.({ uid: 'focus-member', persona: 'educator', onboardingCompleted: true, credits: 20 });
    return buildAccountAccess({ role: 'platform_support' });
  });
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(context.accountAccess.role).toBe('platform_support');
  expect(mocks.access).toHaveBeenCalledTimes(3);
});

test.each([401, 403])('Academy focus rejection %s clears previous authority through guarded hydration', async status => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  await focusAccount();
  mocks.access.mockRejectedValue(Object.assign(new Error('Access rejected'), { status }));
  now += 300_001;
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(context.hydrationStatus).toBe('failed');
  expect(context.userProfile).toBeNull();
});

test('an accepted opened invitation does not remain pending after role hydration', async () => {
  mocks.profile.mockResolvedValue({ uid: 'member', persona: 'student', accountScope: 'organization', accountRole: 'organization_learner', orgId: 'org', onboardingCompleted: true });
  mocks.access.mockResolvedValue(buildAccountAccess({ role: 'organization_learner', orgId: 'org' }));
  mocks.invitation.mockResolvedValue({ memberId: 'member', orgId: 'org', role: 'organization_learner', status: 'accepted' });
  render(<AuthProvider><AccessState /></AuthProvider>);
  await act(async () => { await mocks.listener!({ uid: 'member', emailVerified: true, getIdTokenResult: async () => ({ claims: {} }) }); });
  expect(context.pendingInvitation).toBeNull();
  expect(context.accountAccess.role).toBe('organization_learner');
  expect(context.needsOnboarding).toBe(false);
  expect(context.isAuthenticated).toBe(true);
});

function Destination() {
  context = useAuth();
  const { isLoading, isAuthenticated, needsOnboarding, hydrationStatus } = context;
  if (hydrationStatus === 'failed') return <AccountHydrationFailureScreen />;
  return <div>{isLoading ? 'Loading account' : !isAuthenticated ? 'Signed out' : needsOnboarding ? 'Account setup' : 'Creator dashboard'}</div>;
}

test('restored sessions reuse the verified server profile without a second Firestore read', async () => {
  mocks.access.mockImplementation(async (onProfile) => {
    onProfile({ uid: 'returning', persona: 'educator', onboardingCompleted: true, credits: 20 });
    return buildAccountAccess({ role: 'individual_creator' });
  });
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!({ uid: 'returning', emailVerified: true, getIdTokenResult: async () => ({ claims: {} }) }); });
  expect(screen.getByText('Creator dashboard')).toBeVisible();
  expect(mocks.profile).not.toHaveBeenCalled();
  expect(context.hydrationStatus).toBe('resolved');
});

test('Academy resolves server hydration without opening a Firestore profile listener', async () => {
  vi.stubEnv('VITE_PRODUCT', 'academy');
  mocks.access.mockImplementation(async (onProfile) => {
    onProfile({ uid: 'academy-member', persona: 'educator', accountRole: 'individual_creator', onboardingCompleted: true, credits: 20 });
    return buildAccountAccess({ role: 'individual_creator' });
  });
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(accountUser('academy-member')); });
  expect(context.hydrationStatus).toBe('resolved');
  expect(mocks.subscribe).not.toHaveBeenCalled();
});

test('a failed access check never hydrates from an unverified profile', async () => {
  mocks.access.mockRejectedValue(new Error('Account access unavailable'));
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!({ uid: 'returning', emailVerified: true, getIdTokenResult: async () => ({ claims: {} }) }); });
  expect(context.hydrationStatus).toBe('failed');
  expect(context.userProfile).toBeNull();
  expect(mocks.profile).not.toHaveBeenCalled();
});

test('a new sign-in stays loading until delayed account checks resolve', async () => {
  let resolveInvitation!: (value: null) => void;
  mocks.invitation.mockReturnValue(new Promise(resolve => { resolveInvitation = resolve; }));
  mocks.profile.mockResolvedValue({ uid: 'new-user', persona: 'educator', onboardingCompleted: false });
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(null); });
  expect(screen.getByText('Signed out')).toBeVisible();
  let hydration!: Promise<void>;
  await act(async () => {
    hydration = mocks.listener!({ uid: 'new-user', emailVerified: true, getIdTokenResult: async () => ({ claims: {} }) });
  });
  await waitFor(() => expect(mocks.invitation).toHaveBeenCalled());
  expect(screen.getByText('Loading account')).toBeVisible();
  expect(screen.queryByText('Creator dashboard')).not.toBeInTheDocument();
  await act(async () => { resolveInvitation(null); await hydration; });
  expect(screen.getByText('Account setup')).toBeVisible();
  expect(screen.queryByText('Creator dashboard')).not.toBeInTheDocument();
});

test('profile refresh forces a fresh token before resolving promoted organization access', async () => {
  const profile = { uid: 'member', persona: 'educator', accountScope: 'individual', onboardingCompleted: true };
  mocks.profile.mockResolvedValue(profile);
  const user = { uid: 'member', emailVerified: true, getIdTokenResult: async () => ({ claims: {} }), getIdToken: vi.fn().mockResolvedValue('fresh') };
  render(<AuthProvider><AccessState /></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  const access = buildAccountAccess({ role: 'organization_admin', orgId: 'org' });
  mocks.access.mockImplementation(async () => {
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    return access;
  });
  await act(async () => { await context.refreshAccountProfile(); });
  expect(screen.getByText('organization_admin')).toBeVisible();
  expect(context.userProfile).toMatchObject({ accountRole: 'organization_admin', orgId: 'org', onboardingCompleted: true });
});

test('live role changes refresh tokens and keep the server role authoritative across balance updates', async () => {
  const profile = { uid: 'member', persona: 'educator', accountScope: 'organization', accountRole: 'organization_admin', orgId: 'org', credits: 10 };
  mocks.profile.mockResolvedValue(profile);
  mocks.access.mockResolvedValue(buildAccountAccess({ role: 'organization_admin', orgId: 'org' }));
  const user = { uid: 'member', emailVerified: true, getIdTokenResult: async () => ({ claims: { role: 'organization_admin' } }), getIdToken: vi.fn().mockResolvedValue('fresh') };
  render(<AuthProvider><AccessState /></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  mocks.access.mockResolvedValue(buildAccountAccess({ role: 'organization_creator', orgId: 'org' }));
  await act(async () => { mocks.profileListener!({ ...profile, accountRole: 'organization_creator' }); });
  expect(user.getIdToken).toHaveBeenCalledWith(true);
  expect(screen.getByText('organization_creator')).toBeVisible();
  user.getIdToken.mockClear(); mocks.access.mockClear();
  await act(async () => { mocks.profileListener!({ ...profile, accountRole: 'organization_creator', credits: 20 }); });
  expect(screen.getByText('organization_creator')).toBeVisible();
  expect(user.getIdToken).not.toHaveBeenCalled();
  expect(mocks.access).not.toHaveBeenCalled();
});

test('an organization profile cannot supply permissions when server access is unavailable', async () => {
  mocks.profile.mockResolvedValue({ uid: 'member', persona: 'educator', accountScope: 'organization', accountRole: 'organization_admin', orgId: 'org' });
  mocks.access.mockRejectedValue(new Error('Unavailable'));
  const user = { uid: 'member', emailVerified: true, getIdTokenResult: async () => ({ claims: { role: 'organization_admin' } }) };
  render(<AuthProvider><AccessState /></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  expect(screen.getByText('individual_creator')).toBeVisible();
  expect(context.accountAccess.orgId).toBeUndefined();
  expect(context.hydrationStatus).toBe('failed');
  expect(context.isLoading).toBe(false);
});


const accountUser = (uid = 'member') => ({ uid, emailVerified: true, getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }), getIdToken: vi.fn().mockResolvedValue('fresh-token') });

test.each(['token', 'profile', 'invitation', 'access', 'creation'])('%s hydration failure resolves to a retry screen and recovers', async stage => {
  const user = accountUser();
  const failure = new Error(`${stage} unavailable`);
  if (stage === 'token') user.getIdTokenResult.mockRejectedValueOnce(failure);
  if (stage === 'profile') mocks.profile.mockRejectedValueOnce(failure);
  if (stage === 'platform') mocks.platform.mockRejectedValueOnce(failure);
  if (stage === 'invitation') mocks.invitation.mockRejectedValueOnce(failure);
  if (stage === 'access') mocks.access.mockRejectedValueOnce(failure);
  if (stage === 'creation') { mocks.profile.mockResolvedValueOnce(null); mocks.create.mockRejectedValueOnce(failure); }
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  expect(screen.getByRole('heading', { name: "We couldn't load your account" })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent(`${stage} unavailable`);
  expect(context.hydrationStatus).toBe('failed');
  expect(context.isLoading).toBe(false);
  expect(context.userProfile).toBeNull();
  expect(context.pendingInvitation).toBeNull();
  expect(screen.queryByText('Creator dashboard')).not.toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry loading account' })); });
  expect(screen.getByText('Account setup')).toBeVisible();
  expect(context.hydrationStatus).toBe('resolved');
  expect(context.hydrationError).toBeNull();
  expect(user.getIdToken).toHaveBeenCalledWith(true);
});

test('retry failures remain actionable and signing out clears the failed lifecycle', async () => {
  mocks.profile.mockRejectedValue(new Error('Database unavailable'));
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(accountUser()); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry loading account' })); });
  expect(screen.getByRole('button', { name: 'Retry loading account' })).toBeEnabled();
  expect(screen.getByRole('alert')).toHaveTextContent('Database unavailable');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sign out' })); });
  expect(screen.getByText('Signed out')).toBeVisible();
  expect(context.hydrationStatus).toBe('resolved');
});

test('late hydration cannot resurrect an account after sign-out', async () => {
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  render(<AuthProvider><Destination /></AuthProvider>);
  let hydration!: Promise<void>;
  await act(async () => { hydration = mocks.listener!(accountUser()); });
  await act(async () => { await mocks.listener!(null); });
  await act(async () => { resolveProfile({ uid: 'member', persona: 'educator' }); await hydration; });
  expect(screen.getByText('Signed out')).toBeVisible();
  expect(context.userProfile).toBeNull();
  expect(context.isAuthenticated).toBe(false);
});

test('a newer account wins when the previous hydration finishes late', async () => {
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  render(<AuthProvider><Destination /></AuthProvider>);
  let first!: Promise<void>;
  await act(async () => { first = mocks.listener!(accountUser('old')); });
  mocks.profile.mockResolvedValue({ uid: 'new', persona: 'student', onboardingCompleted: true });
  await act(async () => { await mocks.listener!(accountUser('new')); });
  await act(async () => { resolveProfile({ uid: 'old', persona: 'educator', onboardingCompleted: false }); await first; });
  expect(context.user?.uid).toBe('new');
  expect(context.userProfile?.uid).toBe('new');
  expect(context.hydrationStatus).toBe('resolved');
});

test('stalled reads time out and late results cannot erase a recovered account', async () => {
  vi.useFakeTimers();
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  render(<AuthProvider><Destination /></AuthProvider>);
  let hydration!: Promise<void>;
  await act(async () => { hydration = mocks.listener!(accountUser()); });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); await hydration; });
  expect(context.hydrationStatus).toBe('failed');
  expect(context.isLoading).toBe(false);
  expect(screen.getByRole('alert')).toHaveTextContent('took too long');
  await act(async () => { await context.retryAccountHydration(); });
  await act(async () => { resolveProfile({ uid: 'obsolete', persona: 'student' }); });
  expect(context.userProfile?.uid).toBe('member');
  expect(context.hydrationStatus).toBe('resolved');
});

test('an unverified user resolves to verification without waiting for profile reads', async () => {
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!({ ...accountUser(), emailVerified: false }); });
  expect(context.emailVerificationRequired).toBe(true);
  expect(context.hydrationStatus).toBe('resolved');
  expect(context.isLoading).toBe(false);
  expect(mocks.profile).not.toHaveBeenCalled();
});


test('profile subscription errors enter the guarded failure lifecycle and can be retried', async () => {
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(accountUser()); });
  await act(async () => { mocks.profileError!(new Error('Live profile unavailable')); });
  expect(context.hydrationStatus).toBe('failed');
  expect(context.isLoading).toBe(false);
  expect(mocks.stopProfile).toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Live profile unavailable');
  await act(async () => { await context.retryAccountHydration(); });
  expect(context.hydrationStatus).toBe('resolved');
});

test('a failed token refresh clears previous authority and remains safely retryable', async () => {
  mocks.access.mockResolvedValue(buildAccountAccess({ role: 'organization_admin', orgId: 'org' }));
  const user = accountUser();
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(user); });
  expect(context.accountAccess.role).toBe('organization_admin');
  user.getIdToken.mockRejectedValueOnce(new Error('Token refresh unavailable'));
  await act(async () => { await expect(context.refreshAccountProfile()).rejects.toThrow('Token refresh unavailable'); });
  expect(context.hydrationStatus).toBe('failed');
  expect(context.accountAccess.orgId).toBeUndefined();
  expect(context.userProfile).toBeNull();
  await act(async () => { await context.retryAccountHydration(); });
  expect(context.accountAccess.role).toBe('organization_admin');
});


test('new Google sign-in hydrates the incomplete profile and resolves to setup', async () => {
  const user = accountUser('new-google');
  vi.mocked(googleSignIn).mockResolvedValue(undefined);
  mocks.profile.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ uid: 'new-google', persona: 'educator', accountScope: 'individual', accountRole: 'individual_creator', credits: 20, onboardingCompleted: false });
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(null); });
  await act(async () => { await context.signInWithGoogle(); await mocks.listener!(user); });
  expect(context.hydrationStatus).toBe('resolved');
  expect(context.needsOnboarding).toBe(true);
  expect(screen.getByText('Account setup')).toBeVisible();
  expect(screen.queryByText('Creator dashboard')).not.toBeInTheDocument();
});

test('a new email-code profile goes through the same setup destination as Google', async () => {
  mocks.profile.mockResolvedValue({ uid: 'new-email', persona: 'educator', accountScope: 'individual', accountRole: 'individual_creator', credits: 20, onboardingCompleted: false });
  render(<AuthProvider><Destination /></AuthProvider>);
  await act(async () => { await mocks.listener!(accountUser('new-email')); });
  expect(context.needsOnboarding).toBe(true);
  expect(screen.getByText('Account setup')).toBeVisible();
});


test('existing accounts start access and invitation checks before the profile read finishes', async () => {
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  render(<AuthProvider><Destination /></AuthProvider>);
  let hydration!: Promise<void>;
  await act(async () => { hydration = mocks.listener!(accountUser()); });
  expect(mocks.access).toHaveBeenCalledTimes(1);
  expect(mocks.invitation).toHaveBeenCalledTimes(1);
  expect(mocks.platform).not.toHaveBeenCalled();
  expect(context.isLoading).toBe(true);
  await act(async () => { resolveProfile({ uid: 'member', persona: 'educator', onboardingCompleted: true }); await hydration; });
  expect(screen.getByText('Creator dashboard')).toBeVisible();
});

test('Google completion shares the auth listener account load', async () => {
  const user = accountUser();
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  vi.mocked(googleSignIn).mockImplementation(async () => {
    void mocks.listener!(user);
    return;
  });
  render(<AuthProvider><Destination /></AuthProvider>);
  let login!: Promise<any>;
  await act(async () => { login = context.signInWithGoogle(); });
  expect(mocks.profile).toHaveBeenCalledTimes(1);
  await act(async () => { resolveProfile({ uid: 'member', persona: 'educator', onboardingCompleted: true }); await login; });
  expect(mocks.access).toHaveBeenCalledTimes(1);
  expect(mocks.invitation).toHaveBeenCalledTimes(1);
  expect(context.hydrationStatus).toBe('resolved');
});

test('email-code completion joins its listener without forcing another token refresh', async () => {
  const user = accountUser();
  let resolveProfile!: (value: any) => void;
  mocks.profile.mockReturnValueOnce(new Promise(resolve => { resolveProfile = resolve; }));
  render(<AuthProvider><Destination /></AuthProvider>);
  let listener!: Promise<void>; let completion!: Promise<any>;
  await act(async () => { listener = mocks.listener!(user); });
  await act(async () => { completion = context.refreshAccountProfile(false); });
  expect(mocks.profile).toHaveBeenCalledTimes(1);
  expect(user.getIdToken).not.toHaveBeenCalledWith(true);
  await act(async () => { resolveProfile({ uid: 'member', persona: 'educator', onboardingCompleted: true }); await Promise.all([listener, completion]); });
  expect(mocks.access).toHaveBeenCalledTimes(1);
});

test.each(['platform_admin', 'platform_support'] as const)('uses authoritative %s access without a second platform request', async role => {
  mocks.access.mockResolvedValue(buildAccountAccess({ role, isSuperAdmin: role === 'platform_admin', isPlatformSupport: role === 'platform_support' }));
  render(<AuthProvider><AccessState /></AuthProvider>);
  await act(async () => { await mocks.listener!(accountUser()); });
  expect(context.accountAccess.role).toBe(role);
  expect(context.isSuperAdmin).toBe(role === 'platform_admin');
  expect(mocks.platform).not.toHaveBeenCalled();
});
