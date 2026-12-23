import { StartupSplash } from '../components/pwa/StartupSplash';
import { AccountDetailsForm } from '../../../../packages/legacy-shared/src/components/AccountDetailsForm';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CreatorLayout } from '../layout/CreatorLayout';
import { LearnerLayout } from '../layout/LearnerLayout';
import { PublicLayout } from '../layout/PublicLayout';
import { PublicMarketingLayout } from '../layout/PublicMarketingLayout';
import { AccountHydrationFailureScreen } from '../screens/public/AccountHydrationFailureScreen';
import { useAuth } from '../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter, type AppRoute } from '../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useProjects } from '../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { AppShell } from '../components/navigation/AppShell';
import { readLmsLaunch } from '../../../../packages/infrastructure/src/client/lmsLaunch';
import { getAccountLandingRoute, getAccountWorkspaceRoutes, resolveAccountWorkspaceRoute, isCreatorRole, isLearnerRole } from '../../../../packages/domain/src/auth/accountAccess';
const MasteryDashboardScreen = lazy(() => import('../screens/learner/MasteryDashboardScreen').then(module => ({ default: module.MasteryDashboardScreen })));
const LandingScreen = lazy(() => import('../screens/public/LandingScreen').then(module => ({ default: module.LandingScreen })));
const LandingV2Screen = lazy(() => import('../screens/public/LandingV2Screen').then(module => ({ default: module.LandingV2Screen })));
const ExamplesScreen = lazy(() => import('../screens/public/ExamplesScreen').then(module => ({ default: module.ExamplesScreen })));
const PublicLessonLibraryScreen = lazy(() => import('../screens/public/PublicLessonLibraryScreen').then(module => ({ default: module.PublicLessonLibraryScreen })));
const SignInScreen = lazy(() => import('../screens/public/SignInScreen').then(module => ({ default: module.SignInScreen })));
const RegisterScreen = lazy(() => import('../screens/public/RegisterScreen').then(module => ({ default: module.RegisterScreen })));
const HomeScreen = lazy(() => import('../screens/creator/HomeScreen').then(module => ({ default: module.HomeScreen })));
const ProjectsScreen = lazy(() => import('../screens/creator/ProjectsScreen').then(module => ({ default: module.ProjectsScreen })));
const CreatorLearnersAssignmentsScreen = lazy(() => import('../screens/creator/CreatorLearnersAssignmentsScreen').then(module => ({ default: module.CreatorLearnersAssignmentsScreen })));
const NewProjectSourceScreen = lazy(() => import('../screens/creator/NewProjectSourceScreen').then(module => ({ default: module.NewProjectSourceScreen })));
const NewProjectDetailsScreen = lazy(() => import('../screens/creator/NewProjectDetailsScreen').then(module => ({ default: module.NewProjectDetailsScreen })));
const NewProjectProcessingScreen = lazy(() => import('../screens/creator/NewProjectProcessingScreen').then(module => ({ default: module.NewProjectProcessingScreen })));
const NewProjectSuccessScreen = lazy(() => import('../screens/creator/NewProjectSuccessScreen').then(module => ({ default: module.NewProjectSuccessScreen })));
const LessonWorkspaceScreen = lazy(() => import('../screens/creator/LessonWorkspaceScreen').then(module => ({ default: module.LessonWorkspaceScreen })));
const QuestionEditorScreen = lazy(() => import('../screens/creator/QuestionEditorScreen').then(module => ({ default: module.QuestionEditorScreen })));
const LearnerTranscriptScreen = lazy(() => import('../screens/learner/LearnerTranscriptScreen').then(module => ({ default: module.LearnerTranscriptScreen })));
const LearnerNotesScreen = lazy(() => import('../screens/learner/LearnerNotesScreen').then(module => ({ default: module.LearnerNotesScreen })));
const LearnerChaptersScreen = lazy(() => import('../screens/learner/LearnerChaptersScreen').then(module => ({ default: module.LearnerChaptersScreen })));
const AskAITutorScreen = lazy(() => import('../screens/learner/AskAITutorScreen').then(module => ({ default: module.AskAITutorScreen })));
const LearnerSummaryScreen = lazy(() => import('../screens/learner/LearnerSummaryScreen').then(module => ({ default: module.LearnerSummaryScreen })));
const AccountScreen = lazy(() => import('../screens/account/AccountScreen').then(module => ({ default: module.AccountScreen })));
const CreditsBillingScreen = lazy(() => import('../../../../packages/ui/billing/CreditsBillingScreen').then(module => ({ default: module.CreditsBillingScreen })));
const OrgOnboardingWizardScreen = lazy(() => import('../screens/admin/OrgOnboardingWizardScreen').then(module => ({ default: module.OrgOnboardingWizardScreen })));
const OrgAdminDashboardScreen = lazy(() => import('../screens/admin/OrgAdminDashboardScreen').then(module => ({ default: module.OrgAdminDashboardScreen })));
const WorkspaceAssessmentsScreen = lazy(() => import('../screens/admin/WorkspaceAssessmentsScreen').then(module => ({ default: module.WorkspaceAssessmentsScreen })));
const PublishedLessonsScreen = lazy(() => import('../screens/creator/PublishedLessonsScreen').then(module => ({ default: module.PublishedLessonsScreen })));
const SupportCenterScreen = lazy(() => import('../screens/support/SupportCenterScreen').then(module => ({ default: module.SupportCenterScreen })));
const LmsPlayerScreen = lazy(() => import('../screens/public/LmsPlayerScreen').then(module => ({ default: module.LmsPlayerScreen })));
const PublishedEmbedScreen = lazy(() => import('../screens/public/PublishedEmbedScreen').then(module => ({ default: module.PublishedEmbedScreen })));
const InviteRedeemScreen = lazy(() => import('../screens/public/InviteRedeemScreen').then(module => ({ default: module.InviteRedeemScreen })));
const LegalDocumentScreen = lazy(() => import('../screens/public/LegalDocumentScreen').then(module => ({ default: module.LegalDocumentScreen })));
const AboutUsScreen = lazy(() => import('../screens/public/AboutUsScreen').then(module => ({ default: module.AboutUsScreen })));
const PricingScreen = lazy(() => import('../screens/public/PricingScreen').then(module => ({ default: module.PricingScreen })));
const FirstLoginSetupScreen = lazy(() => import('../screens/public/FirstLoginSetupScreen').then(module => ({ default: module.FirstLoginSetupScreen })));
const LearnerHomeScreen = lazy(() => import('../screens/learner/LearnerHomeScreen').then(module => ({ default: module.LearnerHomeScreen })));
const LearnerActivityScreen = lazy(() => import('../screens/learner/LearnerActivityScreen').then(module => ({ default: module.LearnerActivityScreen })));
const InvitationAcceptanceScreen = lazy(() => import('../screens/public/InvitationAcceptanceScreen').then(module => ({ default: module.InvitationAcceptanceScreen })));
const SignOutScreen = lazy(() => import('../screens/public/SignOutScreen').then(module => ({ default: module.SignOutScreen })));
const CertificateDocumentScreen = lazy(() => import('../screens/public/CertificateDocument').then(module => ({ default: module.CertificateDocumentScreen })));

function AcademyRoute() {
  const href = 'https://academy.cogverseai.com' + window.location.pathname;
  useEffect(() => { window.location.replace(href); }, [href]);
  return <a href={href}>Continue to Academy</a>;
}
const AnalyticsScreen = lazy(() => import('../screens/creator/AnalyticsScreen').then((module) => ({ default: module.AnalyticsScreen })));
const AIGenerationReviewScreen = lazy(() => import('../screens/creator/AIGenerationReviewScreen').then((module) => ({ default: module.AIGenerationReviewScreen })));
const ShareExportScreen = lazy(() => import('../screens/creator/ShareExportScreen').then((module) => ({ default: module.ShareExportScreen })));
const PlatformSuperAdminScreen = lazy(() => import('../screens/admin/PlatformSuperAdminScreen').then((module) => ({ default: module.PlatformSuperAdminScreen })));
const PlatformUserDirectoryScreen = lazy(() => import('../screens/admin/PlatformUserDirectoryScreen').then((module) => ({ default: module.PlatformUserDirectoryScreen })));
const PlatformOrganizationsScreen = lazy(() => import('../screens/admin/PlatformOrganizationsScreen').then((module) => ({ default: module.PlatformOrganizationsScreen })));
const PlatformPublishedLessonsScreen = lazy(() => import('../screens/admin/PlatformPublishedLessonsScreen').then((module) => ({ default: module.PlatformPublishedLessonsScreen })));
const PlatformDemoLessonsScreen = lazy(() => import('../screens/admin/PlatformDemoLessonsScreen').then((module) => ({ default: module.PlatformDemoLessonsScreen })));
const PlatformLearnerActivityScreen = lazy(() => import('../screens/admin/PlatformLearnerActivityScreen').then((module) => ({ default: module.PlatformLearnerActivityScreen })));
const PlatformAnalyticsScreen = lazy(() => import('../screens/admin/PlatformAnalyticsScreen').then((module) => ({ default: module.PlatformAnalyticsScreen })));
const PlatformAssessmentsScreen = lazy(() => import('../screens/admin/PlatformAssessmentsScreen').then((module) => ({ default: module.PlatformAssessmentsScreen })));
const PlatformAuditLogScreen = lazy(() => import('../screens/admin/PlatformAuditLogScreen').then((module) => ({ default: module.PlatformAuditLogScreen })));
const PlatformTemplateLibraryScreen = lazy(() => import('../screens/admin/PlatformTemplateLibraryScreen').then((module) => ({ default: module.PlatformTemplateLibraryScreen })));
const PlatformBillingScreen = lazy(() => import('../screens/admin/PlatformBillingScreen').then((module) => ({ default: module.PlatformBillingScreen })));
const PlatformPaymentSettingsScreen = lazy(() => import('../screens/admin/PlatformPaymentScreen').then((module) => ({ default: module.PlatformPaymentSettingsScreen })));
const PlatformTestPaymentScreen = lazy(() => import('../screens/admin/PlatformPaymentScreen').then((module) => ({ default: module.PlatformTestPaymentScreen })));

function RouteLoading() {
  return <div className="flex min-h-[40vh] items-center justify-center text-sm font-semibold text-[#69746e]">Loading VLearn…</div>;
}

export function AppRouter() {
  const { route } = useRouter();
  return <RouteErrorBoundary key={route}><Suspense fallback={<RouteLoading />}><AppRouterContent /></Suspense></RouteErrorBoundary>;
}

function AppRouterContent() {
  // const { isAuthenticated, isLoading, sessionExpired, user, persona } = useAuth();
  const {
    isAuthenticated,
    isLoading,
    hydrationStatus,
    sessionExpired,
    user,
    isSuperAdmin,
    accountAccess,
    needsOnboarding,
    publishedLearnerDeploymentId,
    userProfile,
    pendingInvitation,
    emailVerificationRequired,
  } = useAuth();
  
  const routingBlocked = isLoading || hydrationStatus === 'failed';
  const { match, navigate, route } = useRouter();
  const { projects, templates, ensureProject, libraryLoading, libraryError, retryLibrary } = useProjects();
  const [projectError, setProjectError] = useState<{ id: string; message: string } | null>(null);
  const [projectRetry, setProjectRetry] = useState(0);
  const projectId = "projectId" in match ? match.projectId : null;
  const projectReady = !projectId || projects.some(project => project.id === projectId) || templates.some(project => project.id === projectId);
  useEffect(() => {
    if (!projectId || projectReady || libraryLoading || !isAuthenticated || routingBlocked || sessionExpired) return;
    let cancelled = false;
    setProjectError(null);
    void ensureProject(projectId).catch(error => { if (!cancelled) setProjectError({ id: projectId, message: error instanceof Error ? error.message : "Unable to open the lesson." }); });
    return () => { cancelled = true; };
  }, [projectId, projectReady, libraryLoading, isAuthenticated, routingBlocked, sessionExpired, ensureProject, projectRetry]);
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess.role);
  const workspaceRoute = resolveAccountWorkspaceRoute(accountAccess.role, route);
  const workspaceRedirectPending = !routingBlocked && isAuthenticated && !sessionExpired && workspaceRoute !== route;
  const isPlatformAdminAccount = isSuperAdmin || userProfile?.accountRole === 'platform_admin' || accountAccess.role === 'platform_admin';
  const hasUnverifiedPasswordEmail = Boolean(
    user && !user.emailVerified,
  );
  const verificationPending = emailVerificationRequired || hasUnverifiedPasswordEmail;

  // If user is authenticated and session is active, redirect away from public/auth landing pages directly to Home
  useEffect(() => {
    if (workspaceRedirectPending) {
      navigate(workspaceRoute as AppRoute, { replace: true });
      return;
    }
    if (!routingBlocked && verificationPending && route !== '/auth/register') {
      navigate('/auth/register', { replace: true });
      return;
    }
    if (!routingBlocked && isAuthenticated && !sessionExpired && userProfile) {
      if (route.startsWith('/invite/') || route.startsWith('/embed/')) return;
      const authReturn = sessionStorage.getItem('vlearn.authReturn');
      if (route.startsWith('/auth/') && authReturn && /^\/embed\/[A-Za-z0-9_-]+$/.test(authReturn)) {
        sessionStorage.removeItem('vlearn.authReturn'); navigate(authReturn as AppRoute, { replace: true }); return;
      }
      if (publishedLearnerDeploymentId && route === '/auth/setup') {
        navigate(`/embed/${publishedLearnerDeploymentId}` as AppRoute, { replace: true });
        return;
      }
      if (route === '/auth/setup' && isPlatformAdminAccount) {
        navigate('/admin/platform', { replace: true });
        return;
      }
      if (route === '/auth/setup' && userProfile.onboardingCompleted) {
        navigate(getAccountLandingRoute(isPlatformAdminAccount ? 'platform_admin' : accountAccess.role), { replace: true });
        return;
      }
      if (isPlatformAdminAccount && route === '/app/home') {
        navigate('/admin/platform');
        return;
      }
      if (pendingInvitation && route !== '/auth/invitation') {
        navigate('/auth/invitation');
        return;
      }
      if (needsOnboarding && route !== '/auth/setup' && route !== '/auth/invitation' && route !== '/app/org/onboard') {
        navigate('/auth/setup');
        return;
      }
      // Keep newly-created users on the verification form. The verification
      // flag is intentionally set while Firebase still considers the user
      // authenticated, so this redirect must not treat /auth/register as a
      // completed auth flow.
      if (!verificationPending && (route === '/' || route === '/v1' || route === '/v2' || (route.startsWith('/auth/') && route !== '/auth/setup' && route !== '/auth/sign-out' && route !== '/auth/invitation' && !needsOnboarding))) {
        navigate(getAccountLandingRoute(isPlatformAdminAccount ? 'platform_admin' : accountAccess.role));
      }
    }
  }, [workspaceRedirectPending, workspaceRoute, workspaceRoutes.home, workspaceRoutes.learn, workspaceRoutes.support, accountAccess.role, routingBlocked, isAuthenticated, isPlatformAdminAccount, navigate, needsOnboarding, pendingInvitation, projects, publishedLearnerDeploymentId, route, sessionExpired, userProfile, verificationPending]);

  // The legacy Settings screen has been retired; Account and organization
  // setup provide the remaining useful settings surfaces.
  useEffect(() => {
    if (!routingBlocked && route === '/app/settings') {
      navigate(workspaceRoutes.home);
    }
  }, [workspaceRedirectPending, workspaceRoute, workspaceRoutes.home, workspaceRoutes.learn, workspaceRoutes.support, routingBlocked, navigate, route]);

  useEffect(() => {
    if (routingBlocked || workspaceRedirectPending || !isAuthenticated || sessionExpired || !isLearnerRole(accountAccess.role)) return;
    const isAllowedLearnerRoute =
      match.route === workspaceRoutes.learn ||
      match.route === workspaceRoutes.library ||
      match.route === workspaceRoutes.activity ||
      match.route === '/app/account' ||
      match.route === '/app/mastery' || match.route === '/app/python-lab' ||
      match.route === workspaceRoutes.support ||
      // A learner on an individual account owns their personal AI-credit balance.
      // Organization learners do not receive this permission, so they remain in
      // the learning area and cannot open billing.
      (match.route === '/app/account/billing' && accountAccess.permissions.canManageBilling) ||
      match.kind === 'learner' ||
      match.kind === 'learner-lesson' ||
      match.kind === 'embed' ||
      match.kind === 'invite' ||
      match.kind === 'legal';
    if (match.route.startsWith('/app') && !isAllowedLearnerRoute) {
      navigate(workspaceRoutes.learn);
    }
  }, [workspaceRedirectPending, workspaceRoute, workspaceRoutes.home, workspaceRoutes.learn, workspaceRoutes.support, accountAccess.permissions.canManageBilling, accountAccess.role, isAuthenticated, routingBlocked, match, navigate, projects, sessionExpired]);

  useEffect(() => {
    if (routingBlocked || workspaceRedirectPending || !isAuthenticated || sessionExpired || isLearnerRole(accountAccess.role)) return;
    if (isPlatformAdminAccount && (route === '/app/org/admin' || route === '/app/org/admin/users') && !window.location.search.includes('orgId=')) {
      navigate('/admin/platform');
      return;
    }
    if ((route === '/app/account/billing' || route === '/app/org/admin/billing') && !accountAccess.permissions.canManageBilling) {
      navigate(workspaceRoutes.home);
      return;
    }
    if (
      (route === '/app/org/admin' || route === '/app/org/admin/users') &&
      !accountAccess.permissions.canManageOrganization &&
      !accountAccess.permissions.canInviteLearners
    ) {
      navigate(workspaceRoutes.home);
      return;
    }
    const canStartOrganization = accountAccess.scope === 'individual' && isCreatorRole(accountAccess.role);
    if (route === '/app/org/onboard' && !accountAccess.permissions.canManageOrganization && !canStartOrganization) {
      navigate(workspaceRoutes.home);
      return;
    }
    if (route === '/app/analytics' && !accountAccess.permissions.canViewAnalytics) {
      navigate(workspaceRoutes.home);
      return;
    }
    if (['/app/assessments', '/app/org/assessments', '/app/published-lessons', '/app/org/published-lessons'].includes(route) && !isCreatorRole(accountAccess.role) && accountAccess.role !== 'organization_admin' && accountAccess.role !== 'platform_admin') {
      navigate(workspaceRoutes.home);
      return;
    }
    if (
      (route === '/app/projects/new/source' ||
        route === '/app/projects/new/details' ||
        route === '/app/projects/new/processing' ||
        route === '/app/projects/new/success') &&
      !accountAccess.permissions.canCreateLessons
    ) {
      navigate(workspaceRoutes.home);
    }
  }, [workspaceRedirectPending, workspaceRoute, workspaceRoutes.home, workspaceRoutes.learn, workspaceRoutes.support, accountAccess, isAuthenticated, routingBlocked, isPlatformAdminAccount, navigate, route, sessionExpired]);

  // Keep learners out of creator editor routes. Project ownership itself is
  // enforced by Firestore/server operations; comparing an older project's
  // client-side creatorId here can incorrectly eject a legitimate creator.
  useEffect(() => {
    if (!routingBlocked && !workspaceRedirectPending && isAuthenticated && match.kind === 'editor') {
      if (!accountAccess.permissions.canEditLessons) {
        console.warn('Unauthorized editor access blocked by RBAC. Redirecting to learner mode.');
        navigate(workspaceRoutes.learn);
      }
    }
  }, [workspaceRedirectPending, workspaceRoutes.learn, accountAccess.permissions.canEditLessons, routingBlocked, isAuthenticated, match, navigate]);

  const isProtectedRoute = match.route.startsWith('/app') || match.route.startsWith('/admin/platform');
  const shouldRedirectForVerification = !routingBlocked && verificationPending && match.kind !== 'auth';
  const shouldRedirectForAuthentication = !routingBlocked && (!isAuthenticated || sessionExpired) && isProtectedRoute;
  const shouldRedirectPlatformRoute = !routingBlocked && isAuthenticated && !sessionExpired && match.route.startsWith('/admin/platform') && !isPlatformAdminAccount;
  const shouldRedirectPlatformBilling = !routingBlocked && isAuthenticated && !sessionExpired && match.route === '/admin/platform/billing' && !isPlatformAdminAccount;
  const shouldRedirectPlatformSetup = !routingBlocked && isAuthenticated && !sessionExpired && isPlatformAdminAccount && match.route === '/auth/setup';

  useEffect(() => {
    if (shouldRedirectForVerification) {
      navigate('/auth/register', { replace: true });
    } else if (shouldRedirectForAuthentication) {
      navigate('/auth/sign-in', { replace: true });
    } else if (shouldRedirectPlatformRoute) {
      navigate(workspaceRoutes.home, { replace: true });
    } else if (shouldRedirectPlatformBilling || shouldRedirectPlatformSetup) {
      navigate('/admin/platform', { replace: true });
    }
  }, [workspaceRedirectPending, workspaceRoute, workspaceRoutes.home, workspaceRoutes.learn, workspaceRoutes.support, navigate, shouldRedirectForAuthentication, shouldRedirectForVerification, shouldRedirectPlatformBilling, shouldRedirectPlatformRoute, shouldRedirectPlatformSetup]);

  if (hydrationStatus === 'failed') return <AccountHydrationFailureScreen />;
  // Accepting an invitation refreshes claims/profile and temporarily sets
  // account loading. Preserve the screen's accepted/recovery state until it
  // finishes that refresh and navigates to the assigned workspace.
  if (route === '/auth/invitation' && isAuthenticated && !sessionExpired && !verificationPending) {
    return <InvitationAcceptanceScreen />;
  }

  if (
    workspaceRedirectPending ||
    (routingBlocked && (match.route.startsWith('/app') || route.startsWith('/auth/'))) ||
    (isAuthenticated && !sessionExpired && !userProfile && (match.route.startsWith('/app') || route === '/auth/setup' || route === '/auth/invitation'))
  ) {
    return (
      <StartupSplash signingIn={isLoading} />
    );
  }
  
  if (isAuthenticated && user && userProfile && !verificationPending && !userProfile.profileDetailsCompleted) return <main className="mx-auto max-w-lg p-6"><AccountDetailsForm /></main>;
  if (shouldRedirectForVerification || shouldRedirectForAuthentication || shouldRedirectPlatformRoute || shouldRedirectPlatformBilling || shouldRedirectPlatformSetup) return null;
  // Do not render an intermediate creator page while the account destination
  // is still being resolved. This prevents the visible /app/home -> setup or
  // invitation flicker after sign-in.
  const resolvingAccountDestination = isAuthenticated && !sessionExpired && Boolean(userProfile) && (
    ((route === '/app/home' || route === '/app/org/home') && (needsOnboarding || Boolean(pendingInvitation) || isPlatformAdminAccount)) ||
    ((needsOnboarding || Boolean(pendingInvitation)) && match.kind !== 'invite' && match.kind !== 'embed' && route !== '/auth/setup' && route !== '/auth/invitation' && !(needsOnboarding && !pendingInvitation && route === '/app/org/onboard'))
  );
  if (resolvingAccountDestination) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F5F5] text-[#101010]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-3 border-[#fc7303]/20 border-t-[#fc7303] rounded-full animate-spin" />
          <span className="text-xs font-semibold text-[#5A606A]">Preparing your VLearn workspace...</span>
        </div>
      </div>
    );
  }
  if (projectId && !projectReady) {
    const error = projectError?.id === projectId ? projectError.message : libraryError;
    if (error) return <main className="p-8"><p role="alert">{error}</p><button type="button" onClick={() => { if (libraryError) retryLibrary(); setProjectRetry(current => current + 1); }}>Retry opening lesson</button></main>;
    return <RouteLoading />;
  }
  if (match.kind === 'embed') {
    const lmsLaunch = readLmsLaunch();
    if (lmsLaunch) return <LmsPlayerScreen key={`${match.deploymentId}:${lmsLaunch.token}`} deploymentId={match.deploymentId} launch={lmsLaunch} />;
    return <PublishedEmbedScreen deploymentId={match.deploymentId} />;
  }
  if (match.kind === 'learner-lesson') {
    return <AppShell><LearnerLayout>{isCreatorRole(accountAccess.role) && <button type="button" onClick={() => navigate(workspaceRoutes.home)} className="mb-4 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/15">Back to creator dashboard</button>}<PublishedEmbedScreen key={match.deploymentId} deploymentId={match.deploymentId} /></LearnerLayout></AppShell>;
  }

  if (match.kind === 'demo') {
    return <PublishedEmbedScreen deploymentId={match.deploymentId} demo />;
  }

  if (match.kind === 'examples') {
    return <PublicMarketingLayout><ExamplesScreen slug={match.slug} /></PublicMarketingLayout>;
  }
  if (match.kind === 'public-library') {
    return <PublicMarketingLayout><PublicLessonLibraryScreen /></PublicMarketingLayout>;
  }

  if (match.kind === 'invite') {
    return <InviteRedeemScreen token={match.token} />;
  }

  if (match.kind === 'legal') {
    return <LegalDocumentScreen document={match.route.slice(1) as 'privacy' | 'terms' | 'security'} />;
  }

  if (match.kind === 'about') {
    return <PublicMarketingLayout><AboutUsScreen /></PublicMarketingLayout>;
  }
  if (match.kind === 'pricing') return <PublicMarketingLayout><PricingScreen /></PublicMarketingLayout>;

  if (match.kind === 'certificate') {
    return <CertificateDocumentScreen certificateId={match.certificateId} />;
  }

  const publicScreens: Record<string, React.ReactNode> = {
    '/': <LandingScreen />,
    '/v1': <LandingScreen />,
    '/v2': <LandingV2Screen />,
    '/auth/sign-in': <SignInScreen />,
    '/auth/sign-out': <SignOutScreen />,
    '/auth/invitation': <InvitationAcceptanceScreen />,
    '/auth/register': <RegisterScreen />,
    '/auth/setup': <FirstLoginSetupScreen />,
  };

  if (match.kind === 'landing' || match.kind === 'auth') {
    return <PublicLayout>{isLoading && <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-[#17231f] px-5 py-3 text-sm font-semibold text-white shadow-lg"><span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />Checking your saved session…</div>}{publicScreens[match.route] || <LandingScreen />}</PublicLayout>;
  }

  const creatorScreens: Record<string, React.ReactNode> = {
    '/app/learning-activity': <LearnerActivityScreen />,
    '/app/org/learning-activity': <LearnerActivityScreen />,
    '/app/home': <HomeScreen />,
    '/app/org/home': <HomeScreen />,
    '/app/learn': <LearnerHomeScreen personalOnly={isCreatorRole(accountAccess.role)} />,
    '/app/org/learn': <LearnerHomeScreen personalOnly={isCreatorRole(accountAccess.role)} />,
    '/app/lesson-library': <LearnerHomeScreen key="catalog" catalog />,
    '/app/org/lesson-library': <LearnerHomeScreen key="catalog" catalog />,
    '/app/projects': <ProjectsScreen />,
    '/app/analytics': <AnalyticsScreen />,
    '/app/published-lessons': isCreatorRole(accountAccess.role) || accountAccess.role === 'organization_admin' ? <PublishedLessonsScreen /> : null,
    '/app/org/published-lessons': isCreatorRole(accountAccess.role) || accountAccess.role === 'organization_admin' ? <PublishedLessonsScreen /> : null,
    '/app/assessments': isCreatorRole(accountAccess.role) || accountAccess.role === 'organization_admin' || accountAccess.role === 'platform_admin' ? <WorkspaceAssessmentsScreen /> : null,
    '/app/org/assessments': isCreatorRole(accountAccess.role) || accountAccess.role === 'organization_admin' || accountAccess.role === 'platform_admin' ? <WorkspaceAssessmentsScreen /> : null,
    '/app/projects/new/source': <NewProjectSourceScreen />,
    '/app/projects/new/details': <NewProjectDetailsScreen />,
    '/app/projects/new/processing': <NewProjectProcessingScreen />,
    '/app/projects/new/success': <NewProjectSuccessScreen />,
    '/app/account': <AccountScreen />,
    '/app/account/billing': <CreditsBillingScreen />,
    '/app/org/admin/billing': <CreditsBillingScreen />,
    '/app/mastery': <MasteryDashboardScreen />,
    '/app/support': <SupportCenterScreen />,
    '/app/org/support': <SupportCenterScreen />,
    '/app/org/onboard': <OrgOnboardingWizardScreen />,
    '/app/org/admin': isCreatorRole(accountAccess.role) ? <CreatorLearnersAssignmentsScreen /> : <OrgAdminDashboardScreen />,
    '/app/org/admin/users': <OrgAdminDashboardScreen />,
    '/app/org/admin/learners': <CreatorLearnersAssignmentsScreen />,
    '/admin/platform': <PlatformSuperAdminScreen />,
    '/admin/platform/users': <PlatformUserDirectoryScreen />,
    '/admin/platform/organizations': <PlatformOrganizationsScreen />,
    '/admin/platform/lessons': <PlatformPublishedLessonsScreen />,
    '/admin/platform/demos': <PlatformDemoLessonsScreen />,
    '/admin/platform/demos/new': <PlatformDemoLessonsScreen create />,
    '/admin/platform/activity': <PlatformLearnerActivityScreen />,
    '/admin/platform/analytics': <PlatformAnalyticsScreen />,
    '/admin/platform/assessments': <PlatformAssessmentsScreen />,
    '/admin/platform/audit': <PlatformAuditLogScreen />,
    '/admin/platform/templates': <PlatformTemplateLibraryScreen />,
    '/admin/platform/billing': <PlatformBillingScreen />,
    '/admin/platform/payments/settings': <PlatformPaymentSettingsScreen />,
    '/admin/platform/payments/test': <PlatformTestPaymentScreen />,
  };

  if (match.kind === 'learner') {
    if (match.section === 'overview') {
      return (
        <AppShell>
          <CreatorLayout>
            <LessonWorkspaceScreen learnerOnly />
          </CreatorLayout>
        </AppShell>
      );
    }

    const learnerScreens: Record<Exclude<typeof match.section, 'overview'>, React.ReactNode> = {
      transcript: <LearnerTranscriptScreen />,
      notes: <LearnerNotesScreen />,
      chapters: <LearnerChaptersScreen />,
      'ask-ai': <AskAITutorScreen />,
      summary: <LearnerSummaryScreen />,
    };

    return (
      <AppShell>
        <LearnerLayout>{learnerScreens[match.section]}</LearnerLayout>
      </AppShell>
    );
  }

  if (match.kind === 'project-overview') {
    return <LessonWorkspaceScreen defaultTab="questions" />;
  }

  if (match.kind === 'project-share') {
    return (
      <AppShell>
        <CreatorLayout>
          <ShareExportScreen />
        </CreatorLayout>
      </AppShell>
    );
  }

  if (match.kind === 'editor') {
    if (
      match.section === 'timeline' ||
      match.section === 'questions' ||
      match.section === 'chapters' ||
      match.section === 'notes' ||
      match.section === 'ai-setup'
    ) {
      return (
        <AppShell>
          <CreatorLayout>
            <LessonWorkspaceScreen defaultTab={match.section === 'timeline' ? 'questions' : match.section === 'ai-setup' ? 'generate' : match.section} insideAppShell />
          </CreatorLayout>
        </AppShell>
      );
    }

    const editorScreens = {
      'question-new': <QuestionEditorScreen />,
      'ai-review': <AIGenerationReviewScreen />,
    };

    return (
      <AppShell>
          <CreatorLayout><Suspense fallback={<RouteLoading />}>{editorScreens[match.section]}</Suspense></CreatorLayout>
      </AppShell>
    );
  }

  if (match.kind === 'creator-static') {
    return (
      <AppShell>
        <CreatorLayout><Suspense fallback={<RouteLoading />}>{creatorScreens[match.route] || <HomeScreen />}</Suspense></CreatorLayout>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <CreatorLayout>
        <div className="p-8 text-center space-y-4">
          <p className="text-sm text-[#5A606A]">Page not found.</p>
          <button
            type="button"
            className="px-4 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
            onClick={() => navigate(workspaceRoutes.home)}
          >
            Go to Home
          </button>
        </div>
      </CreatorLayout>
    </AppShell>
  );
}
