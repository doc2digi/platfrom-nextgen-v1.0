import { expect, test } from '@playwright/test';

test('new and resumed lesson openings hand runtime to the player without a deployment request', async ({ page }) => {
  let starts = 0; let deploymentReads = 0;
  await page.route(/\/api\/learner\/library(?:\?.*)?$/, route => route.fulfill({ json: { enrolled: [], discoverable: [] } }));
  await page.route('**/api/learner/library/opening-fixture/start', route => {
    starts++;
    return route.fulfill({ status: starts === 1 ? 201 : 200, json: { sessionId: 'opening-session', deploymentId: 'opening-fixture', deployment: { id: 'opening-fixture', learnerEvidence: { currentTime: starts === 1 ? 0 : 45 } } } });
  });
  await page.route('**/api/deployments/opening-fixture', route => {
    deploymentReads++; return route.fulfill({ status: 500, json: { message: 'Unexpected duplicate lookup' } });
  });
  await page.goto('/app/home?e2e-fixture=1');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  const results = await page.evaluate(async () => {
    const firebasePath = '/packages/infrastructure/src/client/firebase.ts';
    const openingPath = '/packages/infrastructure/src/client/lessonOpening.ts';
    const libraryPath = '/packages/infrastructure/src/client/learnerLibraryService.ts';
    const { auth } = await import(firebasePath);
    const { takeOpenedLesson } = await import(openingPath);
    const { startLibraryLesson } = await import(libraryPath);
    // All session-start requests in this fixture are intercepted above.
    Object.defineProperty(auth, 'currentUser', { configurable: true, value: { uid: 'opening-fixture-user', getIdToken: async () => 'fixture-token' } });
    const openings = [];
    for (let visit = 0; visit < 2; visit++) {
      const result = await startLibraryLesson('opening-fixture');
      const runtime = takeOpenedLesson('opening-fixture-user', result.sessionId, result.deploymentId);
      openings.push({ time: runtime?.learnerEvidence?.currentTime, consumed: takeOpenedLesson('opening-fixture-user', result.sessionId, result.deploymentId) === undefined });
    }
    return openings;
  });
  expect(results).toEqual([{ time: 0, consumed: true }, { time: 45, consumed: true }]);
  expect(starts).toBe(2);
  expect(deploymentReads).toBe(0);
});
