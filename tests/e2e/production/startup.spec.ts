import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/demo-deployments', route => route.fulfill({ json: { deployments: [] } }));
  await page.route('**/api/auth/passwordless/config', route => route.fulfill({ json: { captchaRequired: false, siteKey: '' } }));
});

test('production landing and sign-in leave editor and analytics code unloaded', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', request => { if (request.resourceType() === 'script') scripts.push(request.url()); });
  await page.goto('/');
  await expect(page.getByTestId('landing-screen')).toBeVisible();
  await page.goto('/auth/sign-in');
  await expect(page.getByTestId('sign-in-screen')).toBeVisible();
  expect(scripts.filter(url => /LessonWorkspaceScreen|MonacoCodeEditor|ShareExportScreen|AnalyticsScreen/.test(url))).toEqual([]);
});

test('production build ignores the development authentication fixture on deep links', async ({ page }) => {
  await page.goto('/app/projects/test-project-001/edit/timeline?e2e-fixture=1');
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await expect(page.getByTestId('sign-in-screen')).toBeVisible();
  await expect(page.getByTestId('project-workspace-screen')).toHaveCount(0);
});
