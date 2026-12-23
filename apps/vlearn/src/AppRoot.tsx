import { LoadTimingPanel } from '../../../packages/legacy-shared/src/components/LoadTimingPanel';
import { AppProviders } from '../../../packages/legacy-shared/src/app/providers/AppProviders';
import { AppRouter } from './router';
import { InstallPrompt } from './components/pwa/InstallPrompt';
import { createTestProject } from '../../../packages/legacy-shared/src/test/fixtures/projectFixtures';

export function AppRoot() {
  const e2eFixtureEnabled = !import.meta.env.PROD && navigator.webdriver
    && new URLSearchParams(window.location.search).get('e2e-fixture') === '1';

  return (
    <>
    <AppProviders
      initialDemoAuthenticated={e2eFixtureEnabled}
      initialDemoPersona="educator"
      initialProjects={e2eFixtureEnabled ? [createTestProject({ creatorId: 'user-anon' })] : undefined}
    >
      <AppRouter />
      <InstallPrompt />
    </AppProviders>
    <LoadTimingPanel />
    </>
  );
}
