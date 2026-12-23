import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Studio editor spans the signed-in Academy shell when its navigation is hidden', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1328, height: 530 } });
    await page.setContent(`<!doctype html><style>body { margin: 0 }</style>
      <div class="academy academy--signed-in">
        <header class="academy-header academy-header--workspace" data-collapsed="true">Academy navigation</header>
        <div class="academy-workspace-content academy-workspace-content--with-footer">
          <div class="academy-page-body">
            <div class="studio-shell cv-document-workspace">
              <header class="cv-author-toolbar">Studio toolbar</header>
              <div class="cv-document-grid inspector-hidden">
                <aside class="cv-document-outline">Course outline</aside>
                <main class="cv-document-main">Writing canvas</main>
              </div>
            </div>
          </div>
        </div>
      </div>`);
    for (const file of ['style.css', 'src/studio/writingCanvas.css']) {
      await page.addStyleTag({ content: await readFile('apps/academy/' + file, 'utf8') });
    }
    const toolbar = page.locator('.cv-author-toolbar');
    const canvas = page.locator('.cv-document-main');
    for (const collapsed of ['true', 'false']) {
      await page.locator('.academy-header').evaluate((header, value) => { header.dataset.collapsed = value; }, collapsed);
      assert.equal((await toolbar.boundingBox()).width, 1328);
      assert.ok((await canvas.boundingBox()).width > 1000);
    }
    await page.setViewportSize({ width: 375, height: 800 });
    assert.equal((await toolbar.boundingBox()).width, 375);
  } finally {
    await browser.close();
  }
});

test('Studio panels collapse at desktop and stack on mobile, with a single-column mobile preview', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.setContent(`<div class="studio-shell"><div class="studio-layout studio-workspace">
      <details open class="studio-tree"><summary>Course navigator</summary></details>
      <main class="studio-main"><div class="studio-preview"><div class="studio-content-grid"
        style="grid-template-columns:repeat(2,minmax(0,1fr))"><div>First</div><div>Second</div></div></div></main>
      <details open class="studio-inspector"><summary>Inspector</summary></details>
    </div></div>`);
    await page.addStyleTag({ content: await readFile('apps/academy/src/studio/studio.css', 'utf8') });
    const workspace = page.locator('.studio-workspace');
    const columns = () => workspace.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' '));
    assert.equal((await columns()).length, 3);
    await page.getByText('Course navigator').click();
    assert.equal((await columns())[0], '120px');
    const preview = page.locator('.studio-preview');
    await preview.evaluate(element => element.classList.add('mobile'));
    await page.waitForFunction(() => {
      const grid = document.querySelector('.studio-content-grid');
      return getComputedStyle(grid).gridTemplateColumns.split(' ').length === 1;
    });
    await page.setViewportSize({ width: 375, height: 800 });
    assert.equal(await workspace.evaluate(element => getComputedStyle(element).display), 'block');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
  }
});


test('writing, drag and drop, and narrow-screen authoring fit the canvas', async () => {
  const { createServer } = await import('vite');
  const { default: react } = await import('@vitejs/plugin-react');
  const fixtureEntry = '/studio-fixture-entry.js';
  const vite = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-studio-browser', server: { host: '127.0.0.1', port: 0, hmr: false }, plugins: [react(), {
    name: 'studio-fixture',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === fixtureEntry) return '\0studio-fixture';
      if (importer?.endsWith('/AcademyStudio.tsx') && source.endsWith('/AuthProvider')) return '\0studio-home-auth';
      if (importer?.endsWith('/AcademyStudio.tsx') && source === './studioDatabase') return '\0studio-home-data';
    },
    load(id) {
      if (id === '\0studio-home-auth') return 'export const useAuth = () => ({ user: { uid: "test-author" } });';
      if (id === '\0studio-home-data') return `
        export const studioRepository = () => ({ list: async () => [
          { id: 'draft', title: 'The forces around us', status: 'draft', subject: 'Science', grade: 'VI', board: 'CBSE', updatedAt: 1700000000000 },
          { id: 'published', title: 'Ancient trade routes', status: 'published', subject: 'History', grade: 'VII', board: 'CBSE', updatedAt: 1600000000000 },
        ] });
      `;
      if (id !== '\0studio-fixture') return;
      return `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { WritingCanvas } from '/apps/academy/src/studio/WritingCanvas.tsx';
      import { newBlock, StudentPage } from '/packages/runtimes/learning/src/blockRegistry.tsx';
      import { CourseEditor } from '/apps/academy/src/studio/CourseEditor.tsx';
      import { AcademyStudio } from '/apps/academy/src/studio/AcademyStudio.tsx';
      import { newCourse, newNode } from '/packages/domain/src/course/courseModel.ts';
      import { exportPageJson, importPageJson } from '/apps/academy/src/studio/pageJson.ts';
      import '/apps/academy/src/studio/studio.css';
      const root = createRoot(document.getElementById('root'));
      function Fixture() {
        const [page, setPage] = React.useState(() => {
          const page = newNode('page', 'section', 0);
          if (location.hash === '#blank') return page;
          return { ...page, blocks: [newBlock('columns', page.id), newBlock('rich-text', page.id)] };
        });
        const [selected, select] = React.useState('');
        const [revision, reloadEditor] = React.useReducer(value => value + 1, 0);
        return React.createElement(React.Fragment, null,
          React.createElement(WritingCanvas, { key: revision, page, selected, select, change: setPage }),
          React.createElement('button', { onClick: () => {
            setPage(importPageJson(JSON.stringify(exportPageJson(page)), page));
            reloadEditor();
          } }, 'Reopen editor'),
          React.createElement('div', { hidden: true }, React.createElement(StudentPage, { page })));
      }
      if (location.hash === '#home') {
        root.render(React.createElement(AcademyStudio));
      } else if (location.hash === '#mobile' || location.hash === '#empty-course') {
        const course = newCourse({ title: 'Mobile lesson', board: 'CBSE', grade: 'VI', subject: 'Science', language: 'English' });
        const startModule = newNode('module', course.id, 0);
        startModule.title = 'Foundations';
        const module = newNode('module', course.id, 1);
        module.title = 'Context selection';
        const endModule = newNode('module', course.id, 2);
        endModule.title = 'Production engineering';
        const topic = newNode('topic', module.id, 0);
        const section = newNode('section', topic.id, 0);
        const page = newNode('page', section.id, 0);
        page.title = 'A lesson with columns';
        page.learningObjectives = ['Explain how context is selected'];
        const nextPage = newNode('page', section.id, 1);
        nextPage.title = 'Follow-up lesson';
        const link = newBlock('button', page.id);
        link.fields = { title: 'Go to follow-up', target: 'page', pageId: nextPage.id };
        const row = newBlock('layout-row', page.id);
        const left = newBlock('layout-cell', row.id);
        const right = newBlock('layout-cell', row.id);
        const first = newBlock('rich-text', left.id);
        first.fields.body = 'LongString'.repeat(80);
        const second = newBlock('code', right.id);
        second.fields.body = 'long_source_identifier_'.repeat(60);
        page.blocks = [row, left, right, first, second, link];
        root.render(React.createElement(CourseEditor, {
          uid: 'test-author', initial: { ...course, objectives: [{ id: 'objective', title: 'Describe context selection', createdAt: 1, updatedAt: 1 }],
            nodes: location.hash === '#empty-course'
            ? [] : [startModule, module, endModule, topic, section, page, nextPage] },
          home() {}, async reload() {}, async saveCopy() {},
        }));
      } else root.render(React.createElement(Fixture));
    `;
    },
  }] });
  const browser = await chromium.launch();
  try {
    await vite.listen();
    const { port } = vite.httpServer.address();
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/studio-layout-fixture', async route => route.fulfill({ contentType: 'text/html',
      body: await vite.transformIndexHtml('/studio-layout-fixture', '<!doctype html><div id="root" class="studio-shell"></div>' +
        '<script type="module" src="' + fixtureEntry + '"></script>'),
    }));
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture');
    const handle = page.getByRole('button', { name: 'Drag Rich text' });
    await handle.waitFor({ timeout: 10000 });
    assert.equal(await handle.evaluate(element => element.draggable && getComputedStyle(element.parentElement).opacity === '1'), true);
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await handle.dispatchEvent('dragstart', { dataTransfer });
    const layout = page.getByRole('button', { name: 'Drag Columns' }).locator("xpath=ancestor::div[contains(@class,'cv-write-item')][1]");
    const slot = layout.getByRole('button', { name: 'Place at end' });
    await slot.dispatchEvent('dragover', { dataTransfer }, { timeout: 5000 });
    await slot.dispatchEvent('drop', { dataTransfer }, { timeout: 5000 });
    await layout.getByLabel('Block content').waitFor({ timeout: 5000 });
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#blank');
    await page.reload();
    await page.getByRole('textbox', { name: 'Start writing' }).fill('Start the lesson here.');
    const paragraph = page.getByRole('textbox', { name: 'Block content' });
    assert.equal(await page.getByRole('button', { name: 'Format', exact: true }).count(), 0);
    await paragraph.evaluate(editor => {
      const range = document.createRange();
      range.selectNodeContents(editor);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    const floatingFormat = page.locator('.cv-write-format-panel.is-floating');
    await floatingFormat.waitFor();
    assert.equal(await floatingFormat.evaluate(element => getComputedStyle(element).position), 'fixed');
    const [toolbarBox, paragraphBox] = await Promise.all([floatingFormat.boundingBox(), paragraph.boundingBox()]);
    assert.ok(toolbarBox.y + toolbarBox.height <= paragraphBox.y);
    await page.getByRole('button', { name: 'Bold', exact: true }).click();
    assert.equal(await paragraph.locator('strong,b').innerText(), 'Start the lesson here.');
    const learnerText = page.locator('.studio-content-rich-text');
    await page.getByRole('button', { name: 'Underline', exact: true }).click();
    await page.getByRole('button', { name: 'Strikethrough', exact: true }).click();
    assert.equal(await learnerText.locator('u del, del u').textContent(), 'Start the lesson here.');
    await page.getByRole('button', { name: 'Clear text formatting', exact: true }).click();
    assert.equal(await learnerText.locator('u, del, strong').count(), 0);
    const inlineCode = page.getByRole('button', { name: 'Inline code', exact: true });
    await inlineCode.click();
    assert.equal(await learnerText.locator('code').textContent(), 'Start the lesson here.');
    await inlineCode.click();
    await page.getByRole('button', { name: 'Link', exact: true }).click();
    await page.getByRole('textbox', { name: 'Link address' }).fill('https://example.com/lesson');
    await page.getByRole('button', { name: 'Apply link' }).click();
    assert.equal(await paragraph.locator('a').getAttribute('href'), 'https://example.com/lesson');
    assert.equal(await learnerText.locator('a').getAttribute('href'), 'https://example.com/lesson');
    await page.getByRole('button', { name: 'Heading 1', exact: true }).click();
    assert.equal(await learnerText.locator('h1').textContent(), 'Start the lesson here.');
    await page.getByRole('button', { name: 'Heading 2', exact: true }).click();
    assert.equal(await paragraph.locator('h2').innerText(), 'Start the lesson here.');
    assert.equal(await learnerText.locator('h2').textContent(), 'Start the lesson here.');
    await page.getByRole('button', { name: 'Paragraph', exact: true }).click();
    assert.equal(await paragraph.locator('p').innerText(), 'Start the lesson here.');
    await paragraph.press('End');
    await paragraph.press('Enter');
    await page.locator('[role=textbox]:focus, textarea:focus').fill('/heading');
    await page.locator('[role=textbox]:focus, textarea:focus').press('Enter');
    await page.getByRole('textbox', { name: 'Heading text' }).fill('What we will learn');
    assert.equal(await page.getByRole('textbox', { name: 'Heading text' }).inputValue(), 'What we will learn');
    await page.getByRole('textbox', { name: 'Heading text' }).press('End');
    await page.getByRole('textbox', { name: 'Heading text' }).press('Enter');
    const codeLine = page.getByRole('textbox', { name: 'Block content', exact: true }).nth(1);
    await codeLine.fill('/code');
    await page.getByRole('button', { name: 'Code', exact: true }).waitFor({ timeout: 5000 });
    await codeLine.press('Enter');
    const code = page.getByRole('textbox', { name: 'Source code' });
    await code.fill('if True:');
    await code.press('Enter');
    await code.press('Tab');
    assert.equal(await code.inputValue(), 'if True:\n  ');
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#blank');
    await page.reload();
    const start = page.getByRole('textbox', { name: 'Start writing' });
    await start.fill('/image + text');
    await start.press('Enter');
    const imageTitle = page.getByRole('textbox', { name: 'Image row title' });
    assert.equal(await imageTitle.evaluate(input => document.activeElement === input), true);
    await imageTitle.fill('Use of iron');
    await page.getByRole('textbox', { name: 'Image row description' }).fill('Iron tools improved agriculture.');
    await page.getByLabel('Add image', { exact: true }).click();
    await page.getByRole('textbox', { name: 'HTTPS image URL' }).fill('https://example.com/iron.png');
    await page.getByRole('textbox', { name: 'Alternative text' }).fill('Iron tools');
    const learnerRow = page.locator('.studio-content-image-text');
    assert.equal(await learnerRow.locator('img').getAttribute('alt'), 'Iron tools');
    assert.equal(await learnerRow.locator('h3').textContent(), 'Use of iron');
    assert.equal(await learnerRow.locator('p').textContent(), 'Iron tools improved agriculture.');
    const description = page.getByRole('textbox', { name: 'Image row description' });
    await description.click();
    await description.press('Control+a');
    await page.getByRole('button', { name: 'Text color', exact: true }).click();
    await page.getByRole('group', { name: 'Text color options' }).getByRole('button', { name: 'Blue' }).click();
    await page.getByRole('button', { name: 'Background color', exact: true }).click();
    await page.getByRole('group', { name: 'Background color options' }).getByRole('button', { name: 'Yellow' }).click();
    const coloredText = '[data-cv-color="#1d4ed8"]';
    const highlightedText = '[data-cv-background="#fef3c7"]';
    assert.equal(await learnerRow.locator(coloredText).textContent(), 'Iron tools improved agriculture.');
    assert.equal(await learnerRow.locator(highlightedText).textContent(), 'Iron tools improved agriculture.');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    assert.equal(await description.locator(coloredText).textContent(), 'Iron tools improved agriculture.');
    assert.equal(await description.locator(highlightedText).textContent(), 'Iron tools improved agriculture.');
    await description.press('End');
    await description.press('Alt+F10');
    await page.getByRole('button', { name: 'Inline equation', exact: true }).click();
    await page.getByRole('textbox', { name: 'LaTeX expression' }).fill('x^2');
    await page.getByRole('button', { name: 'Insert equation' }).click();
    assert.equal(await learnerRow.locator('.cv-inline-equation annotation').textContent(), 'x^2');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    const editorEquation = description.locator('[data-type="inline-math"]');
    assert.equal(await editorEquation.locator('annotation').textContent({ timeout: 5000 }), 'x^2');
    await description.press('End');
    await description.press('Alt+F10');
    await page.getByRole('button', { name: 'Inline equation', exact: true }).click();
    await page.getByRole('textbox', { name: 'LaTeX expression' }).fill('x^3', { timeout: 5000 });
    await page.getByRole('button', { name: 'Update equation' }).click();
    assert.equal(await learnerRow.locator('.cv-inline-equation annotation').textContent(), 'x^3');
    const continueWriting = page.getByRole('textbox', { name: 'Continue writing' });
    await page.getByRole('button', { name: 'Add block', exact: true }).click();
    await page.getByRole('button', { name: 'Browse all blocks' }).waitFor({ timeout: 5000 });
    await continueWriting.press('Escape');
    await continueWriting.fill('The use of coins increased trade.');
    const textGrip = page.getByRole('button', { name: 'Drag Rich text', exact: true });
    const columnDrag = await page.evaluateHandle(() => new DataTransfer());
    await textGrip.dispatchEvent('dragstart', { dataTransfer: columnDrag });
    const leftSide = page.getByRole('button', { name: 'Place left of Use of iron', exact: true });
    const rightSide = page.getByRole('button', { name: 'Place right of Use of iron', exact: true });
    const [leftTarget, rightTarget] = await Promise.all([leftSide.boundingBox(), rightSide.boundingBox()]);
    assert.ok(leftTarget && rightTarget && leftTarget.width >= 30 && rightTarget.width >= 30);
    assert.ok(leftTarget.x + leftTarget.width < rightTarget.x);
    await rightSide.dispatchEvent('dragover', { dataTransfer: columnDrag });
    await rightSide.dispatchEvent('drop', { dataTransfer: columnDrag });
    const learnerColumns = page.locator('.cv-student-row > .studio-content-layout-cell');
    assert.equal(await learnerColumns.count(), 2);
    assert.equal(await learnerColumns.first().locator('h3').textContent(), 'Use of iron');
    assert.equal(await learnerColumns.last().locator('p').textContent(), 'The use of coins increased trade.');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    assert.equal(await learnerColumns.last().locator('p').textContent(), 'The use of coins increased trade.');
    await continueWriting.fill('/heading');
    await continueWriting.press('Enter');
    await page.getByRole('textbox', { name: 'Heading text' }).fill('New context');
    await page.getByRole('button', { name: 'Drag New context', exact: true }).click();
    await leftSide.click();
    const nestedRow = page.locator('.cv-student-row .cv-student-row');
    assert.equal(await nestedRow.locator('.studio-content-heading h2').textContent(), 'New context');
    assert.equal(await nestedRow.locator('.studio-content-image-text h3').textContent(), 'Use of iron');
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#mobile');
    await page.reload();
    await page.getByRole('textbox', { name: 'Page title' }).waitFor();
    assert.equal(await page.locator('.cv-document-main').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(243, 241, 247)');
    const outline = page.getByRole('complementary', { name: 'Course outline' });
    assert.equal(await outline.isVisible(), false);
    await page.getByRole('button', { name: 'Outline', exact: true }).click();
    assert.equal(await outline.isVisible(), true);
    const outlineGrip = outline.getByRole('button', { name: 'Drag A lesson with columns' });
    assert.equal(await outlineGrip.getAttribute('draggable'), 'true');
    await page.getByRole('button', { name: 'Close outline' }).click();
    await page.getByRole('button', { name: 'Show inspector' }).click();
    assert.equal(await page.getByRole('complementary', { name: 'Layout and block inspector' }).isVisible(), true);
    await page.getByRole('button', { name: 'Close inspector' }).click();
    await page.getByRole('button', { name: 'Lesson objectives', exact: true }).click();
    await page.getByRole('textbox', { name: 'Objective 1', exact: true }).waitFor();
    await page.getByRole('button', { name: 'AI Write objective 1' }).waitFor();
    await page.getByRole('button', { name: 'Close inspector' }).click();
    assert.equal(await page.locator('.cv-write-columns').evaluate(element => getComputedStyle(element).display), 'block');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const mobileParagraph = page.getByRole('textbox', { name: 'Block content' });
    await mobileParagraph.click();
    await mobileParagraph.press('Control+a');
    await floatingFormat.waitFor();
    const mobileToolbarBox = await floatingFormat.boundingBox();
    assert.ok(mobileToolbarBox.x >= 0 && mobileToolbarBox.x + mobileToolbarBox.width <= 360);
    await mobileParagraph.press('Escape');
    assert.equal(await floatingFormat.count(), 0);
    const preview = page.getByRole('button', { name: 'Preview', exact: true });
    assert.equal(await preview.getAttribute('aria-keyshortcuts'), 'Alt+Shift+P');
    await page.getByRole('textbox', { name: 'Page title' }).press('Alt+Shift+P');
    await page.getByRole('button', { name: 'Back to editor' }).waitFor();
    await page.keyboard.press('Alt+Shift+P');
    await page.getByRole('textbox', { name: 'Page title' }).waitFor();
    await preview.click();
    await page.getByRole('region', { name: 'Lesson objectives' }).getByText('Explain how context is selected').waitFor();
    await page.getByRole('button', { name: 'Mobile', exact: true }).click();
    const moduleHeader = page.getByRole('region', { name: 'Course and module' });
    await moduleHeader.getByText('Module 2 of 3', { exact: true }).waitFor();
    assert.deepEqual(await moduleHeader.locator('.cv-learner-module-track > span').evaluateAll(elements =>
      elements.map(element => element.dataset.position)), ['earlier', 'current', 'later']);
    assert.equal(await page.locator('.cv-student-row').evaluate(element => getComputedStyle(element).flexDirection), 'column');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('link', { name: 'Go to follow-up' }).click();
    const previewPage = page.getByRole('combobox', { name: 'Preview page' });
    assert.equal(await previewPage.locator('option:checked').textContent(), 'Follow-up lesson');
    await previewPage.selectOption({ label: 'A lesson with columns' });
    await page.getByRole('link', { name: 'Go to follow-up' }).waitFor();
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.reload();
    await page.getByRole('textbox', { name: 'Page title' }).waitFor();
    assert.equal(await outline.isVisible(), true);
    await page.getByRole('button', { name: 'Outline', exact: true }).click();
    assert.equal(await outline.isVisible(), false);
    const moreActions = page.getByRole('button', { name: 'More actions' });
    await moreActions.click();
    await page.getByRole('button', { name: 'Course settings', exact: true }).click();
    await page.getByRole('heading', { name: 'Course settings' }).waitFor();
    await page.getByRole('button', { name: 'AI', exact: true }).click();
    const generate = page.getByRole('button', { name: 'Generate suggestion' });
    await generate.waitFor();
    assert.equal(await generate.evaluate(button => getComputedStyle(button).backgroundColor), 'rgb(96, 82, 233)');
    await page.locator('.studio-design-ai-heading').getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Page title' }).inputValue(), 'A lesson with columns');
    await moreActions.click();
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    await page.getByRole('heading', { name: 'Quality review' }).waitFor();
    await page.getByRole('button', { name: 'Back to editor' }).click();
    await page.getByRole('textbox', { name: 'Page title' }).waitFor();
    await moreActions.click();
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    await page.getByRole('button', { name: /Map the page to an objective A lesson with columns/ }).click();
    const objectivesPanel = page.getByRole('complementary', { name: 'Layout and block inspector' });
    await objectivesPanel.getByRole('checkbox', { name: 'Describe context selection' }).waitFor();
    await objectivesPanel.getByRole('button', { name: 'AI suggest objective mappings' }).waitFor();
    await page.getByRole('button', { name: 'Hide inspector' }).click();
    assert.equal(await page.getByRole('button', { name: 'Page JSON', exact: true }).count(), 0);
    await moreActions.click();
    await page.getByRole('button', { name: 'Page JSON', exact: true }).click();
    const jsonTools = page.getByRole('region', { name: 'Page JSON tools' });
    await jsonTools.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'AI Write', exact: true }).click();
    await page.locator('.studio-design-ai-heading').getByRole('button', { name: 'Close' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#empty-course');
    await page.reload();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await page.getByRole('heading', { name: 'Build your course' }).waitFor();
    await outline.getByRole('button', { name: 'Add module', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Module settings' }).waitFor();
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#blank');
    await page.reload();
    const newCard = page.getByRole('textbox', { name: 'Start writing' });
    await newCard.fill('/icon text');
    await newCard.press('Enter');
    await page.getByRole('textbox', { name: 'Card heading' }).fill('Short-term memory');
    await page.getByRole('textbox', { name: 'Card subtitle' }).fill('Current interaction or task');
    await page.getByRole('combobox', { name: 'Card icon' }).selectOption('clock');
    await page.getByRole('textbox', { name: 'Card content' }).fill('Conversation history');
    const learnerCard = page.locator('.studio-content-icon-text');
    assert.equal(await learnerCard.locator('h3').textContent(), 'Short-term memory');
    assert.equal(await learnerCard.locator('svg').getAttribute('data-color'), 'blue');
    assert.equal(await learnerCard.locator('.has-divider').textContent(), 'Conversation history');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    assert.equal(await page.getByRole('combobox', { name: 'Card icon' }).inputValue(), 'clock');
    const tableLine = page.getByRole('textbox', { name: 'Continue writing' });
    await tableLine.fill('/table');
    await tableLine.press('Enter');
    const tableHeader = page.getByRole('textbox', { name: 'Header 1', exact: true });
    await tableHeader.evaluate(element => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', 'Memory type\tMeaning\tITSM example\nEpisodic\tPast experiences\tIncident resolved');
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    await page.getByRole('button', { name: 'Add row', exact: true }).click();
    await page.getByRole('button', { name: 'Add column', exact: true }).click();
    await page.getByRole('textbox', { name: 'Header 4', exact: true }).focus();
    await page.getByRole('button', { name: 'Remove column', exact: true }).click();
    await page.getByRole('textbox', { name: 'Row 3, column 1', exact: true }).focus();
    await page.getByRole('button', { name: 'Remove row', exact: true }).click();
    const learnerTable = page.locator('.studio-content-table table');
    assert.deepEqual(await learnerTable.locator('th').allTextContents(), ['Memory type', 'Meaning', 'ITSM example']);
    assert.equal(await learnerTable.locator('tbody tr').count(), 2);
    assert.equal(await learnerTable.locator('td').nth(2).textContent(), 'Incident resolved');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    assert.equal(await tableHeader.inputValue(), 'Memory type');
    await tableLine.fill('/rich text');
    await tableLine.press('Enter');
    const markdownEditor = page.getByRole('textbox', { name: 'Block content', exact: true });
    await markdownEditor.pressSequentially('**Draft**');
    assert.equal(await markdownEditor.locator('strong').textContent(), 'Draft');
    await markdownEditor.press('Control+a');
    await markdownEditor.evaluate(element => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', [
        '## Memory types', '', '**Episodic** and *semantic*', '', '- One example', '- Another example', '',
        '| Memory type | Meaning |', '| --- | --- |', '| Episodic | Past events |',
      ].join('\n'));
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    assert.equal(await markdownEditor.locator('h2').textContent(), 'Memory types');
    assert.equal(await markdownEditor.locator('li').count(), 2);
    assert.equal(await markdownEditor.locator('th').last().textContent(), 'Meaning');
    const learnerMarkdown = page.locator('.studio-content-rich-text');
    assert.equal(await learnerMarkdown.locator('strong').textContent(), 'Episodic');
    assert.equal(await learnerMarkdown.locator('table td').last().textContent(), 'Past events');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    assert.equal(await markdownEditor.locator('table td').last().textContent(), 'Past events');
    await tableLine.fill('#');
    await page.getByRole('textbox', { name: 'Block content', exact: true }).last().pressSequentially('# Another heading');
    assert.equal(await page.getByRole('textbox', { name: 'Block content', exact: true }).last().locator('h2').textContent(), 'Another heading');
    await tableLine.fill('/rich text');
    await tableLine.press('Enter');
    const escapedTableEditor = page.getByRole('textbox', { name: 'Block content', exact: true }).last();
    await escapedTableEditor.evaluate(element => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', [
        '| Memory type | Meaning | ITSM example |', '| --- | --- | --- |',
        '| Episodic | Past experiences and events | Incident INC-1042 was resolved last month |',
        '| Semantic | Retained facts and relationships | Payment API depends on PostgreSQL |',
        '| Procedural | Retained methods or procedures | Approved database troubleshooting workflow |',
      ].join('\\n'));
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    });
    assert.equal(await escapedTableEditor.locator('tr:has(td)').count(), 3);
    assert.equal(await learnerMarkdown.last().locator('table td').last().textContent(), 'Approved database troubleshooting workflow');
    await tableLine.fill('/flashcard');
    await tableLine.press('Enter');
    await page.getByRole('textbox', { name: 'Prompt', exact: true }).fill('What does semantic memory store?');
    await page.getByRole('textbox', { name: 'Flashcard answer' }).pressSequentially('**Facts** and relationships.');
    await page.getByRole('button', { name: 'Add card', exact: true }).click();
    await page.getByRole('textbox', { name: 'Prompt', exact: true }).fill('What is procedural memory?');
    await page.getByRole('textbox', { name: 'Flashcard answer' }).fill('Learned methods and workflows.');
    await page.getByRole('button', { name: 'Reopen editor' }).click();
    const flashcard = page.locator('.studio-content-flashcard');
    const question = flashcard.locator('.cv-flashcard-question');
    assert.equal(await question.locator('strong').textContent(), 'What does semantic memory store?');
    const navigation = flashcard.locator('.cv-flashcard-navigation button');
    assert.equal(await navigation.first().isDisabled(), true);
    assert.equal(await flashcard.locator('.cv-flashcard-answer strong').count(), 0);
    await question.dispatchEvent('click');
    assert.equal(await flashcard.locator('.cv-flashcard-answer strong').textContent(), 'Facts');
    await navigation.last().dispatchEvent('click');
    assert.equal(await question.locator('strong').textContent(), 'What is procedural memory?');
    assert.equal(await flashcard.locator('.cv-flashcard-status span').first().textContent(), 'Revision card 2 / 2');
    assert.equal(await navigation.last().isDisabled(), true);
    await navigation.first().dispatchEvent('click');
    assert.equal(await question.locator('strong').textContent(), 'What does semantic memory store?');
    await page.setViewportSize({ width: 360, height: 780 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.goto('http://127.0.0.1:' + port + '/studio-layout-fixture#home');
    await page.reload();
    await page.getByRole('button', { name: 'Resume draft' }).waitFor({ timeout: 6000 }).catch(async error => {
      throw new Error([await page.locator('body').innerText(), ...pageErrors].join('\n'), { cause: error });
    });
    const cards = page.locator('.studio-home-cards article');
    assert.equal(await cards.count(), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole('button', { name: /^Published/ }).click();
    assert.equal(await cards.count(), 1);
    await page.getByRole('searchbox', { name: 'Search courses' }).fill('Science');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('combobox', { name: 'Sort courses' }).selectOption('title');
    assert.equal(await cards.first().getByRole('heading').textContent(), 'Ancient trade routes');
    await page.setViewportSize({ width: 1200, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally {
    await browser.close();
    await vite.close();
  }
});
