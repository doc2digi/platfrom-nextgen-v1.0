import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from '../../packages/legacy-shared/src/app/providers/AuthProvider';
import { RouterProvider, useRouter } from '../../packages/legacy-shared/src/app/providers/RouterProvider';
import { AcademyFooter } from './src/AcademyFooter';
import { PythonLabWelcome } from './src/python-lab/PythonLabWelcome';
import { OrganizationInvitation } from './src/OrganizationInvitation';
import { OrganizationOnboarding } from './src/OrganizationOnboarding';
import { AcademyWorkspaceWelcome } from './src/AcademyWorkspaceWelcome';
import { AcademyNavigation } from './src/AcademyNavigation';
import { AcademyProfileSetup, AcademySetupHeader, AcademyDashboard } from './src/AcademyProfileSetup';
import { AcademyLoading } from './src/AcademyLoading';
import { AcademyMarketingHome } from './src/AcademyMarketingHome';
import { AcademyCourseCatalogue } from './src/AcademyCourseCatalogue';
const SignIn = lazy(() => import("./src/AcademyAuthScreen").then(m => ({ default: m.AcademyAuthScreen })));
const Access = lazy(() => import('./src/AcademyAccess').then(module => ({ default: module.AcademyAccess })));
import '../../packages/legacy-shared/src/app/styles/globals.css';
import './style.css';
const CapsuleLibrary = lazy(() => import('./src/capsules/Capsules').then(m => ({default:m.CapsuleLibrary})));
const CapsulePlayer = lazy(() => import('./src/capsules/Capsules').then(m => ({default:m.CapsulePlayer})));
const AILabs = lazy(() => import('./src/labs/AILabs'));
const InteractiveStudio = lazy(() => import('./src/interactive-studio/InteractiveStudio'));
const Studio = lazy(() => import('./src/studio/AcademyStudio').then(m => ({ default: m.AcademyStudio })));
const Python = lazy(() =>
  import('./src/python-lab/PythonLabScreen').then((m) => ({
    default: m.PythonLabScreen,
  })),
);
const Billing = lazy(() =>
  import('../../packages/ui/billing/CreditsBillingScreen').then((m) => ({
    default: m.CreditsBillingScreen,
  })),
);
export function Academy() {
  const { route: currentRoute, navigate } = useRouter();
  const route: string = currentRoute;
  useEffect(() => {
    document.title = route === '/' ? 'AI Education | CogverseAI Academy' : route === '/app/courses' ? 'Courses | CogverseAI Academy' : 'CogverseAI Academy';
  }, [route]);
  const { user, needsOnboarding, error: authError, accountAccess, signOut, isLoading, hydrationError, retryAccountHydration } = useAuth();
  const [error, setError] = useState('');
  const [authPending, setAuthPending] = useState(false);
  const managementRoute = route === '/admin/platform' || route.startsWith('/admin/platform/') || ['/app/org/admin', '/app/support', '/app/org/support'].includes(route);
  const protectedRoute = managementRoute || ['/setup', '/dashboard', '/app/home', '/app/org/onboard', '/app/python-lab', '/app/account/billing', '/app/studio', '/app/interactive-studio', '/app/learning-capsules', '/app/capsule', '/app/ai-labs'].includes(route);
  const sharedPage = new URLSearchParams(location.search).has('author') && new URLSearchParams(location.search).has('page') && new URLSearchParams(location.search).has('course');
  const denied = Boolean(user && (((route === '/app/interactive-studio' || route === '/app/learning-capsules' || (route === '/app/studio' && !sharedPage)) && !accountAccess.permissions.canCreateLessons) ||
    (route === '/app/account/billing' && !accountAccess.permissions.canManageBilling) ||
    (managementRoute && !['platform_admin', 'platform_support', 'organization_admin', 'organization_support'].includes(accountAccess.role)) ||
    ((route === '/admin/platform' || route.startsWith('/admin/platform/')) && accountAccess.scope !== 'platform') ||
    (route === '/admin/platform/organizations/new' && !accountAccess.permissions.canManagePlatform) ||
    (route === '/app/org/onboard' && !accountAccess.role.startsWith('individual_')) ||
    ((route === '/app/org/admin' || route === '/app/org/support') && accountAccess.scope !== 'organization')));
  async function authenticate() {
    if (authPending) return;
    setAuthPending(true);
    setError('');
    try { if (user) { await signOut(); navigate('/', { replace: true }); } else { sessionStorage.setItem('academy.authReturn', location.pathname + location.search + location.hash); navigate('/auth/sign-in'); } }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Sign-in could not finish.'); }
    finally { setAuthPending(false); }
  }
  const authRoute = route === '/auth/sign-in' || route === '/auth/register';
  const setupRoute = route === '/setup' || route === '/auth/setup';
  useEffect(() => {
    if (isLoading || hydrationError) return;
    if (route === '/' && new URLSearchParams(location.search).has('catalog')) { navigate('/app/courses', { replace: true }); return; }
    if (!user) { if (setupRoute) navigate('/auth/sign-in', { replace: true }); return; }
    if (needsOnboarding && route !== '/auth/invitation') {
      if (route !== '/setup') navigate('/setup', { replace: true });
      return;
    }
    const dashboardAlias = route === '/app/home';
    if (!authRoute && !setupRoute && !dashboardAlias) return;
    const destination = sessionStorage.getItem('academy.authReturn');
    sessionStorage.removeItem('academy.authReturn');
    if (destination && /^\/app\/capsule\?id=[a-f0-9-]{36}$/.test(destination)) { navigate(destination as import('../../packages/legacy-shared/src/app/providers/RouterProvider').NavigableRoute, {replace:true}); return; }
    if (destination && /^\/app\/ai-labs(?:\?lab=[a-z0-9-]+)?$/.test(destination)) { navigate(destination as import('../../packages/legacy-shared/src/app/providers/RouterProvider').NavigableRoute, {replace:true}); return; }
    navigate('/dashboard', { replace: true });
  }, [authRoute, setupRoute, route, user, isLoading, hydrationError, needsOnboarding, navigate]);
  if (authRoute && !hydrationError && !needsOnboarding) return <Suspense fallback={<AcademyLoading label="Opening sign-in…"/>}>{user || isLoading ? <AcademyLoading label="Preparing your Academy workspace…"/> : <SignIn product="academy" register={route === '/auth/register'} onHome={() => { sessionStorage.removeItem('academy.authReturn'); navigate('/', { replace: true }); }}/>}</Suspense>;
  if (setupRoute && (!user || isLoading || !needsOnboarding)) return <AcademyLoading label="Preparing your Academy workspace..."/>;
  const pythonWelcome = route === '/app/python-lab' && !user;
  const studioWelcome = route === '/app/studio' && !user;
  const learningWelcome = pythonWelcome || studioWelcome;
  const onboarding = Boolean(user && needsOnboarding && !isLoading && !hydrationError && route !== '/auth/invitation');
  const standalonePlayer = Boolean(user && !onboarding && route === '/app/capsule');
  const workspace = Boolean(user && !onboarding && route !== '/' && !standalonePlayer);
  return <div className={`academy${learningWelcome ? ' academy--code-entry' : ''}${workspace ? ' academy--signed-in' : ''}${onboarding ? ' academy--setup' : ''}`}>
    {onboarding ? <AcademySetupHeader busy={authPending} onSignOut={() => void authenticate()}/> : standalonePlayer ? null : <AcademyNavigation route={route} workspace={workspace} signedIn={Boolean(user && !isLoading && !hydrationError)} access={accountAccess} busy={isLoading || authPending} onAuth={() => void authenticate()}/>}
    <div className={`academy-workspace-content${user && !standalonePlayer ? ' academy-workspace-content--with-footer' : ''}`}>
    <div className="academy-page-body">
    {(error || authError) && <p className="academy-message" role="alert">{error || authError}</p>}
    {hydrationError ? <main className="academy-catalog"><h1>Your account needs attention</h1><p role="alert">{hydrationError}</p><button className="academy-button" onClick={() => void retryAccountHydration().catch(e => setError(e.message))}>Retry loading account</button></main> :
      (protectedRoute || user) && isLoading ? <AcademyLoading label="Preparing your Academy workspace…"/> :
      onboarding ? <AcademyProfileSetup/> :
      route === '/auth/invitation' ? <OrganizationInvitation signIn={() => void authenticate()} busy={authPending || isLoading} error={error} /> :
      pythonWelcome ? <PythonLabWelcome onSignIn={() => void authenticate()} busy={authPending} error={error} /> :
      studioWelcome ? <AcademyWorkspaceWelcome variant="studio" onSignIn={() => void authenticate()} busy={authPending} error={error}/> :
      protectedRoute && !user ? <main className="academy-catalog"><p className="academy-eyebrow">Your learning workspace</p><h1>{route==='/app/capsule'?'Open your learning capsule':'Pick up where you left off.'}</h1><p>{route==='/app/capsule'?'Sign in to start learning. You will return to this capsule.':'Sign in to open your workspace and save your learning progress.'}</p><button className="academy-button" onClick={() => void authenticate()} disabled={authPending}>{authPending ? 'Please wait…' : 'Sign in'}</button><a className="academy-secondary" href="/app/courses">Explore courses</a></main> :
      denied ? <main className="academy-catalog"><h1>Access restricted</h1><p>Your Academy role does not allow access to this workspace. Contact your administrator if your access needs updating.</p><a href="/app/courses">Return to courses</a></main> :
      <Suspense fallback={<AcademyLoading label="Opening your workspace…"/>}>
        {(route === '/dashboard' || route === '/app/home') ? <AcademyDashboard/> : route === '/app/org/onboard' ? <OrganizationOnboarding/> : managementRoute ? <Access key={`${user?.uid}:${accountAccess.role}:${accountAccess.orgId}:${route}`}/> : route === '/app/learning-capsules' ? <CapsuleLibrary key={user?.uid}/> : route === '/app/capsule' ? <CapsulePlayer key={location.search}/> : route === '/app/ai-labs' ? <AILabs key={user?.uid}/> : route === '/app/interactive-studio' ? <InteractiveStudio key={user?.uid+':'+(accountAccess.orgId??'')} canShareInstitution={accountAccess.scope==='organization' && accountAccess.permissions.canPublishLessons} canSharePlatform={accountAccess.permissions.canManagePlatform}/> : route === '/app/studio' ? <Studio/> : route === '/app/python-lab' ? <Python/> : route === '/app/account/billing' ? <Billing/> :
          route === '/' ? <AcademyMarketingHome signedIn={Boolean(user)}/> :
          route !== '/app/courses' ? <main className="academy-catalog"><h1>Page unavailable</h1><a href="/app/courses">Return to courses</a></main> :
          <AcademyCourseCatalogue key={`${user?.uid}:${accountAccess.orgId}`}/>}
      </Suspense>}
    </div>
    {!standalonePlayer&&<AcademyFooter compact={Boolean(user)} />}
    </div>
  </div>;
}
const root = createRoot(document.getElementById('root')!);
if (import.meta.env.DEV && window.location.pathname === '/dev/runtime-lab') {
  const RuntimeLab = lazy(() => import('./src/runtime-lab/RuntimeLab'));
  root.render(<Suspense fallback={<p>Opening Runtime Test Lab…</p>}><RuntimeLab/></Suspense>);
} else if (import.meta.env.DEV && window.location.pathname === '/dev/interactive-studio') {
  const DevInteractiveStudio = lazy(() => import('./src/interactive-studio/DevInteractiveStudio'));
  root.render(<Suspense fallback={<p>Opening local Interactive Studio…</p>}><DevInteractiveStudio/></Suspense>);
} else root.render(
  <RouterProvider>
    <AuthProvider initialDemoPersona="student">
      <Academy />
    </AuthProvider>
  </RouterProvider>,
);
