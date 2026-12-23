import type { PropsWithChildren } from 'react';
import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, reload, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { auth, createUserProfile, getUserProfile, subscribeToUserProfile, deductCreditsFromUser, signInWithGoogle as firebaseGoogleSignIn, logoutUser, completeGoogleRedirect, updateUserPersona, completeUserOnboarding, DEFAULT_INITIAL_CREDITS, type UserProfile } from '../../../../infrastructure/src/client/firebase';
import type { UserPersona } from '../../../../domain/src/project/types';
import { buildAccountAccess, type AccountAccess, type AccountRole } from '../../../../domain/src/auth/accountAccess';
import { traceLoadStage } from '../../../../infrastructure/src/client/loadTiming';
import { fetchCurrentAccountAccess } from '../../../../infrastructure/src/client/rbacService';
import { OrganizationService } from '../../../../infrastructure/src/client/organizationService';

// Default session timeout: 7 days of inactivity (in milliseconds)
const SESSION_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;
let lastSessionActivityAt: number | null = null;

function accessFromProfile(profile: UserProfile, isSuperAdmin = false): AccountAccess {
  return buildAccountAccess({
    isSuperAdmin,
    // Tenant permissions must come from server membership resolution.
    role: profile.accountRole?.startsWith('organization_')
      ? (profile.persona === 'student' ? 'individual_learner' : 'individual_creator')
      : profile.accountRole || (profile.persona === 'student' ? 'individual_learner' : 'individual_creator'),
    persona: profile.persona,
  });
}

export type AuthContextValue = {
  isAuthenticated: boolean;
  isLoading: boolean;
  hydrationStatus: 'loading' | 'resolved' | 'failed';
  hydrationError: string | null;
  retryAccountHydration: () => Promise<void>;
  isSuperAdmin: boolean;
  accountAccess: AccountAccess;
  user: User | null;
  userProfile: UserProfile | null;
  displayName: string;
  email: string;
  photoURL: string;
  persona: UserPersona;
  credits: number;
  error: string | null;
  sessionExpired: boolean;
  clearError: () => void;
  signInWithGoogle: (customPersona?: UserPersona) => Promise<void>;
  signOut: () => Promise<void>;
  setPersona: (persona: UserPersona) => Promise<void>;
  addCredits: (amount: number) => Promise<void>;
  deductCredits: (amount: number) => Promise<boolean>;
  refreshCredits: () => Promise<number>;
  touchSession: () => void;
  signIn: () => void; // Legacy fallback
  needsOnboarding: boolean;
  publishedLearnerDeploymentId: string | null;
  completeOnboarding: (persona?: UserPersona) => Promise<void>;
  refreshAccountProfile: (forceToken?: boolean) => Promise<UserProfile | null>;
  pendingInvitation: { memberId: string; orgId: string; organizationName: string; role: string } | null;
  clearPendingInvitation: () => void;
  emailVerificationRequired: boolean;
  sendVerificationEmail: () => Promise<void>;
  verifyEmailVerificationCode: (code: string) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({
  children,
  initialDemoAuthenticated = false,
  initialDemoPersona = 'educator',
}: PropsWithChildren<{
  initialDemoAuthenticated?: boolean;
  initialDemoPersona?: UserPersona;
}>) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => initialDemoAuthenticated ? {
    uid: 'demo-user-123',
    email: 'demo@interakt.video',
    displayName: 'Demo Creator',
    photoURL: '',
    persona: initialDemoPersona,
    credits: DEFAULT_INITIAL_CREDITS,
    subscriptionTier: 'pro_creator',
    createdAt: new Date().toISOString(),
  } : null);
  const [isLoading, setIsLoading] = useState<boolean>(!initialDemoAuthenticated);
  const [hydrationStatus, setHydrationStatus] = useState<'loading' | 'resolved' | 'failed'>(initialDemoAuthenticated ? 'resolved' : 'loading');
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const hydrationRevision = useRef(0);
  const hydrationInFlight = useRef<{ user: User; persona: UserPersona; promise: Promise<UserProfile | null> } | null>(null);
  const activeUserRef = useRef<User | null>(null);
  const stopProfileRef = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const [isDemoAuthenticated, setIsDemoAuthenticated] = useState<boolean>(initialDemoAuthenticated);
  const [persona, setPersonaState] = useState<UserPersona>(initialDemoPersona);
  const [demoCredits, setDemoCredits] = useState<number>(DEFAULT_INITIAL_CREDITS);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [accountAccess, setAccountAccess] = useState<AccountAccess>(() =>
    buildAccountAccess({ role: initialDemoPersona === 'student' ? 'individual_learner' : 'individual_creator', persona: initialDemoPersona }),
  );
  const [pendingInvitation, setPendingInvitation] = useState<{ memberId: string; orgId: string; organizationName: string; role: string } | null>(null);
  const [invitationCheckComplete, setInvitationCheckComplete] = useState(false);
  // Published lessons use a short-lived Firebase custom token. That session
  // must not be treated as a creator's first-login onboarding flow, even when
  // the user's persistent profile is still being hydrated (or is an existing
  // creator profile).
  const [publishedLearnerSession, setPublishedLearnerSession] = useState<{ role: AccountRole; active: boolean; deploymentId?: string }>({ role: 'individual_learner', active: false });
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(false);
  const clearPendingInvitation = () => setPendingInvitation(null);
  const needsOnboarding = Boolean(invitationCheckComplete && userProfile && !isSuperAdmin && !publishedLearnerSession.active && !userProfile.onboardingCompleted && userProfile.accountScope !== 'organization');
  const completeOnboarding = async (selectedPersona: UserPersona = persona) => {
    if (!user?.uid) return;
    await completeUserOnboarding(user.uid, selectedPersona);
    if (import.meta.env.VITE_PRODUCT === 'academy') { await refreshAccountProfile(false); return; }
    setUserProfile((current) => current ? { ...current, persona: selectedPersona, onboardingCompleted: true } : current);
    setAccountAccess(buildAccountAccess({
      isSuperAdmin,
      role: import.meta.env.VITE_PRODUCT === 'academy' || accountAccess.scope === 'organization'
        ? accountAccess.role
        : selectedPersona === 'student' ? 'individual_learner' : 'individual_creator',
      orgId: accountAccess.orgId,
      persona: selectedPersona,
    }));
  };
  const clearError = () => setError(null);

  // Update session active timestamp
  const touchSession = useCallback(() => {
    lastSessionActivityAt = Date.now();
    setSessionExpired(false);
  }, []);

  // Check if session has expired based on inactivity
  const checkSessionValidity = useCallback((): boolean => {
    if (!lastSessionActivityAt) {
      lastSessionActivityAt = Date.now();
      return true;
    }
    const elapsed = Date.now() - lastSessionActivityAt;
    if (elapsed > SESSION_TIMEOUT_MS) {
      return false;
    }
    lastSessionActivityAt = Date.now();
    return true;
  }, []);

  // Track user activity to keep session active
  useEffect(() => {
    const handleUserActivity = () => {
      touchSession();
    };

    window.addEventListener('click', handleUserActivity);
    window.addEventListener('keydown', handleUserActivity);
    window.addEventListener('touchstart', handleUserActivity);

    return () => {
      window.removeEventListener('click', handleUserActivity);
      window.removeEventListener('keydown', handleUserActivity);
      window.removeEventListener('touchstart', handleUserActivity);
    };
  }, [touchSession]);

  const performHydration = useCallback(async (currentUser: User | null, forceToken = false, selectedPersona: UserPersona = 'educator', liveProfile?: UserProfile): Promise<UserProfile | null> => {
    const revision = ++hydrationRevision.current;
    const isCurrent = () => mounted.current && revision === hydrationRevision.current;
    stopProfileRef.current?.();
    stopProfileRef.current = null;
    activeUserRef.current = currentUser;
    setUser(currentUser);
    setHydrationStatus('loading');
    setHydrationError(null);
    setPendingInvitation(null);
    setInvitationCheckComplete(false);
    setEmailVerificationRequired(false);
    setIsSuperAdmin(false);
    setPublishedLearnerSession({ role: 'individual_learner', active: false });
    setAccountAccess(buildAccountAccess({ role: 'individual_creator', persona: 'educator' }));
    if (!currentUser) {
      if (!initialDemoAuthenticated) setUserProfile(null);
      setAccountAccess(buildAccountAccess({ role: initialDemoPersona === 'student' ? 'individual_learner' : 'individual_creator', persona: initialDemoPersona }));
      setHydrationStatus('resolved');
      setIsLoading(false);
      return null;
    }
    setUserProfile(null);
    const failHydration = (err: unknown) => {
      if (!isCurrent()) return;
      ++hydrationRevision.current; // Invalidate reads that finish after a timeout/failure.
      stopProfileRef.current?.();
      stopProfileRef.current = null;
      setUserProfile(null);
      setPendingInvitation(null);
      setInvitationCheckComplete(false);
      setIsSuperAdmin(false);
      setAccountAccess(buildAccountAccess({ role: 'individual_creator', persona: 'educator' }));
      setHydrationError(err instanceof Error ? err.message : 'Unable to load your account. Please retry.');
      setHydrationStatus('failed');
      setIsLoading(false);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const work = async () => {
        if (forceToken) await currentUser.getIdToken(true);
        const tokenClaims = (await currentUser.getIdTokenResult()).claims;
        if (!isCurrent()) return null;
        if ((tokenClaims.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider === 'password') {
          await firebaseSignOut(auth);
          if (isCurrent()) await hydrateAccount(null);
          return null;
        }
        if (!currentUser.emailVerified) {
          setEmailVerificationRequired(true);
          return null;
        }
        if (!checkSessionValidity()) {
          setSessionExpired(true);
          await firebaseSignOut(auth);
          if (isCurrent()) await hydrateAccount(null);
          return null;
        }
        touchSession();
        const claimedRole = tokenClaims.role;
        const published = import.meta.env.VITE_PRODUCT !== 'academy' && Boolean((tokenClaims.learnerSessionId || tokenClaims.inviteId) &&
          (claimedRole === 'individual_learner' || claimedRole === 'organization_learner'));
        let serverProfile: UserProfile | null | undefined;
        const accessPromise = traceLoadStage('account access', () => fetchCurrentAccountAccess(profile => { serverProfile = profile; }));
        const [existingProfile, invitation, initialAccess] = await Promise.all([
          traceLoadStage('account profile', async () => {
            if (liveProfile) return liveProfile;
            await accessPromise;
            // Academy profile authority is the authenticated API. Never fall
            // back to browser Firestore when that API omitted a profile key.
            return serverProfile !== undefined || import.meta.env.VITE_PRODUCT === 'academy'
              ? serverProfile ?? null
              : getUserProfile(currentUser.uid);
          }),
          import.meta.env.VITE_PRODUCT === 'academy' ? null : traceLoadStage('account invitation', () => OrganizationService.getPendingInvitation()),
          accessPromise,
        ]);
        if (!isCurrent()) return null;
        const profile = existingProfile || await createUserProfile(currentUser, selectedPersona);
        if (!profile) throw new Error('Your account profile could not be loaded.');
        if (!isCurrent()) return null;
        // First-time profile creation may change persona/authority. Resolve again
        // only for that case; existing accounts complete all reads in one wave.
        const access = existingProfile ? initialAccess : await fetchCurrentAccountAccess();
        const platformAdmin = access?.role === 'platform_admin';
        if (!isCurrent()) return null;
        const authoritativeProfile: UserProfile = !published && access?.scope === 'organization' && access.orgId
          ? { ...profile, accountScope: 'organization', accountRole: access.role, orgId: access.orgId,
              persona: access.role.endsWith('_learner') ? 'student' : profile.persona, onboardingCompleted: true }
          : profile;
        return { profile: authoritativeProfile, authorityProfile: profile, platformAdmin, invitation,
          access: published ? buildAccountAccess({ role: claimedRole as AccountRole, persona: 'student', orgId: profile.orgId }) : access || accessFromProfile(profile, platformAdmin),
          published: { active: published, role: published ? claimedRole as AccountRole : 'individual_learner' as AccountRole,
            deploymentId: typeof tokenClaims.deploymentId === 'string' ? tokenClaims.deploymentId : undefined } };
      };
      const result = await Promise.race([work(), new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Loading your account took too long. Please retry.')), 30_000);
      })]);
      if (!isCurrent()) return null;
      if (result) {
        setUserProfile(result.profile);
        setPersonaState(result.profile.persona);
        setIsSuperAdmin(result.platformAdmin);
        setAccountAccess(result.access);
        // An opened token can resolve an already accepted membership for
        // recovery. It must not keep routing an active member to acceptance.
        setPendingInvitation(result.invitation?.status === 'accepted' ? null : result.invitation);
        setPublishedLearnerSession(result.published);
        setInvitationCheckComplete(true);
        const authorityKey = (value: UserProfile) => JSON.stringify([value.accountScope, value.accountRole, value.orgId, value.accessStatus, value.persona]);
        let previousAuthority = authorityKey(result.authorityProfile);
        // Academy account authority and profile hydration are server-owned and
        // refreshed on focus. A browser Firestore listener adds a long-polling
        // channel and can repeatedly restart hydration when cached role fields
        // differ from server-normalized access. VLearn retains its live profile
        // listener for its existing balance and publishing workflows.
        if (import.meta.env.VITE_PRODUCT !== 'academy') {
          const stopProfile = subscribeToUserProfile(currentUser.uid, updatedProfile => {
            if (!isCurrent() || !updatedProfile) return;
            if (!result.published.active && authorityKey(updatedProfile) !== previousAuthority) {
              // Use the same guarded lifecycle for promotions, demotions, and suspension.
              void hydrateAccount(currentUser, true, updatedProfile.persona, updatedProfile).catch(() => undefined);
              return;
            }
            previousAuthority = authorityKey(updatedProfile);
            const nextProfile = !result.published.active && result.access.scope === 'organization' && result.access.orgId
              ? { ...updatedProfile, accountScope: 'organization' as const, accountRole: result.access.role,
                  orgId: result.access.orgId, onboardingCompleted: true,
                  persona: result.access.role.endsWith('_learner') ? 'student' as const : updatedProfile.persona }
              : updatedProfile;
            setUserProfile(nextProfile);
            setPersonaState(nextProfile.persona);
          }, failHydration);
          if (!isCurrent()) { stopProfile(); return null; }
          stopProfileRef.current = stopProfile;
        }
      }
      setHydrationStatus('resolved');
      return result?.profile || null;
    } catch (err) {
      if (!isCurrent()) return null;
      failHydration(err);
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (isCurrent()) setIsLoading(false);
    }
  }, [checkSessionValidity, initialDemoAuthenticated, initialDemoPersona, touchSession]);

  const hydrateAccount = useCallback((currentUser: User | null, forceToken = false, selectedPersona: UserPersona = 'educator', liveProfile?: UserProfile): Promise<UserProfile | null> => {
    const pending = hydrationInFlight.current;
    if (currentUser && !forceToken && !liveProfile && pending?.user === currentUser && pending.persona === selectedPersona) return pending.promise;
    // Forced refreshes and account changes always invalidate previous authority.
    hydrationInFlight.current = null;
    const promise = traceLoadStage('account hydration', () => performHydration(currentUser, forceToken, selectedPersona, liveProfile));
    if (currentUser) {
      const entry = { user: currentUser, persona: selectedPersona, promise };
      hydrationInFlight.current = entry;
      void promise.finally(() => { if (hydrationInFlight.current === entry) hydrationInFlight.current = null; }).catch(() => undefined);
    }
    return promise;
  }, [performHydration]);

  const refreshAccountProfile = async (forceToken = true): Promise<UserProfile | null> => {
    const currentUser = auth.currentUser || activeUserRef.current;
    return currentUser ? hydrateAccount(currentUser, forceToken) : null;
  };
  const retryAccountHydration = async (): Promise<void> => { await refreshAccountProfile(); };

  // Keep Academy's workspace mounted during routine focus checks. A full
  // hydration clears profile/authority and is only needed if access changed.
  const checkFocusedAccount = useRef<() => Promise<void>>(async () => {});
  checkFocusedAccount.current = async () => {
    const current = auth.currentUser;
    if (!current || hydrationStatus !== 'resolved') return;
    const revision = hydrationRevision.current;
    const isCurrent = () => mounted.current && revision === hydrationRevision.current && auth.currentUser === current;
    const accessKey = (access: AccountAccess) => JSON.stringify([
      access.scope, access.role, access.orgId, Object.entries(access.permissions).sort(),
    ]);
    try {
      const access = await fetchCurrentAccountAccess();
      if (!isCurrent()) return;
      if (!access || accessKey(access) !== accessKey(accountAccess)) {
        await hydrateAccount(current, false);
      }
    } catch (error) {
      if (!isCurrent()) return;
      const status = (error as { status?: number })?.status;
      if (status === 401 || status === 403) {
        await hydrateAccount(current, true).catch(() => undefined);
      } else {
        console.warn('Background account access check unavailable:', error);
      }
    }
  };

  useEffect(() => {
    mounted.current = true;
    let disposed = false;
    let lastAccountCheck = Date.now();
    let focusCheckPending = false;
    const onFocus = () => {
      if (hydrationInFlight.current || focusCheckPending) return;
      const current = auth.currentUser;
      if (current && Date.now() - lastAccountCheck > 300_000) {
        lastAccountCheck = Date.now();
        if (import.meta.env.VITE_PRODUCT === 'academy') {
          focusCheckPending = true;
          void checkFocusedAccount.current().finally(() => { focusCheckPending = false; });
        } else {
          void hydrateAccount(current, false).catch(() => undefined);
        }
      }
    };
    window.addEventListener('focus', onFocus);
    // Resolve the redirect before the first account hydration. Never route on
    // a transient signed-out observation while Google sign-in is completing.
    const redirectReady = completeGoogleRedirect().catch(() => {
      if (!disposed) setError('Google sign-in could not establish a session. Please try again.');
      return null;
    });
    let observation = 0;
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      const revision = ++observation;
      await redirectReady;
      if (disposed || revision !== observation) return;
      // Firebase's current session is authoritative after redirect completion.
      const resolvedUser = auth.currentUser === undefined ? currentUser : auth.currentUser;
      await hydrateAccount(resolvedUser).catch(() => undefined);
    });
    return () => {
      disposed = true;
      window.removeEventListener('focus',onFocus);
      mounted.current = false;
      ++hydrationRevision.current;
      hydrationInFlight.current = null;
      activeUserRef.current = null;
      unsubscribe();
      stopProfileRef.current?.();
      stopProfileRef.current = null;
    };
  }, [hydrateAccount]);

  const signInWithGoogle = async (_customPersona?: UserPersona): Promise<void> => {
    setError(null);
    try { await firebaseGoogleSignIn(); }
    catch (err) {
      const message = 'Unable to connect to Google. Please try again.';
      setError(message);
      throw new Error(message);
    }
  };

  const sendVerificationEmail = async (): Promise<void> => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) throw new Error('No account is currently signed in.');
    const token = await activeUser.getIdToken();
    const response = await fetch('/api/account/email-verification/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.message || 'Unable to send a verification code.'));
  };

  const verifyEmailVerificationCode = async (code: string): Promise<boolean> => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) return false;
    const token = await activeUser.getIdToken();
    const response = await fetch('/api/account/email-verification/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(String(payload.message || 'Unable to verify the code.'));
    await reload(activeUser);
    if (!activeUser.emailVerified) return false;
    await activeUser.getIdToken(true);
    setUser({ ...activeUser });
    setEmailVerificationRequired(false);
    await refreshAccountProfile();
    if (userProfile) {
      void fetch('/api/account/welcome-email', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await activeUser.getIdToken()}` }, body: JSON.stringify({ name: userProfile.displayName, accountType: userProfile.persona === 'student' ? 'learner' : 'individual_creator' }) }).catch(() => undefined);
    }
    return true;
  };



  const signOut = async () => {
    await logoutUser();
    await hydrateAccount(null);
    setIsDemoAuthenticated(false);
    lastSessionActivityAt = null;
    setUser(null);
    setUserProfile(null);
    setIsSuperAdmin(false);
    setAccountAccess(buildAccountAccess({ role: initialDemoPersona === 'student' ? 'individual_learner' : 'individual_creator', persona: initialDemoPersona }));
  };

  const setPersona = async (newPersona: UserPersona) => {
    setPersonaState(newPersona);
    if (userProfile) {
      setUserProfile((prev) => (prev ? { ...prev, persona: newPersona } : null));
    }
    if (user?.uid) {
      await updateUserPersona(user.uid, newPersona);
    }
    setAccountAccess(buildAccountAccess({
      isSuperAdmin,
      role: import.meta.env.VITE_PRODUCT === 'academy' || accountAccess.scope === 'organization'
        ? accountAccess.role
        : (newPersona === 'student' ? 'individual_learner' : 'individual_creator'),
      orgId: accountAccess.orgId,
      persona: newPersona,
    }));
  };

  const addCredits = async (amount: number) => {
    if (amount <= 0) return;
    if (user?.uid) {
      throw new Error('Paid credit balances can only be changed after server-side payment fulfillment.');
    } else {
      setDemoCredits((prev) => prev + amount);
      setUserProfile((prev) => (prev ? { ...prev, credits: (prev.credits ?? 0) + amount } : null));
    }
  };

  const deductCredits = async (amount: number): Promise<boolean> => {
    if (amount <= 0) return true;
    if (user?.uid) {
      return await deductCreditsFromUser(user.uid, amount);
    } else {
      if (demoCredits < amount) {
        return false;
      }
      setDemoCredits((prev) => prev - amount);
      setUserProfile((prev) => (prev ? { ...prev, credits: Math.max(0, (prev.credits ?? 0) - amount) } : null));
      return true;
    }
  };

  const refreshCredits = async (): Promise<number> => {
    if (user?.uid) {
      let fresh: UserProfile | null = null;
      if (import.meta.env.VITE_PRODUCT === 'academy') {
        await fetchCurrentAccountAccess(profile => { fresh = profile; });
      } else {
        fresh = await getUserProfile(user.uid);
      }
      if (fresh) {
        setUserProfile(fresh);
        return fresh.credits;
      }
    }
    return userProfile?.credits ?? demoCredits;
  };

  const isAuthenticated = Boolean(user || isDemoAuthenticated);
  // Firebase authentication completes before account routing data is ready.
  // Keep every route guard waiting until profile and invitation hydration finish.
  const accountIsLoading = isLoading || hydrationStatus === 'loading';

  const displayName =
    userProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    (isDemoAuthenticated ? 'Demo Creator' : 'Guest');

  const email = userProfile?.email || user?.email || (isDemoAuthenticated ? 'demo@interakt.video' : '');
  const photoURL = userProfile?.photoURL || user?.photoURL || '';

  const credits = typeof userProfile?.credits === 'number' ? userProfile.credits : demoCredits;
  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated,
      isLoading: accountIsLoading,
      hydrationStatus,
      hydrationError,
      retryAccountHydration,
      isSuperAdmin,
      accountAccess,
      user,
      userProfile,
      displayName,
      email,
      photoURL,
      persona,
      credits,
      error,
      sessionExpired,
      clearError,
      signInWithGoogle,
      signOut,
      setPersona,
      addCredits,
      deductCredits,
      refreshCredits,
      touchSession,
      needsOnboarding,
      publishedLearnerDeploymentId: publishedLearnerSession.deploymentId || null,
      completeOnboarding,
      refreshAccountProfile,
      pendingInvitation,
      clearPendingInvitation,
      emailVerificationRequired,
      sendVerificationEmail,
      verifyEmailVerificationCode,
      signIn: () => setIsDemoAuthenticated(true),
    }),
    [
      isAuthenticated,
      accountIsLoading,
      hydrationStatus,
      hydrationError,
      retryAccountHydration,
      isSuperAdmin,
      accountAccess,
      user,
      userProfile,
      displayName,
      email,
      photoURL,
      persona,
      credits,
      error,
      sessionExpired,
      touchSession,
      needsOnboarding,
      publishedLearnerSession.deploymentId,
      completeOnboarding,
      refreshAccountProfile,
      pendingInvitation,
      clearPendingInvitation,
      emailVerificationRequired,
      sendVerificationEmail,
      verifyEmailVerificationCode,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
