import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';

export type StaticRoute =
  | '/'
  | '/v1'
  | '/v2'
  | '/auth/sign-in'
  | '/auth/sign-out'
  | '/auth/invitation'
  | '/auth/register'
  | '/setup'
  | '/auth/setup'
  | '/privacy'
  | '/terms'
  | '/security'
  | '/about'
  | '/pricing'
  | '/examples'
  | '/lesson-library'
  | `/certificates/${string}`
  | '/app/courses'
  | '/app/course'
  | '/dashboard'
  | '/app/home'
  | '/app/org/home'
  | '/app/learn'
  | '/app/org/learn'
  | '/app/lesson-library'
  | '/app/org/lesson-library'
  | '/app/learning-activity'
  | '/app/org/learning-activity'
  | '/app/projects'
  | '/app/mastery'
  | '/app/studio'
  | '/app/interactive-studio'
  | '/app/python-lab'
  | '/app/analytics'
  | '/app/assessments'
  | '/app/published-lessons'
  | '/app/org/published-lessons'
  | '/app/org/assessments'
  | '/app/projects/new/source'
  | '/app/projects/new/details'
  | '/app/projects/new/processing'
  | '/app/projects/new/success'
  | '/app/account'
  | '/app/account/billing'
  | '/app/settings'
  | '/app/support'
  | '/app/org/support'
  | '/app/org/onboard'
  | '/app/org/admin'
  | '/app/org/admin/users'
  | '/app/org/admin/billing'
  | '/app/org/admin/learners'
  | '/admin/platform'
  | '/admin/platform/users'
  | '/admin/platform/organizations'
  | '/admin/platform/organizations/new'
  | '/admin/platform/lessons'
  | '/admin/platform/demos'
  | '/admin/platform/demos/new'
  | '/admin/platform/activity'
  | '/admin/platform/analytics'
  | '/admin/platform/assessments'
  | '/admin/platform/audit'
  | '/admin/platform/templates'
  | '/admin/platform/billing'
  | '/admin/platform/payments/settings'
  | '/admin/platform/payments/test';

export type AppRoute =
  | StaticRoute
  | `/app/org/admin/${string}`
  | `/app/projects/${string}`
  | `/app/projects/${string}/share`
  | `/app/projects/${string}/edit/timeline`
  | `/app/projects/${string}/edit/questions`
  | `/app/projects/${string}/edit/chapters`
  | `/app/projects/${string}/edit/notes`
  | `/app/projects/${string}/edit/question/new`
  | `/app/projects/${string}/edit/ai/setup`
  | `/app/projects/${string}/edit/ai/review`
  | `/app/projects/${string}/learn`
  | `/app/projects/${string}/learn/transcript`
  | `/app/projects/${string}/learn/notes`
  | `/app/projects/${string}/learn/chapters`
  | `/app/projects/${string}/learn/ask-ai`
  | `/app/projects/${string}/learn/summary`
  | `/embed/${string}`
  | `/app/learn/${string}`
  | `/app/org/learn/${string}`
  | `/demo/${string}`
  | `/examples/${string}`
  | `/invite/${string}`;
export type NavigableRoute = AppRoute | `${AppRoute}?${string}`;
export type RouteMatch =
  | { kind: 'landing'; route: '/' | '/v1' | '/v2' }
  | { kind: 'auth'; route: '/auth/sign-in' | '/auth/sign-out' | '/auth/invitation' | '/auth/register' | '/setup' | '/auth/setup' }
  | { kind: 'legal'; route: '/privacy' | '/terms' | '/security' }
  | { kind: 'about'; route: '/about' }
  | { kind: 'pricing'; route: '/pricing' }
  | { kind: 'public-library'; route: '/lesson-library' }
  | { kind: 'certificate'; route: AppRoute; certificateId: string }
  | {
      kind: 'creator-static';
      route:
        | '/app/courses'
        | '/app/course'
  | '/dashboard'
  | '/app/home'
        | '/app/org/home'
        | '/app/learn'
        | '/app/org/learn'
        | '/app/lesson-library'
        | '/app/org/lesson-library'
        | '/app/learning-activity'
        | '/app/org/learning-activity'
        | '/app/projects'
        | '/app/mastery'
        | '/app/studio'
  | '/app/interactive-studio'
  | '/app/python-lab'
        | '/app/analytics'
        | '/app/assessments'
        | '/app/published-lessons'
        | '/app/org/published-lessons'
        | '/app/org/assessments'
        | '/app/projects/new/source'
        | '/app/projects/new/details'
        | '/app/projects/new/processing'
        | '/app/projects/new/success'
        | '/app/account'
        | '/app/account/billing'
        | '/app/settings'
        | '/app/support'
        | '/app/org/support'
        | '/app/org/onboard'
        | '/app/org/admin'
        | '/app/org/admin/users'
        | '/app/org/admin/billing'
        | '/app/org/admin/learners'
        | '/admin/platform'
        | '/admin/platform/users'
        | '/admin/platform/organizations'
        | '/admin/platform/organizations/new'
        | '/admin/platform/lessons'
        | '/admin/platform/demos'
        | '/admin/platform/demos/new'
        | '/admin/platform/activity'
        | '/admin/platform/analytics'
        | '/admin/platform/assessments'
        | '/admin/platform/audit'
  | '/admin/platform/templates'
        | '/admin/platform/billing'
        | '/admin/platform/payments/settings'
        | '/admin/platform/payments/test';
    }
  | { kind: 'embed'; route: AppRoute; deploymentId: string }
  | { kind: 'demo'; route: AppRoute; deploymentId: string }
  | { kind: 'examples'; route: AppRoute; slug?: string }
  | { kind: 'invite'; route: AppRoute; token: string }
  | { kind: 'learner-lesson'; route: AppRoute; deploymentId: string }
  | { kind: 'project-overview'; route: AppRoute; projectId: string }
  | { kind: 'project-share'; route: AppRoute; projectId: string }
  | { kind: 'editor'; route: AppRoute; projectId: string; section: 'timeline' | 'questions' | 'chapters' | 'notes' | 'question-new' | 'ai-setup' | 'ai-review' }
  | { kind: 'learner'; route: AppRoute; projectId: string; section: 'overview' | 'transcript' | 'notes' | 'chapters' | 'ask-ai' | 'summary' }
  | { kind: 'unknown'; route: AppRoute };

type RouterContextValue = {
  route: AppRoute;
  match: RouteMatch;
  navigate: (route: NavigableRoute, options?: { replace?: boolean }) => void;
};

const RouterContext = createContext<RouterContextValue | null>(null);

function parseRoute(pathname: string): RouteMatch {
  // Legacy persona onboarding now uses the single first-login setup flow.
  if (pathname === '/auth/persona') return { kind: 'auth', route: '/auth/setup' };
  if (pathname === '/' || pathname === '/v1' || pathname === '/v2') {
    return { kind: 'landing', route: pathname };
  }

  if (
    pathname === '/auth/sign-in' ||
    pathname === '/auth/sign-out' ||
    pathname === '/auth/invitation' ||
    pathname === '/auth/register' ||
    pathname === '/setup' ||
    pathname === '/auth/setup'
  ) {
    return { kind: 'auth', route: pathname };
  }

  if (pathname === '/privacy' || pathname === '/terms' || pathname === '/security') {
    return { kind: 'legal', route: pathname };
  }

  if (pathname === '/about') return { kind: 'about', route: pathname };
  if (pathname === '/pricing') return { kind: 'pricing', route: pathname };
  if (pathname === '/lesson-library') return { kind: 'public-library', route: pathname };

  if (pathname === '/examples') return { kind: 'examples', route: pathname };

  if (
    pathname === '/app/courses' ||
    pathname === '/app/course' ||
    pathname === '/dashboard' ||
    pathname === '/app/home' ||
    pathname === '/app/org/home' ||
    pathname === '/app/learn' ||
    pathname === '/app/org/learn' ||
    pathname === '/app/lesson-library' ||
    pathname === '/app/org/lesson-library' ||
    pathname === '/app/learning-activity' ||
    pathname === '/app/org/learning-activity' ||
    pathname === '/app/projects' ||
    pathname === '/app/mastery' ||
    pathname === '/app/studio' || pathname === '/app/interactive-studio' || pathname === '/app/python-lab' ||
    pathname === '/app/analytics' ||
    pathname === '/app/assessments' ||
    pathname === '/app/published-lessons' ||
    pathname === '/app/org/published-lessons' ||
    pathname === '/app/org/assessments' ||
    pathname === '/app/projects/new/source' ||
    pathname === '/app/projects/new/details' ||
    pathname === '/app/projects/new/processing' ||
    pathname === '/app/projects/new/success' ||
    pathname === '/app/account' ||
    pathname === '/app/account/billing' ||
    pathname === '/app/settings' ||
    pathname === '/app/support' ||
    pathname === '/app/org/support' ||
    pathname === '/app/org/onboard' ||
    pathname === '/app/org/admin' ||
    pathname === '/app/org/admin/users' ||
    pathname === '/app/org/admin/billing' ||
    pathname === '/app/org/admin/learners' ||
    pathname === '/admin/platform' ||
    pathname === '/admin/platform/users' ||
    pathname === '/admin/platform/organizations' ||
    pathname === '/admin/platform/organizations/new' ||
    pathname === '/admin/platform/lessons' ||
    pathname === '/admin/platform/demos' ||
    pathname === '/admin/platform/demos/new' ||
    pathname === '/admin/platform/activity' ||
    pathname === '/admin/platform/analytics' ||
    pathname === '/admin/platform/assessments' ||
    pathname === '/admin/platform/audit' ||
    pathname === '/admin/platform/templates' ||
    pathname === '/admin/platform/billing' ||
    pathname === '/admin/platform/payments/settings' ||
    pathname === '/admin/platform/payments/test'
  ) {
    return { kind: 'creator-static', route: pathname };
  }

  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'app' && parts[1] === 'learn' && parts.length === 3) {
    return { kind: 'learner-lesson', route: pathname as AppRoute, deploymentId: parts[2] };
  }
  if (parts[0] === 'app' && parts[1] === 'org' && parts[2] === 'learn' && parts.length === 4) {
    return { kind: 'learner-lesson', route: pathname as AppRoute, deploymentId: parts[3] };
  }

  if (parts[0] === 'certificates' && parts[1] && parts.length === 2) {
    return { kind: 'certificate', route: pathname as AppRoute, certificateId: parts[1] };
  }

  if (parts[0] === 'invite' && parts[1] && parts.length === 2) {
    return {
      kind: 'invite',
      route: pathname as AppRoute,
      token: parts[1],
    };
  }

  if (parts[0] === 'embed' && parts[1] && parts.length === 2) {
    return {
      kind: 'embed',
      route: pathname as AppRoute,
      deploymentId: parts[1],
    };
  }

  if (parts[0] === 'demo' && parts[1] && parts.length === 2) {
    return { kind: 'demo', route: pathname as AppRoute, deploymentId: parts[1] };
  }

  if (parts[0] === 'examples' && parts[1] && parts.length === 2) {
    return { kind: 'examples', route: pathname as AppRoute, slug: parts[1] };
  }

  if (parts[0] === 'app' && parts[1] === 'projects' && parts[2]) {
    const projectId = parts[2];

    if (parts.length === 3) {
      return { kind: 'project-overview', route: pathname as AppRoute, projectId };
    }

    if (parts[3] === 'share') {
      return { kind: 'project-share', route: pathname as AppRoute, projectId };
    }

    if (parts[3] === 'edit') {
      const editorPath = parts.slice(4).join('/');
      if (editorPath === 'timeline') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'timeline' };
      if (editorPath === 'questions') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'questions' };
      if (editorPath === 'chapters') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'chapters' };
      if (editorPath === 'notes') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'notes' };
      if (editorPath === 'question/new') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'question-new' };
      if (editorPath === 'ai/setup') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'ai-setup' };
      if (editorPath === 'ai/review') return { kind: 'editor', route: pathname as AppRoute, projectId, section: 'ai-review' };
    }

    if (parts[3] === 'learn') {
      const learnerPath = parts.slice(4).join('/');
      if (learnerPath === '') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'overview' };
      if (learnerPath === 'transcript') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'transcript' };
      if (learnerPath === 'notes') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'notes' };
      if (learnerPath === 'chapters') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'chapters' };
      if (learnerPath === 'ask-ai') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'ask-ai' };
      if (learnerPath === 'summary') return { kind: 'learner', route: pathname as AppRoute, projectId, section: 'summary' };
    }
  }

  return { kind: 'unknown', route: '/' };
}

export const projectRoutes = {
  overview: (projectId: string) => `/app/projects/${projectId}` as AppRoute,
  share: (projectId: string) => `/app/projects/${projectId}/share` as AppRoute,
  editTimeline: (projectId: string) => `/app/projects/${projectId}/edit/timeline` as AppRoute,
  editQuestions: (projectId: string) => `/app/projects/${projectId}/edit/questions` as AppRoute,
  editChapters: (projectId: string) => `/app/projects/${projectId}/edit/chapters` as AppRoute,
  editNotes: (projectId: string) => `/app/projects/${projectId}/edit/notes` as AppRoute,
  editQuestionNew: (projectId: string) => `/app/projects/${projectId}/edit/question/new` as AppRoute,
  editAiSetup: (projectId: string) => `/app/projects/${projectId}/edit/ai/setup` as AppRoute,
  editAiReview: (projectId: string) => `/app/projects/${projectId}/edit/ai/review` as AppRoute,
  learn: (projectId: string) => `/app/projects/${projectId}/learn` as AppRoute,
  learnTranscript: (projectId: string) => `/app/projects/${projectId}/learn/transcript` as AppRoute,
  learnNotes: (projectId: string) => `/app/projects/${projectId}/learn/notes` as AppRoute,
  learnChapters: (projectId: string) => `/app/projects/${projectId}/learn/chapters` as AppRoute,
  learnAskAi: (projectId: string) => `/app/projects/${projectId}/learn/ask-ai` as AppRoute,
  learnSummary: (projectId: string) => `/app/projects/${projectId}/learn/summary` as AppRoute,
};

export function RouterProvider({ children }: PropsWithChildren) {
  const route = useSyncExternalStore(
    (callback) => {
      window.addEventListener('popstate', callback);
      return () => window.removeEventListener('popstate', callback);
    },
    () => window.location.pathname as AppRoute,
    () => '/' as AppRoute,
  );

  const match = useMemo(() => parseRoute(route), [route]);

  const navigate = useCallback((nextRoute: NavigableRoute, options?: { replace?: boolean }) => {
    if (`${window.location.pathname}${window.location.search}` !== nextRoute) {
      if (options?.replace) window.history.replaceState({}, '', nextRoute);
      else window.history.pushState({}, '', nextRoute);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  }, []);

  const value = useMemo(() => ({ route, match, navigate }), [match, navigate, route]);

  return (
    <RouterContext.Provider value={value}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within RouterProvider');
  }
  return context;
}
