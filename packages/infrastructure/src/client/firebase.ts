import { getAuth, getRedirectResult, GoogleAuthProvider, signInWithRedirect, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { initializeFirestore, getFirestore, doc, getDoc, getDocFromServer, updateDoc, increment, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import type { UserPersona } from '../../../domain/src/project/types';
import type { AccountRole, AccountScope } from '../../../domain/src/auth/accountAccess';
import { config, firebaseApp as app } from '@cogverse/firebase';
export const auth = getAuth(app);
const product = import.meta.env.VITE_PRODUCT === 'academy' ? 'academy' : 'vlearn';

// Firestore initialization with auto-detect long polling
let firestoreDb: ReturnType<typeof getFirestore>;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      // VLearn retains its established forced-long-polling transport. Academy
      // account data is server-owned and should not depend on that transport.
      ...(product === 'vlearn' ? { experimentalForceLongPolling: true } : {}),
      ignoreUndefinedProperties: true,
    },
    config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
      ? config.firestoreDatabaseId
      : undefined,
  );
} catch {
  firestoreDb = getFirestore(
    app,
    config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
      ? config.firestoreDatabaseId
      : undefined,
  );
}
export const db = firestoreDb;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export interface UserProfile {
  codingPreferences?: import('../../../domain/src/coding/preferences').CodingPreferences;
  learnerClassLevel?: number;
  accessStatus?: 'active' | 'suspended';
  pendingMembership?: { orgId: string; role: AccountRole; invitationScope: string } | null;
  uid: string;
  email: string;
  displayName?: string;
  fullName?: string;
  fullNameConfirmed?: boolean;
  phoneNumber?: string;
  profileDetailsCompleted?: boolean;
  photoURL?: string;
  persona: UserPersona;
  accountScope?: AccountScope;
  accountRole?: AccountRole;
  orgId?: string;
  credits: number;
  subscriptionTier: 'free' | 'pro_creator' | 'business_enterprise';
  createdAt: string;
  onboardingCompleted?: boolean;
  passwordChangeRequired?: boolean;
}

export const DEFAULT_INITIAL_CREDITS = 20;
const sharedProfiles = new Map<string, Partial<UserProfile>>();
export function rememberSharedProfile(uid: string, profile: Partial<UserProfile>) {
  sharedProfiles.set(uid, { displayName: profile.displayName, photoURL: profile.photoURL, phoneNumber: profile.phoneNumber });
}

export const getUserProfile = async (uid: string): Promise<UserProfile | null> => {
  const userDocRef = doc(db, 'users', uid);
  let snap;
  try {
    // Account-scope changes (such as accepting an organization invitation)
    // must not be satisfied by a stale local cache entry.
    snap = await getDocFromServer(userDocRef);
  } catch {
    snap = await getDoc(userDocRef);
  }
  if (snap.exists()) {
    const data = snap.data() as UserProfile;
    return {
      ...data,
      ...sharedProfiles.get(uid),
      credits: typeof data.credits === 'number' ? data.credits : DEFAULT_INITIAL_CREDITS,
    };
  }
  return null;
};

export const subscribeToUserProfile = (
  uid: string,
  onProfileUpdate: (profile: UserProfile | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe => {
  const userDocRef = doc(db, 'users', uid);
  return onSnapshot(
    userDocRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        onProfileUpdate({
          ...data,
          ...sharedProfiles.get(uid),
          credits: typeof data.credits === 'number' ? data.credits : DEFAULT_INITIAL_CREDITS,
        });
      } else {
        onProfileUpdate(null);
      }
    },
    (err) => {
      console.warn('Firestore user profile subscription error:', err);
      onError?.(err);
    },
  );
};

export const createUserProfile = async (
  user: User,
  persona: UserPersona = 'educator',
): Promise<UserProfile> => {
  // The RBAC response already established that this product profile is
  // missing. Let the idempotent server endpoint create/read it atomically;
  // a second browser Firestore read can fail before creation when long-polling
  // is unavailable (especially in the Academy named database).
  const token = await user.getIdToken();
  const response = await fetch('/api/account/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ persona }),
  });
  const data = await response.json().catch(() => ({})) as { profile?: UserProfile; message?: string; error?: string };
  if (!response.ok || !data.profile) throw new Error(data.message || data.error || 'Unable to create the account profile.');
  const sharedResponse = await fetch('/api/account/shared-profile', { headers: { Authorization: `Bearer ${token}` } });
  const common = await sharedResponse.json();
  if (!sharedResponse.ok) throw new Error(common.message || 'Unable to load your shared account profile.');
  rememberSharedProfile(user.uid, common.profile);
  return { ...data.profile, displayName: common.profile.displayName, photoURL: common.profile.photoURL, phoneNumber: common.profile.phoneNumber };
};

export const updateUserPersona = async (uid: string, persona: UserPersona) => {
  if (product === 'academy') {
    await updateAcademyAccount('/api/account/persona', { persona });
    return;
  }
  const userDocRef = doc(db, 'users', uid);
  await updateDoc(userDocRef, { persona });
};

export const completeUserOnboarding = async (uid: string, persona: UserPersona) => {
  if (product === 'academy') {
    await updateAcademyAccount('/api/account/onboarding', { persona });
    return;
  }
  const userDocRef = doc(db, 'users', uid);
  await updateDoc(userDocRef, { persona, onboardingCompleted: true });
};

async function updateAcademyAccount(path: string, body: Record<string, unknown>) {
  const user = auth.currentUser;
  const token = await user?.getIdToken();
  if (!user || !token) throw new Error('Sign in to update your Academy account.');
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Unable to update your Academy account.');
}

export const updateUserCredits = async (uid: string, credits: number) => {
  const userDocRef = doc(db, 'users', uid);
  await updateDoc(userDocRef, { credits });
};

export const addCreditsToUser = async (uid: string, amount: number) => {
  const userDocRef = doc(db, 'users', uid);
  await updateDoc(userDocRef, {
    credits: increment(amount),
  });
};

export const deductCreditsFromUser = async (uid: string, amount: number): Promise<boolean> => {
  const userDocRef = doc(db, 'users', uid);
  const snap = await getDoc(userDocRef);
  if (snap.exists()) {
    const data = snap.data() as UserProfile;
    const currentCredits = typeof data.credits === 'number' ? data.credits : DEFAULT_INITIAL_CREDITS;
    if (currentCredits < amount) {
      return false;
    }
    const newBalance = Math.max(0, currentCredits - amount);
    await updateDoc(userDocRef, { credits: newBalance });
    return true;
  }
  return false;
};

// Firebase owns browser persistence and redirect state. No broker round trips.
const GOOGLE_REDIRECT_PENDING = 'cogverse.googleRedirectPending';
let redirectCompletion: ReturnType<typeof getRedirectResult> | undefined;
export function completeGoogleRedirect() {
  return redirectCompletion ??= (async () => {
    const pending = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING) === '1';
    try {
      const result = await getRedirectResult(auth);
      if (pending && !result && !auth.currentUser) {
        throw new Error('Google sign-in returned without a Firebase session.');
      }
      return result;
    } finally {
      sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING);
    }
  })();
}
export const signInWithGoogle = async (): Promise<void> => {
  sessionStorage.setItem(GOOGLE_REDIRECT_PENDING, '1');
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (error) {
    sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING);
    throw error;
  }
};
export async function logoutUser() {
  await firebaseSignOut(auth);
  sharedProfiles.clear();
}
