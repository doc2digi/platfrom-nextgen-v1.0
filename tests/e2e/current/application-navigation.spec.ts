import { expect, test } from '@playwright/test';

const fixture = (path: string) => `${path}${path.includes('?') ? '&' : '?'}e2e-fixture=1`;
const project = 'test-project-001';

test('public marketing and authentication entry points render', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { name: /turn the videos you already have into active learning/i })).toBeVisible();

  await page.goto('/examples');
  await expect(page.getByRole('heading', { name: /experience learning, not just watching/i })).toBeVisible();

  await page.goto('/about');
  await expect(page.getByRole('heading', { name: /we make video feel like a place to learn/i })).toBeVisible();

  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: /privacy/i })).toBeVisible();

  await page.goto('/auth/sign-in');
  await expect(page.getByTestId('sign-in-screen')).toBeVisible();
  await expect(page.getByRole('heading', { name: /welcome back to vlearn/i })).toBeVisible();

  await page.goto('/auth/register');
  await expect(page.getByTestId('register-screen')).toBeVisible();
  await expect(page.getByRole('heading', { name: /create your vlearn account/i })).toBeVisible();
});

test('creator workspace navigation surfaces load with an authenticated fixture', async ({ page }) => {
  await page.goto(fixture('/app/home'));
  await expect(page.getByTestId('home-screen')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(fixture('/app/projects'));
  await expect(page.getByTestId('projects-screen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Test Project' })).toBeVisible();
  await expect(page.getByLabel('Sort lessons')).toBeHidden();
  await page.getByRole('button', { name: /^Filters/ }).click();
  await expect(page.getByLabel('Sort lessons')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(fixture('/app/account'));
  await expect(page.getByTestId('account-screen')).toBeVisible();

  await page.goto(fixture('/app/support'));
  await expect(page.getByTestId('support-center-screen')).toBeVisible();
  await page.getByRole('button', { name: /contact support/i }).click();
  await expect(page.getByRole('dialog', { name: /contact support/i })).toBeVisible();
});

test('learner companion routes are reachable from the current application router', async ({ page }) => {
  const routes = [
    ['transcript', 'learner-transcript-screen'],
    ['notes', 'learner-notes-screen'],
    ['chapters', 'learner-chapters-screen'],
    ['ask-ai', 'ask-ai-tutor-screen'],
    ['summary', 'learner-summary-screen'],
  ] as const;

  for (const [route, testId] of routes) {
    await page.goto(fixture(`/app/projects/${project}/learn/${route}`));
    await expect(page.getByTestId(testId)).toBeVisible();
  }
});

test('protected and platform-admin routes reject unauthenticated or non-admin access', async ({ page }) => {
  await page.goto('/app/home');
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await expect(page.getByTestId('sign-in-screen')).toBeVisible();

  await page.goto(fixture('/admin/platform'));
  await expect(page).toHaveURL(/\/app\/home/);
  await expect(page.getByTestId('home-screen')).toBeVisible();

  for (const route of ['/admin/platform/payments/settings', '/admin/platform/payments/test']) {
    await page.goto(fixture(route));
    await expect(page).toHaveURL(/\/app\/home/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
  }
});
