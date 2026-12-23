export type AccountScope = 'platform' | 'organization' | 'individual';

export const ACCOUNT_ROLES = [
  'platform_admin', 'platform_support', 'organization_admin', 'organization_creator',
  'organization_support', 'organization_learner', 'individual_creator', 'individual_learner',
] as const;
export type AccountRole = typeof ACCOUNT_ROLES[number];

export type EffectiveAccountRole = AccountRole;

export const isLearnerRole = (role: AccountRole) => role === 'organization_learner' || role === 'individual_learner';
export const isCreatorRole = (role: AccountRole) => role === 'organization_creator' || role === 'individual_creator';
export const isAdminRole = (role: AccountRole) => role === 'platform_admin' || role === 'organization_admin';
export const isSupportRole = (role: AccountRole) => role === 'platform_support' || role === 'organization_support';

export interface AccountAccess {
  scope: AccountScope;
  role: AccountRole;
  effectiveRole: EffectiveAccountRole;
  orgId?: string;
  permissions: {
    canCreateLessons: boolean;
    canEditLessons: boolean;
    canPublishLessons: boolean;
    canDeleteLessons: boolean;
    canInviteLearners: boolean;
    canViewAnalytics: boolean;
    canSupportLearners: boolean;
    canManageOrganization: boolean;
    canManagePlatform: boolean;
    canManageBilling: boolean;
    canUseLearnerMode: boolean;
  };
}

export const individualCreatorAccess: AccountAccess = {
  scope: 'individual',
  role: 'individual_creator',
  effectiveRole: 'individual_creator',
  permissions: {
    canCreateLessons: true,
    canEditLessons: true,
    canPublishLessons: true,
    canDeleteLessons: true,
    canInviteLearners: true,
    canViewAnalytics: true,
    canSupportLearners: true,
    canManageOrganization: false,
    canManagePlatform: false,
    canManageBilling: true,
    canUseLearnerMode: true,
  },
};

export const individualLearnerAccess: AccountAccess = {
  scope: 'individual',
  role: 'individual_learner',
  effectiveRole: 'individual_learner',
  permissions: {
    canCreateLessons: false,
    canEditLessons: false,
    canPublishLessons: false,
    canDeleteLessons: false,
    canInviteLearners: false,
    canViewAnalytics: false,
    canSupportLearners: false,
    canManageOrganization: false,
    canManagePlatform: false,
    canManageBilling: true,
    canUseLearnerMode: true,
  },
};

export const platformSupportAccess: AccountAccess = {
  scope: 'platform',
  role: 'platform_support',
  effectiveRole: 'platform_support',
  permissions: {
    canCreateLessons: false,
    canEditLessons: false,
    canPublishLessons: false,
    canDeleteLessons: false,
    canInviteLearners: false,
    canViewAnalytics: false,
    canSupportLearners: true,
    canManageOrganization: false,
    canManagePlatform: false,
    canManageBilling: false,
    canUseLearnerMode: true,
  },
};

export function buildAccountAccess(input: {
  isSuperAdmin?: boolean;
  role?: AccountRole;
  isPlatformSupport?: boolean;
  orgId?: string | null;
  persona?: string | null;
}): AccountAccess {
  if (input.isSuperAdmin || input.role === 'platform_admin') {
    return {
      scope: 'platform',
      role: 'platform_admin',
      effectiveRole: 'platform_admin',
     // orgId: input.orgId || undefined,
      permissions: {
        canCreateLessons: true,
        canEditLessons: true,
        canPublishLessons: true,
        canDeleteLessons: true,
        canInviteLearners: true,
        canViewAnalytics: true,
        canSupportLearners: true,
        canManageOrganization: true,
        canManagePlatform: true,
        canManageBilling: true,
        canUseLearnerMode: true,
      },
    };
  }
  if (input.isPlatformSupport || input.role === 'platform_support') return platformSupportAccess;
  if (!input.role && !input.persona) {
    return null as unknown as AccountAccess; // Return null if neither role nor persona is provided
}
  const role = input.role || (input.persona === 'student' ? 'individual_learner' : 'individual_creator');
  const orgId = input.orgId || undefined;

  if (!orgId) {
    return role === 'individual_learner'
      ? individualLearnerAccess
      : individualCreatorAccess;
  }

  if (role === 'organization_admin') {
    return {
      scope: 'organization',
      role: 'organization_admin',
      effectiveRole: 'organization_admin',
      orgId,
      permissions: {
        canCreateLessons: true,
        canEditLessons: true,
        canPublishLessons: true,
        canDeleteLessons: true,
        canInviteLearners: true,
        canViewAnalytics: true,
        canSupportLearners: true,
        canManageOrganization: true,
        canManagePlatform: false,
        canManageBilling: true,
        canUseLearnerMode: true,
      },
    };
  }

  if (role === 'organization_creator') {
    return {
      scope: 'organization',
      role: 'organization_creator',
      effectiveRole: 'organization_creator',
      orgId,
      permissions: {
        canCreateLessons: true,
        canEditLessons: true,
        canPublishLessons: true,
        canDeleteLessons: true,
        canInviteLearners: true,
        canViewAnalytics: true,
        canSupportLearners: true,
        canManageOrganization: false,
        canManagePlatform: false,
        canManageBilling: false,
        canUseLearnerMode: true,
      },
    };
  }

  if (role === 'organization_support') {
    return {
      scope: 'organization',
      role: 'organization_support',
      effectiveRole: 'organization_support',
      orgId,
      permissions: {
        canCreateLessons: false,
        canEditLessons: false,
        canPublishLessons: false,
        canDeleteLessons: false,
        canInviteLearners: false,
        canViewAnalytics: true,
        canSupportLearners: true,
        canManageOrganization: false,
        canManagePlatform: false,
        canManageBilling: false,
        canUseLearnerMode: true,
      },
    };
  }

  return {
    scope: 'organization',
    role: 'organization_learner',
    effectiveRole: 'organization_learner',
    orgId,
    permissions: {
      canCreateLessons: false,
      canEditLessons: false,
      canPublishLessons: false,
      canDeleteLessons: false,
      canInviteLearners: false,
      canViewAnalytics: false,
      canSupportLearners: false,
      canManageOrganization: false,
      canManagePlatform: false,
      canManageBilling: false,
      canUseLearnerMode: true,
    },
  };
}

export type AccountLandingRoute = '/admin/platform' | '/app/org/admin' | '/app/org/home' | '/app/org/learn' | '/app/org/support' | '/app/home' | '/app/learn' | '/app/support';

export function getAccountLandingRoute(role: AccountRole): AccountLandingRoute {
  if (role === 'platform_admin') return '/admin/platform';
  if (role === 'organization_admin') return '/app/org/admin';
  if (role === 'organization_creator') return '/app/org/home';
  if (role === 'organization_learner') return '/app/org/learn';
  if (role === 'organization_support') return '/app/org/support';
  if (isLearnerRole(role)) return '/app/learn';
  if (isSupportRole(role)) return '/app/support';
  return '/app/home';
}

export function getAccountWorkspaceRoutes(role: AccountRole = 'individual_creator') {
  const organization = role.startsWith('organization_');
  return {
    home: getAccountLandingRoute(role),
    learn: organization ? '/app/org/learn' as const : '/app/learn' as const,
    library: organization ? '/app/org/lesson-library' as const : '/app/lesson-library' as const,
    activity: organization ? '/app/org/learning-activity' as const : '/app/learning-activity' as const,
    support: organization ? '/app/org/support' as const : '/app/support' as const,
  };
}

// Old bookmarks and links from another account's scope resolve before rendering.
export function resolveAccountWorkspaceRoute(role: AccountRole, route: string) {
  const routes = getAccountWorkspaceRoutes(role);
  if (route === '/app/home' || route === '/app/org/home') return routes.home;
  if (route === '/app/learn' || route === '/app/org/learn') return routes.learn;
  if (route === '/app/lesson-library' || route === '/app/org/lesson-library') return routes.library;
  if (route === '/app/learning-activity' || route === '/app/org/learning-activity') return routes.activity;
  const learnerLesson = route.match(/^\/app\/(?:org\/)?learn\/([^/]+)$/);
  if (learnerLesson) return `${routes.learn}/${learnerLesson[1]}`;
  if (route === '/app/support' || route === '/app/org/support') return routes.support;
  if (route === '/app/published-lessons' || route === '/app/org/published-lessons') return role === 'platform_admin' ? '/admin/platform/lessons' : role.startsWith('organization_') ? '/app/org/published-lessons' : '/app/published-lessons';
  if (route === '/app/assessments' || route === '/app/org/assessments') return role === 'platform_admin' ? '/admin/platform/assessments' : role.startsWith('organization_') ? '/app/org/assessments' : '/app/assessments';
  return route;
}
