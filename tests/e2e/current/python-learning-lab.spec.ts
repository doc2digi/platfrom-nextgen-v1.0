import { expect, test } from '@playwright/test';

test('Python Lab lessons scroll naturally on mobile and keep desktop side panels accessible', async ({ page }) => {
  await page.setViewportSize({width:390,height:700});
  await page.route('**/api/python-lab/**', route => route.fulfill({json:route.request().url().endsWith('/published') ? {activities:[]} : {progress:{activityId:'worked-range',attempts:[]},remediation:null}}));
  await page.goto('/app/python-lab?e2e-fixture=1');
  const skip=page.getByRole('button',{name:'Skip setup and explore'});
  if(await skip.isVisible()) await skip.click();
  await page.getByRole('heading',{name:'Your Python learning journey',exact:true}).waitFor();
  const lastStage=page.getByRole('button',{name:'Start Applied Python Programming',exact:true});
  await lastStage.scrollIntoViewIfNeeded();
  await expect(lastStage).toBeInViewport();
  await page.getByRole('button',{name:'Resume current lesson'}).click();
  await page.getByLabel('Course lesson').selectOption('for-loops');
  await page.getByText('Lesson objectives and helpful prerequisites',{exact:true}).click();
  const run=page.getByRole('button',{name:'Run Python',exact:true});
  await run.scrollIntoViewIfNeeded();
  await expect(run).toBeInViewport();
  await expect(page.getByRole('button',{name:'Next activity'})).toBeInViewport();
  const input=page.getByLabel('What is the final total?');
  await input.scrollIntoViewIfNeeded();
  await expect(input).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+1)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)).toBe(false);
  expect(await page.locator('.pyl-main').evaluate(el=>getComputedStyle(el).overflowY)).toBe('visible');
  await page.setViewportSize({width:1440,height:820});
  const hints=page.getByRole('complementary',{name:'Trace and hints'});
  await expect(hints).toBeVisible();
  expect(await hints.evaluate(el=>getComputedStyle(el).position)).toBe('sticky');
  expect(await hints.evaluate(el=>getComputedStyle(el).overflowY)).toBe('auto');
});

test('worked examples preserve multiline answers and Check understanding records correctness', async ({page}) => {
  const attempts:any[]=[];
  let activityId='thinking-worked';
  await page.route('**/api/python-lab/**', async route => {
    const request=route.request();
    const path=new URL(request.url()).pathname;
    if(path.endsWith('/published')) return route.fulfill({json:{activities:[]}});
    if(request.method()==='POST' && path.endsWith('/progress')) activityId=request.postDataJSON().activityId;
    if(request.method()==='POST' && path.endsWith('/attempts')) attempts.push(request.postDataJSON());
    return route.fulfill({json:{progress:{activityId,attempts},remediation:null}});
  });
  await page.goto('/app/python-lab?e2e-fixture=1');
  const skip=page.getByRole('button',{name:'Skip setup and explore'});
  if(await skip.isVisible()) await skip.click();
  await page.getByRole('button',{name:'Start Python Foundations',exact:true}).click();
  const input=page.getByRole('textbox',{name:'What is the exact printed output?'});
  await input.fill('Open bag\nPack book\nClose bag');
  await expect(input).toHaveValue('Open bag\nPack book\nClose bag');
  await page.getByRole('button',{name:'Check understanding',exact:true}).click();
  await expect(page.getByText('Correct.',{exact:true})).toBeVisible();
  const celebration=page.getByRole('complementary',{name:'Answer celebration'});
  await expect(celebration).toBeInViewport();
  await expect(celebration).toHaveText(/First try. Nicely done/);
  await page.getByRole('button',{name:'Dismiss celebration'}).click();
  await expect(celebration).toHaveCount(0);
  await expect.poll(()=>attempts.length).toBe(1);
  expect(attempts[0]).toMatchObject({activityId:'thinking-worked',answer:'Open bag\nPack book\nClose bag',passed:true});
});

test('For Loops gates prediction, runs Python and resumes the activity', async ({ page }) => {
  test.setTimeout(140_000);
  // Authentication and API responses are fixtures. Execution uses the real isolated Pyodide runtime.
  let activityId = 'worked-range';
  const attempts: object[] = [];
  await page.route('**/api/python-lab/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path.endsWith('/progress')) activityId = request.postDataJSON().activityId;
    if (request.method() === 'POST' && path.endsWith('/attempts')) attempts.push(request.postDataJSON());
    if (path.endsWith('/published')) return route.fulfill({ json: { activities: [] } });
    return route.fulfill({ json: { progress: { activityId, attempts, ...(attempts.some(attempt => 'activityId' in attempt && attempt.activityId === 'make-sum') ? { dueAt: Date.now() + 86_400_000 } : {}) }, remediation: null } });
  });
  await page.goto('/app/python-lab?e2e-fixture=1');
  await page.getByRole('button',{name:'Resume current lesson'}).click();
  await page.getByLabel('Course lesson').selectOption('for-loops');
  await expect(page.getByRole('heading', { level:1, name: 'Python for loops and range', exact:true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Lesson activities' }).getByRole('button', { name: /Where does range stop/ }).click();
  await expect(page.getByRole('button', { name: 'Run Python' })).toBeDisabled();
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Submit prediction' }).click();
  await page.getByRole('button', { name: 'Run Python' }).click();
  await expect(page.getByText('Your prediction matched.', { exact: false })).toBeVisible({ timeout: 55_000 });
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 700 });
  const toggle = page.getByRole('button', { name: 'Trace & hints' });
  await expect(page.getByRole('button', { name: 'Code & activity' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Step through code' }).click();
  await expect(page.getByRole('slider', { name: 'Trace timeline' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Execution trace' })).toBeFocused();
  await expect(page.getByLabel('Source near this step').locator('[aria-current="step"]')).toBeVisible();
  await page.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Trace timeline' })).toHaveValue('1');
  await page.getByText('Playback and call stack', { exact: true }).click();
  await page.getByRole('button', { name: 'Last', exact: true }).click();
  await expect(page.getByText('Call stack')).toBeVisible();
  await page.getByRole('button', { name: 'Back to code' }).click();
  await expect(page.getByText('main.py', { exact: true }).locator('..')).toBeFocused();
  await page.setViewportSize(originalViewport);
  await page.getByRole('button', { name: 'Assemble the sum program' }).click();
  await page.getByRole('button', { name: 'Move block 3 up' }).click();
  await page.getByRole('button', { name: 'Move block 2 up' }).click();
  await page.getByRole('button', { name: 'Move block 4 up' }).click();
  await page.getByRole('button', { name: 'Move block 3 up' }).click();
  await page.getByRole('button', { name: 'Move block 4 up' }).click();
  await page.getByLabel('Indent').nth(2).selectOption('1');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Case 1 · Passed')).toBeVisible();
  if (await toggle.isVisible()) await toggle.click();
  await page.getByRole('button', { name: 'Show next hint' }).click();
  await expect(page.getByText('Initialize first.')).toBeVisible();
  await page.getByRole('button', { name: 'Complete range' }).click();
  await page.getByLabel('Fill the missing value').fill('6');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Case 1 · Passed')).toBeVisible();
  async function writeCode(code: string) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(text => navigator.clipboard.writeText(text), code);
    await page.locator('.monaco-editor .view-lines').first().click({ position: { x: 8, y: 8 } });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+v');
  }
  await page.getByRole('button', { name: 'Fix the overwritten total' }).click();
  await page.getByLabel('Suspected line').fill('3');
  await page.getByLabel('What is wrong?').fill('The total gets overwritten instead of accumulating.');
  await writeCode('total = 0\nfor i in range(1, 6):\n    total += i\nprint(total)');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Case 1 · Passed')).toBeVisible();
  await page.getByRole('button', { name: 'Sum from 1 to n' }).click();
  await writeCode('n = int(input())\ntotal = 0\nfor i in range(1, n + 1):\n    total += i\nprint(total)');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByText('Case 3 · Passed')).toBeVisible();
  await page.getByRole('button', { name: 'My progress' }).click();
  await expect(page.getByText('Next workout', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'My progress' }).click();
  await page.getByRole('navigation', { name: 'Lesson activities' }).getByRole('button', { name: /Where does range stop/ }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Where does range stop?' })).toBeVisible();
});

test('the Python worker caps output and traces and can cancel an infinite loop', async ({ page }) => {
  test.setTimeout(85_000);
  await page.goto('/app/python-lab?e2e-fixture=1');
  await expect(page.getByRole('region', { name: 'Python learning journey' })).toBeVisible();
  const result = await page.evaluate(async () => {
    const modulePath = '/packages/runtimes/python/src/runtime.ts';
    const { BrowserPythonRuntime } = await import(modulePath);
    const host = document.createElement('div');
    document.body.append(host);
    const runtime = new BrowserPythonRuntime(host);
    try {
      const bounds = await runtime.trace({ code: 'for i in range(350):\n    print("x" * 120)' });
      const syntax = await runtime.execute({ code: 'for x in range(5)\n    print(x)' });
      const infinite = runtime.execute({ code: 'while True:\n    pass' }).then(() => 'finished', (err: Error) => err.message);
      await new Promise(resolve => setTimeout(resolve, 250));
      await runtime.stop();
      return { stdout: bounds.stdout.length, frames: bounds.frames.length, truncated: bounds.truncated, syntax: syntax.error?.type, cancelled: await infinite, detached: host.childElementCount === 0 };
    } finally {
      await runtime.stop(); host.remove();
    }
  });
  expect(result).toEqual({ stdout: 8000, frames: 220, truncated: true, syntax: 'SyntaxError', cancelled: 'Execution stopped.', detached: true });
});
