import { expect, test } from '@playwright/test';

test('creator My learning shows assignment sources on both learning and home routes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  let creatorView = false;
  const lesson = { deploymentId: 'source-fixture', title: 'Attributed lesson', versionLabel: '1', description: 'Practice lesson', thumbnailUrl: '', durationSeconds: 120, visibility: 'invite_only', sessionId: 'fixture-session', status: 'In Progress', watchPercent: 25, assignedByName: 'Recorded Teacher' };
  await page.route(/\/api\/learner\/library(?:\?.*)?$/, route => route.fulfill({ json: { enrolled: [{ ...lesson, assigned: !creatorView, invited: creatorView }], discoverable: [] } }));
  await page.route('**/api/learner/interaction-events*', route => route.fulfill({ json: { events: [] } }));
  const stubToken = () => page.evaluate(async () => {
    const modulePath = '/packages/infrastructure/src/client/firebase.ts';
    const { auth } = await import(modulePath);
    Object.defineProperty(auth, 'currentUser', { configurable: true, value: { uid: 'fixture', getIdToken: async () => 'fixture-token' } });
  });
  await page.goto('/app/learn?e2e-fixture=1');
  await expect(page.getByRole('region', { name: 'My learning', exact: true })).toBeVisible();
  await stubToken();
  await page.getByRole('button', { name: 'Refresh my learning' }).click();
  await expect(page.getByRole('article', { name: lesson.title }).getByText('Assigned by Recorded Teacher')).toBeVisible();
  const filters = page.getByRole('button', { name: /^Filters/ });
  await expect(page.getByLabel('Sort video lessons')).toBeHidden();
  await filters.click();
  await expect(page.getByLabel('Sort video lessons')).toBeVisible();
  await page.getByRole('button', { name: /^In progress/ }).click();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('article', { name: lesson.title })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  creatorView = true;
  await page.goto('/app/home?e2e-fixture=1');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await stubToken();
  await page.getByRole('button', { name: 'Refresh my learning' }).click();
  await expect(page.getByRole('article', { name: lesson.title }).getByText('Invited by Recorded Teacher')).toBeVisible();
});

for (const width of [1280, 390]) test(`assignment counts, roster and learner lookup work at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  let reportReads = 0;
  await page.route('**/api/creator/published-lessons', route => route.fulfill({ json: { lessons: [] } }));
  await page.route('**/api/lesson-assignment-report', route => {
    reportReads++;
    return route.fulfill({ json: { scope: 'creator', lessons: [{ deploymentId: 'assignment-fixture', title: 'Assignment visibility lesson', versionLabel: '1.0', status: 'published', creatorUid: 'fixture', creatorName: 'Fixture Teacher', organizationId: '', assignedCount: 1, invitedCount: 0, learners: [{ uid: 'student', email: 'student@example.test', name: 'Assigned Student', assignedBy: 'Assigning Administrator', assignedAt: 1000, status: 'assigned' }] }] } });
  });
  await page.goto('/app/published-lessons?e2e-fixture=1');
  const report = page.getByRole('region', { name: 'Lesson assignment report' });
  await expect(report).toBeVisible();
  expect(reportReads).toBe(0);
  // Only mocked requests use this development fixture token.
  await page.evaluate(async () => {
    const modulePath = '/packages/infrastructure/src/client/firebase.ts';
    const { auth } = await import(modulePath);
    Object.defineProperty(auth, 'currentUser', { configurable: true, value: { uid: 'fixture', getIdToken: async () => 'fixture-token' } });
  });
  await report.getByRole('button', { name: 'View assignment report' }).click();
  const lesson = report.locator('summary').filter({ hasText: 'Assignment visibility lesson' });
  await expect(lesson).toContainText('1 assigned');
  await lesson.click();
  await expect(report.getByRole('cell', { name: 'Assigning Administrator' })).toBeVisible();
  await report.getByRole('button', { name: 'By learner' }).click();
  const student = report.locator('summary').filter({ hasText: 'Assigned Student' });
  await student.click();
  await expect(report.getByText(/Assignment visibility lesson · Version 1.0 · Creator/)).toBeVisible();
  await report.getByLabel('Search lesson assignments').fill('missing student');
  await expect(report.getByText('No learners match this view.')).toBeVisible();
  expect(reportReads).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
