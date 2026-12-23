import { expect, test } from '@playwright/test';
import { createTestProject } from '../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { buildPublishedVideoManifest } from '../../../packages/domain/src/publishing';
import { toPublishedRuntimeProject } from '../../../packages/domain/src/deployment';

const project = createTestProject({title:'Explore ocean ecosystems',publishing:{learnerExperience:{showAskAI:true,showCaptions:true,showNotes:true,showChapters:true,showSummary:true}} as any});
const deployment = {
  id:'safe-demo',status:'published',creatorName:'VLearn',targetPlatform:'web',deliveryMode:'share-link',learnerVisibility:'free_platform',createdAt:1,updatedAt:1,
  manifest:buildPublishedVideoManifest(project),projectSnapshot:toPublishedRuntimeProject(project),
  demo:{enabled:true,slug:'ocean-ecosystems',category:'Science',description:'Explore the ocean with well-timed checkpoints.',durationLabel:'1 min'},
};

test('landing demo cards open a safe preview without AI requests', async ({page}) => {
  const aiRequests: string[]=[];
  page.on('request', request => {if (/\/api\/(?:ai-qa|tts|generate-interaction|concept-check)/.test(request.url())) aiRequests.push(request.url());});
  await page.route('**/api/demo-deployments', route => route.fulfill({json:{deployments:[deployment]}}));
  await page.route('**/api/demo-deployments/safe-demo/session', route => route.fulfill({json:{deployment,sessionId:'demo-safe',expiresAt:Date.now()+120000}}));
  await page.route('**/api/demo-sessions/**/activity', route => route.fulfill({json:{saved:true}}));
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Less watching. More “I get it.”'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Try demo: Explore ocean ecosystems'})).toBeVisible();
  await page.locator('#try-demo').evaluate(element => element.scrollIntoView({block:'start'}));
  await page.locator('#try-demo').screenshot({path:'test-results/demo-marketing-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  await page.locator('#try-demo').screenshot({path:'test-results/demo-marketing-mobile.png'});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Try demo: Explore ocean ecosystems'}).click();
  await expect(page).toHaveURL(/\/examples\/ocean-ecosystems/);
  await page.getByRole('button',{name:'Ask your AI tutor',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Tutor preview'})).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(aiRequests).toEqual([]);
});

test('landing explains unavailable demos without broken cards', async ({page}) => {
  await page.route('**/api/demo-deployments', route => route.fulfill({json:{deployments:[]}}));
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'New demo lessons are on the way'})).toBeVisible();
  await expect(page.getByRole('button',{name:/Try demo:/})).toHaveCount(0);
});
