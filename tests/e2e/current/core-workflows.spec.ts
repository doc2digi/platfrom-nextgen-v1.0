import { expect, test } from '@playwright/test';

const fixture = (path: string) => `${path}${path.includes('?') ? '&' : '?'}e2e-fixture=1`;

test('@smoke landing exposes the current sign-up entry point', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('landing-screen')).toBeVisible();
  const signup = page.getByRole('button', { name: /create your first lesson/i }).first();
  await expect(signup).toBeVisible();
  await signup.click();
  await expect(page).toHaveURL(/\/auth\/register/);
});

test('@smoke creator can create a lesson from the current form', async ({ page }) => {
  await page.goto(fixture('/app/projects/new/source'));
  await expect(page.getByTestId('new-project-source-screen')).toBeVisible();
  await page.getByLabel(/youtube video url/i).fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByLabel(/lesson title/i).fill('E2E Current Lesson');
  await page.getByLabel(/short description/i).fill('Current creation flow.');
  await page.getByRole('button', { name: /create lesson/i }).click();
  await expect(page).toHaveURL(/\/app\/projects\/[^/]+\/(?:edit\/timeline|learn)/);
});

test('editor and learner routes render the current project workspace', async ({ page }) => {
  await page.goto(fixture('/app/projects/test-project-001/edit/timeline'));
  await expect(page.getByTestId('project-workspace-screen')).toBeVisible();
  await expect(page.getByRole('button', { name: /^preview lesson$/i })).toBeVisible();
  await page.getByRole('button', { name: /^preview lesson$/i }).click();
  await expect(page.getByRole('button', { name: /exit learner view/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /play video/i }).first()).toBeVisible();
});

test('share route exposes current publishing controls', async ({ page }) => {
  await page.goto(fixture('/app/projects/test-project-001/share'));
  await expect(page.getByTestId('share-export-screen')).toBeVisible();
  await expect(page.getByText(/where will learners open this lesson/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /^publish$/i })).toBeVisible();
});

test('learner view remains usable on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(fixture('/app/projects/test-project-001/learn'));
  await expect(page.getByRole('button', { name: /exit learner view/i })).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(392);
});
