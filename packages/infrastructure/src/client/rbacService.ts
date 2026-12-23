import { auth, type UserProfile, DEFAULT_INITIAL_CREDITS, rememberSharedProfile } from './firebase';
import { buildAccountAccess, isAdminRole, isCreatorRole, type AccountAccess, type AccountRole } from '../../../domain/src/auth/accountAccess';

export type AppRole = AccountRole;

export interface RbacUser {
  uid: string;
  email?: string;
  displayName?: string;
  role: AppRole;
  persona?: string;
}

export interface RbacPermissions {
  canCreateProjects: boolean;
  canEditProjects: boolean;
  canDeleteProjects: boolean;
  canViewAnalytics: boolean;
  canAccessEditor: boolean;
  canTakeLessons: boolean;
  canManageUsers: boolean;
}

export async function fetchCurrentAccountAccess(onProfile?: (profile: UserProfile | null) => void): Promise<AccountAccess | null> {
  const currentUser = auth.currentUser;
  const token = await currentUser?.getIdToken();
  if (!token) return null;

  // Common name/avatar fields improve the account UI, but they must never
  // prevent product authorization from completing. Start this optional read
  // alongside RBAC and bound its latency independently.
  const commonProfile = onProfile ? fetch('/api/account/shared-profile', {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  }).then(async response => {
    const common = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(common.message || 'Unable to load your shared account profile.');
    return common.profile as Partial<UserProfile> | undefined;
  }).catch(error => {
    console.warn('Shared account profile hydration skipped:', error instanceof Error ? error.message : error);
    return undefined;
  }) : Promise.resolve(undefined);

  const res = await fetch(`/api/rbac/me${onProfile ? '?includeProfile=true' : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({})) as {
    accountAccess?: AccountAccess;
    role?: AccountRole;
    orgId?: string;
    isPlatformAdmin?: boolean;
    isPlatformSupport?: boolean;
    profile?: UserProfile | null;
    message?: string;
  };
  if (!res.ok) throw Object.assign(new Error(data.message || `Server returned ${res.status}`), { status: res.status });
  if (auth.currentUser?.uid !== currentUser?.uid) throw new Error('Account changed while loading permissions.');
  if (onProfile && data.profile) {
    const common = await commonProfile;
    if (auth.currentUser?.uid !== currentUser?.uid) throw new Error('Account changed while loading the shared profile.');
    if (common) {
      rememberSharedProfile(currentUser!.uid, common);
      data.profile = { ...data.profile, displayName: common.displayName, photoURL: common.photoURL, phoneNumber: common.phoneNumber };
    }
  }
  if (onProfile && 'profile' in data) onProfile(data.profile ? { ...data.profile, credits: typeof data.profile.credits === 'number' ? data.profile.credits : DEFAULT_INITIAL_CREDITS } : null);
  return data.accountAccess || buildAccountAccess({
    isSuperAdmin: data.isPlatformAdmin,
    isPlatformSupport: data.isPlatformSupport,
    role: data.role,
    orgId: data.orgId,
  });
}

/**
 * Evaluates fine-grained permissions based on role and project ownership.
 */
export function getPermissionsForUser(
  user: RbacUser | null | undefined,
  project?: { creatorId?: string } | null
): RbacPermissions {
  if (!user) {
    return {
      canCreateProjects: false,
      canEditProjects: false,
      canDeleteProjects: false,
      canViewAnalytics: false,
      canAccessEditor: false,
      canTakeLessons: true, // Anonymous or public interactive viewers
      canManageUsers: false,
    };
  }

  const isAdmin = isAdminRole(user.role);
  const isCreator = isCreatorRole(user.role) || user.persona === 'educator';
  const isOwner =
    !project ||
    project.creatorId === user.uid;

  if (isAdmin) {
    return {
      canCreateProjects: true,
      canEditProjects: true,
      canDeleteProjects: true,
      canViewAnalytics: true,
      canAccessEditor: true,
      canTakeLessons: true,
      canManageUsers: true,
    };
  }

  if (isCreator) {
    return {
      canCreateProjects: true,
      canEditProjects: isOwner,
      canDeleteProjects: isOwner,
      canViewAnalytics: true,
      canAccessEditor: isOwner,
      canTakeLessons: true,
      canManageUsers: false,
    };
  }

  // Learner Role (Student / Viewer)
  return {
    canCreateProjects: false,
    canEditProjects: false,
    canDeleteProjects: false,
    canViewAnalytics: false,
    canAccessEditor: false,
    canTakeLessons: true,
    canManageUsers: false,
  };
}

/**
 * Client service to record learner responses to the server-authoritative backend.
 */
export async function submitLearnerSessionToServer(payload: {
  projectId: string;
  creatorId?: string;
  answers: {
    questionId: string;
    isCorrect: boolean;
    learnerChoice: string;
  }[];
  timeSpentSeconds: number;
}) {
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch('/api/learner/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    console.warn('Server session sync fallback:', err);
    return {
      success: false,
      fallback: true,
      error: err instanceof Error ? err.message : 'Learner session sync failed.',
    };
  }
}

/**
 * Client service to fetch creator-specific student submissions from the server.
 */
export async function fetchCreatorLearnerSessions(projectId?: string, throwOnError = false, allPages = false) {
  try {
    const token = await auth.currentUser?.getIdToken();
    const filters = new URLSearchParams();
    if (projectId && projectId !== 'all') filters.set('projectId', projectId);
    if (allPages) filters.set('paged','true');
    const sessions: any[] = [];
    const seen = new Set<string>();
    while (true) {
      const res = await fetch(`/api/analytics/creator-sessions${filters.size ? `?${filters}` : ''}`, {
        headers: token ? {Authorization:`Bearer ${token}`} : {},
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const page = await res.json();
      sessions.push(...page.sessions);
      if (!allPages || !page.nextCursor) break;
      if (seen.has(page.nextCursor)) throw new Error('Unable to load remaining learner sessions. Please refresh.');
      seen.add(page.nextCursor); filters.set('cursor',page.nextCursor);
    }
    return {sessions};
  } catch (err) {
    if (throwOnError) throw err;
    console.warn('Server analytics fetch fallback:', err);
    return { sessions: [] };
  }
}

export async function fetchCreatorInteractionEvents(projectId?: string, deploymentId?: string, allPages = false) {
  const token = await auth.currentUser?.getIdToken();
  const filters = new URLSearchParams();
  if (projectId && projectId !== 'all') filters.set('projectId', projectId);
  if (deploymentId) filters.set('deploymentId', deploymentId);
  if (allPages) filters.set('paged', 'true');
  const events: unknown[] = [];
  const seenCursors = new Set<string>();
  while (true) {
    const query = filters.size ? `?${filters}` : '';
    const response = await fetch(`/api/analytics/interaction-events${query}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) throw new Error(`Unable to load interaction events (${response.status}).`);
    const page = await response.json() as { events: unknown[]; nextCursor?: string | null };
    events.push(...page.events);
    if (!allPages || !page.nextCursor) break;
    if (seenCursors.has(page.nextCursor)) throw new Error('Unable to load remaining interaction events. Please refresh.');
    seenCursors.add(page.nextCursor);
    filters.set('cursor', page.nextCursor);
  }
  return { events };
}
