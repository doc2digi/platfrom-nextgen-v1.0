import { expect, test } from '@playwright/test';

test('learning page makes no event request; activity loads only the selected lesson on demand', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const eventRequests: string[] = [];
  await page.route(/\/api\/learner\/library(?:\?.*)?$/, route => route.fulfill({ json: { enrolled: [], discoverable: [{ deploymentId: 'selected-lesson', projectId: 'project', title: 'Selected lesson', versionLabel: '1', invited: true, visibility: 'invite_only', durationSeconds: 30 }] } }));
  await page.route('**/api/learner/interaction-events*', route => {
    eventRequests.push(new URL(route.request().url()).searchParams.get('deploymentId') || 'unfiltered');
    return route.fulfill({ json: { events: [{ id: 'selected-event', interactionId: 'checkpoint-1', event: 'completed', interactionType: 'multiple-choice', recordedAt: 1000, mediaTime: 10, correct: true }] } });
  });
  await page.goto('/app/learn?e2e-fixture=1');
  await expect(page.getByRole('heading', { name: 'My learning' })).toBeVisible();
  await page.evaluate(async () => {
    const modulePath = '/packages/infrastructure/src/client/firebase.ts';
    const { auth } = await import(modulePath);
    Object.defineProperty(auth, 'currentUser', { configurable: true, value: { uid: 'activity-fixture', getIdToken: async () => 'fixture-token' } });
  });
  await page.getByRole('button', { name: 'Refresh my learning' }).click();
  await expect(page.getByRole('article', { name: 'Selected lesson' })).toBeVisible();
  expect(eventRequests).toEqual([]);
  await page.getByRole('button', { name: 'My learning activity', exact: true }).click();
  await expect(page.getByTestId('learner-activity-screen')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Selected lesson · Version 1' })).toHaveCount(1);
  expect(eventRequests).toEqual([]);
  await page.getByRole('combobox', { name: 'Lesson', exact: true }).selectOption('selected-lesson');
  await page.getByRole('button', { name: 'Event log', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Correct', exact: true })).toBeVisible();
  expect(eventRequests).toEqual(['selected-lesson']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
