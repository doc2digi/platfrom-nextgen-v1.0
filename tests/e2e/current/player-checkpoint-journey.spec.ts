import { expect, test } from '@playwright/test';
import { createTestProject } from '../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { buildPublishedVideoManifest } from '../../../packages/domain/src/publishing';
import { toPublishedRuntimeProject } from '../../../packages/domain/src/deployment';

for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1366, height: 900 }]) {
  test(`checkpoint journey stays locked and fits at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const base = createTestProject();
    const first = { ...base.interactions[0], required: true };
    const second = { ...first, id: 'second-checkpoint', timestamp: 25, title: 'Second checkpoint', question: 'Ready for the next concept?' };
    const project = createTestProject({ playbackRestrictions: { sequentialViewing: false }, publishing: { completion: { requiredWatchPercent: 90, requireRequiredInteractions: true, requirePassingScore: false } }, interactions: [first, second] });
    const deployment = {
      id: 'player-ux', status: 'published', creatorName: 'VLearn', targetPlatform: 'web', deliveryMode: 'share-link', learnerVisibility: 'free_platform', createdAt: 1, updatedAt: 1,
      manifest: buildPublishedVideoManifest(project), projectSnapshot: toPublishedRuntimeProject(project),
      demo: { enabled: true, slug: 'player-ux', category: 'Science', description: 'Checkpoint journey', durationLabel: '1 min' },
    };
    await page.route('**/api/demo-deployments', route => route.fulfill({ json: { deployments: [deployment] } }));
    await page.route('**/api/demo-deployments/player-ux/session', route => route.fulfill({ json: { deployment, sessionId: 'ux-session', expiresAt: Date.now() + 120000 } }));
    await page.route('**/api/demo-sessions/**/activity', route => route.fulfill({ json: { saved: true } }));
    await page.route('**/oceans.mp4', route => route.abort());
    await page.goto('/examples/player-ux');
    const player = page.getByTestId('interactive-video-player-v2');
    await expect(player).toBeVisible();
    await expect(page.getByText('Next at 00:12')).toBeVisible();
    await expect(player.getByText('This video source or format is not supported by the browser.')).toBeVisible();
    await player.getByRole('button', { name: 'Close', exact: true }).click();
    const timeline = player.getByRole('slider', { name: 'Video progress' });
    await timeline.click({ position: { x: (await timeline.boundingBox())!.width * 0.9, y: 20 } });
    const question = page.getByRole('heading', { name: 'Which option is correct?' });
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport();
    await expect(player.getByRole('button', { name: 'Play video', exact: true })).toBeDisabled();
    await expect(timeline).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('heading', { name: second.question })).toHaveCount(0);
    await page.screenshot({ path: `test-results/player-checkpoint-${viewport.width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    await page.getByText('Correct option', { exact: true }).click();
    await page.getByRole('button', { name: 'Submit answer', exact: true }).click();
    await expect(page.getByText('Test explanation.', { exact: true })).toBeVisible();
    await expect(player.getByRole('button', { name: 'Play video', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Continue video', exact: true }).click();
    await expect(timeline).toHaveAttribute('aria-disabled', 'false');
    await timeline.click({ position: { x: (await timeline.boundingBox())!.width * 0.9, y: 20 } });
    await expect(page.getByRole('heading', { name: second.question })).toBeFocused();
    await expect(page.getByRole('heading', { name: second.question })).toBeInViewport();
    await expect(player.getByRole('button', { name: 'Play video', exact: true })).toBeDisabled();
  });
}
