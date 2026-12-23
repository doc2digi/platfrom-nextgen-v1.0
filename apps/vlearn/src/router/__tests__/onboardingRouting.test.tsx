import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { buildAccountAccess, type AccountRole } from '../../../../../packages/domain/src/auth/accountAccess';
vi.mock('../../screens/admin/WorkspaceAssessmentsScreen', () => ({ WorkspaceAssessmentsScreen: () => <div>WorkspaceAssessmentsScreen</div> }));
vi.mock('../../screens/creator/PublishedLessonsScreen', () => ({ PublishedLessonsScreen: () => <div>PublishedLessonsScreen</div> }));
const mocks = vi.hoisted(() => ({ status: 'resolved' as 'loading' | 'resolved' | 'failed', retry: vi.fn(), signOut: vi.fn(), route: '/app/org/onboard', loading: false, role: 'individual_creator' as AccountRole, onboarding: true, navigate: vi.fn() }));
vi.mock('../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ isAuthenticated: true, isLoading: mocks.loading, hydrationStatus: mocks.status, hydrationError: 'Account service unavailable', retryAccountHydration: mocks.retry, signOut: mocks.signOut, sessionExpired: false, user: { uid: 'new', emailVerified: true }, persona: 'educator', isSuperAdmin: false, accountAccess: buildAccountAccess({ role: mocks.role, orgId: mocks.role.startsWith('organization_') ? 'org' : undefined, persona: 'educator' }), needsOnboarding: mocks.onboarding, userProfile: { profileDetailsCompleted: true, onboardingCompleted: !mocks.onboarding }, pendingInvitation: null }) }));
vi.mock('../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ route: mocks.route, match: /\/learn\/[^/]+$/.test(mocks.route) ? { route: mocks.route, kind: 'learner-lesson', deploymentId: mocks.route.split('/').pop() } : { route: mocks.route, kind: 'creator-static' }, navigate: mocks.navigate }) }));
vi.mock('../../../../../packages/legacy-shared/src/app/providers/ProjectProvider', () => ({ useProjects: () => ({ projects: [] }) }));
vi.mock('../../../../../packages/infrastructure/src/client/rbacService', () => ({ getPermissionsForUser: vi.fn() }));
vi.mock('../../layout/CreatorLayout', () => ({ CreatorLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock('../../layout/LearnerLayout', () => ({ LearnerLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock('../../layout/PublicLayout', () => ({ PublicLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock('../../layout/PublicMarketingLayout', () => ({ PublicMarketingLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock('../../components/navigation/AppShell', () => ({ AppShell: ({ children }: any) => <div>{children}</div> }));
vi.mock('../../screens/public/LandingScreen', () => ({ LandingScreen: () => <div>LandingScreen</div> }));
vi.mock('../../screens/public/LandingV2Screen', () => ({ LandingV2Screen: () => <div>LandingV2Screen</div> }));
vi.mock('../../screens/public/ExamplesScreen', () => ({ ExamplesScreen: () => <div>ExamplesScreen</div> }));
vi.mock('../../screens/public/SignInScreen', () => ({ SignInScreen: () => <div>SignInScreen</div> }));
vi.mock('../../screens/public/RegisterScreen', () => ({ RegisterScreen: () => <div>RegisterScreen</div> }));
vi.mock('../../screens/creator/HomeScreen', () => ({ HomeScreen: () => <div>HomeScreen</div> }));
vi.mock('../../screens/creator/components/MyLearningSection', () => ({ MyLearningSection: () => <div>MyLearningSection</div> }));
vi.mock('../../screens/creator/ProjectsScreen', () => ({ ProjectsScreen: () => <div>ProjectsScreen</div> }));
vi.mock('../../screens/creator/CreatorLearnersAssignmentsScreen', () => ({ CreatorLearnersAssignmentsScreen: () => <div>CreatorLearnersAssignmentsScreen</div> }));
vi.mock('../../screens/creator/NewProjectSourceScreen', () => ({ NewProjectSourceScreen: () => <div>NewProjectSourceScreen</div> }));
vi.mock('../../screens/creator/NewProjectDetailsScreen', () => ({ NewProjectDetailsScreen: () => <div>NewProjectDetailsScreen</div> }));
vi.mock('../../screens/creator/NewProjectProcessingScreen', () => ({ NewProjectProcessingScreen: () => <div>NewProjectProcessingScreen</div> }));
vi.mock('../../screens/creator/NewProjectSuccessScreen', () => ({ NewProjectSuccessScreen: () => <div>NewProjectSuccessScreen</div> }));
vi.mock('../../screens/creator/LessonWorkspaceScreen', () => ({ LessonWorkspaceScreen: () => <div>LessonWorkspaceScreen</div> }));
vi.mock('../../screens/creator/QuestionEditorScreen', () => ({ QuestionEditorScreen: () => <div>QuestionEditorScreen</div> }));
vi.mock('../../screens/learner/LearnerTranscriptScreen', () => ({ LearnerTranscriptScreen: () => <div>LearnerTranscriptScreen</div> }));
vi.mock('../../screens/learner/LearnerNotesScreen', () => ({ LearnerNotesScreen: () => <div>LearnerNotesScreen</div> }));
vi.mock('../../screens/learner/LearnerChaptersScreen', () => ({ LearnerChaptersScreen: () => <div>LearnerChaptersScreen</div> }));
vi.mock('../../screens/learner/AskAITutorScreen', () => ({ AskAITutorScreen: () => <div>AskAITutorScreen</div> }));
vi.mock('../../screens/learner/LearnerSummaryScreen', () => ({ LearnerSummaryScreen: () => <div>LearnerSummaryScreen</div> }));
vi.mock('../../screens/account/AccountScreen', () => ({ AccountScreen: () => <div>AccountScreen</div> }));
vi.mock('../../../../../packages/ui/billing/CreditsBillingScreen', () => ({ CreditsBillingScreen: () => <div>CreditsBillingScreen</div> }));
vi.mock('../../screens/admin/OrgOnboardingWizardScreen', () => ({ OrgOnboardingWizardScreen: () => <div>OrgOnboardingWizardScreen</div> }));
vi.mock('../../screens/admin/OrgAdminDashboardScreen', () => ({ OrgAdminDashboardScreen: () => <div>OrgAdminDashboardScreen</div> }));
vi.mock('../../screens/support/SupportCenterScreen', () => ({ SupportCenterScreen: () => <div>SupportCenterScreen</div> }));
vi.mock('../../screens/public/PublishedEmbedScreen', () => ({ PublishedEmbedScreen: () => <div>PublishedEmbedScreen</div> }));
vi.mock('../../screens/public/InviteRedeemScreen', () => ({ InviteRedeemScreen: () => <div>InviteRedeemScreen</div> }));
vi.mock('../../screens/public/LegalDocumentScreen', () => ({ LegalDocumentScreen: () => <div>LegalDocumentScreen</div> }));
vi.mock('../../screens/public/AboutUsScreen', () => ({ AboutUsScreen: () => <div>AboutUsScreen</div> }));
vi.mock('../../screens/public/PricingScreen', () => ({ PricingScreen: () => <div>PricingScreen</div> }));
vi.mock('../../screens/public/FirstLoginSetupScreen', () => ({ FirstLoginSetupScreen: () => <div>FirstLoginSetupScreen</div> }));
vi.mock('../../screens/learner/LearnerHomeScreen', () => ({ LearnerHomeScreen: () => <div>LearnerHomeScreen</div> }));
vi.mock('../../screens/learner/LearnerActivityScreen', () => ({ LearnerActivityScreen: () => <div>LearnerActivityScreen</div> }));
vi.mock('../../screens/public/InvitationAcceptanceScreen', () => ({ InvitationAcceptanceScreen: () => <div>InvitationAcceptanceScreen</div> }));
vi.mock('../../screens/public/SignOutScreen', () => ({ SignOutScreen: () => <div>SignOutScreen</div> }));
vi.mock('../../screens/public/CertificateDocument', () => ({ CertificateDocumentScreen: () => <div>CertificateDocumentScreen</div> }));
import { AppRouter } from '../index';

test.each([['individual_creator', '/app/learn/invited', '/app/home'], ['organization_creator', '/app/org/learn/invited', '/app/org/home']] as const)('invited lesson keeps %s in the app and can return to its creator dashboard', async (role, route, home) => {
  mocks.onboarding = false; mocks.role = role; mocks.route = route;
  render(<AppRouter />);
  expect(await screen.findByText('PublishedEmbedScreen')).toBeVisible();
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back to creator dashboard' }));
  expect(mocks.navigate).toHaveBeenCalledWith(home);
});
beforeEach(() => { vi.clearAllMocks(); mocks.status = 'resolved'; mocks.role = 'individual_creator'; mocks.onboarding = true; mocks.loading = false; sessionStorage.clear(); });

test('invitation acceptance stays mounted while its promoted account hydrates', async () => {
  mocks.route = '/auth/invitation'; mocks.onboarding = false;
  const { rerender } = render(<AppRouter />);
  const acceptance = await screen.findByText('InvitationAcceptanceScreen');
  mocks.status = 'loading'; mocks.loading = true;
  rerender(<AppRouter />);
  expect(screen.getByText('InvitationAcceptanceScreen')).toBe(acceptance);
  expect(screen.queryByText('Loading VLearn Studio...')).not.toBeInTheDocument();
  mocks.status = 'resolved'; mocks.loading = false; mocks.role = 'organization_learner';
  rerender(<AppRouter />);
  expect(screen.getByText('InvitationAcceptanceScreen')).toBe(acceptance);
  expect(mocks.navigate).not.toHaveBeenCalled();
});
test('new creators can reach the workspace wizard before onboarding is complete', async () => {
  mocks.route = '/app/org/onboard'; mocks.loading = false; render(<AppRouter />);
  expect(await screen.findByText('OrgOnboardingWizardScreen')).toBeVisible();
  expect(screen.queryByText('Preparing your VLearn workspace...')).not.toBeInTheDocument();
  expect(mocks.navigate).not.toHaveBeenCalled();
});
test('the creator dashboard stays hidden until setup completes', () => {
  mocks.route = '/app/home'; mocks.loading = false; render(<AppRouter />);
  expect(screen.getByText('Preparing your VLearn workspace...')).toBeVisible();
  expect(screen.queryByText('HomeScreen')).not.toBeInTheDocument();
  expect(mocks.navigate).toHaveBeenCalledWith('/auth/setup');
});

test.each<[AccountRole, string, string]>([
  ['organization_creator', '/app/org/home', 'HomeScreen'],
  ['organization_creator', '/app/org/assessments', 'WorkspaceAssessmentsScreen'],
  ['organization_creator', '/app/org/published-lessons', 'PublishedLessonsScreen'],
  ['organization_admin', '/app/org/published-lessons', 'PublishedLessonsScreen'],
  ['individual_creator', '/app/published-lessons', 'PublishedLessonsScreen'],
  ['organization_admin', '/app/org/assessments', 'WorkspaceAssessmentsScreen'],
  ['individual_creator', '/app/assessments', 'WorkspaceAssessmentsScreen'],
  ['organization_learner', '/app/org/learn', 'LearnerHomeScreen'],
  ['organization_learner', '/app/org/lesson-library', 'LearnerHomeScreen'],
  ['individual_learner', '/app/lesson-library', 'LearnerHomeScreen'],
  ['organization_learner', '/app/org/learning-activity', 'LearnerActivityScreen'],
  ['individual_learner', '/app/learning-activity', 'LearnerActivityScreen'],
  ['individual_creator', '/app/learning-activity', 'LearnerActivityScreen'],
  ['organization_creator', '/app/org/learning-activity', 'LearnerActivityScreen'],
  ['organization_support', '/app/org/support', 'SupportCenterScreen'],
])('%s renders its organization destination without a redirect loop', async (role, route, component) => {
  mocks.role = role; mocks.route = route; mocks.onboarding = false;
  render(<AppRouter />);
  expect(await screen.findByText(component)).toBeVisible();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

test.each<[AccountRole, string, string]>([
  ['organization_creator', '/app/home', '/app/org/home'],
  ['organization_creator', '/app/assessments', '/app/org/assessments'],
  ['organization_creator', '/app/published-lessons', '/app/org/published-lessons'],
  ['individual_creator', '/app/org/published-lessons', '/app/published-lessons'],
  ['organization_learner', '/app/learning-activity', '/app/org/learning-activity'],
  ['individual_learner', '/app/org/learning-activity', '/app/learning-activity'],
  ['individual_creator', '/app/org/assessments', '/app/assessments'],
  ['organization_learner', '/app/learn', '/app/org/learn'],
  ['organization_support', '/app/support', '/app/org/support'],
  ['individual_creator', '/app/org/home', '/app/home'],
  ['individual_learner', '/app/org/learn', '/app/learn'],
])('%s resolves the scope of bookmark %s before rendering', (role, route, destination) => {
  mocks.role = role; mocks.route = route; mocks.onboarding = false;
  render(<AppRouter />);
  expect(mocks.navigate).toHaveBeenCalledWith(destination, { replace: true });
  expect(screen.getByText('Loading VLearn Studio...')).toBeVisible();
  expect(screen.queryByText('HomeScreen')).not.toBeInTheDocument();
  expect(screen.queryByText('LearnerHomeScreen')).not.toBeInTheDocument();
  expect(screen.queryByText('SupportCenterScreen')).not.toBeInTheDocument();
});


test.each(['/app/home', '/auth/invitation', '/auth/setup', '/admin/platform'])('failed hydration on %s shows recovery without redirecting or rendering workspace content', route => {
  mocks.status = 'failed'; mocks.route = route;
  render(<AppRouter />);
  expect(screen.getByRole('heading', { name: "We couldn't load your account" })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Retry loading account' })).toBeEnabled();
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(screen.queryByText('Loading VLearn Studio...')).not.toBeInTheDocument();
  expect(screen.queryByText('HomeScreen')).not.toBeInTheDocument();
});
