// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, renderHook, screen, act, within, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AcademyStudio } from './AcademyStudio';
import { ProposalReview } from './ProposalReview';
import { newBlock, StudentPage } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { duplicateCourse, newCourse, newNode, type Course } from '../../../../packages/domain/src/course/courseModel';
import { CourseNavigator } from './CourseNavigator';
import { WritingCanvas } from './WritingCanvas';
import { review } from './qualityReview';
import { useDraft } from './useDraft';

// jsdom does not implement the layout methods ProseMirror uses to position the caret.
Object.defineProperties(Range.prototype, {
  getClientRects: { configurable: true, value: () => [] },
  getBoundingClientRect: { configurable: true, value: () => new DOMRect() },
});

const repository = vi.hoisted(() => ({ save: vi.fn(), load: vi.fn(), list: vi.fn<() => Promise<Course[]>>(async () => []) }));
const updateLifecycle = vi.hoisted(() => vi.fn());
vi.mock('../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'owner' } }) }));
vi.mock('./studioDatabase', () => ({ studioRepository: () => repository }));
vi.mock('./courseManagement', () => ({ updateCourseLifecycle: updateLifecycle }));
const course = () => newCourse({ title: 'Forces', board: 'CBSE', grade: 'VI', subject: 'Science', language: 'English' });

test('failed course reads show retry instead of an empty-library message and recover on refresh', async () => {
  repository.list.mockRejectedValueOnce(new Error('Studio could not load your courses. Please try again.')).mockResolvedValueOnce([]);
  render(<AcademyStudio/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Studio could not load your courses');
  expect(screen.queryByText('Create a course to begin.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh courses' }));
  expect(await screen.findByText('Create a course to begin.')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); repository.save.mockReset(); });
function outline() {
  const draft = course();
  const module = newNode('module', draft.id, 0);
  const topic = newNode('topic', module.id, 0);
  const section = newNode('section', topic.id, 0);
  const page = newNode('page', section.id, 0);
  return { draft: { ...draft, nodes: [module, topic, section, page] }, section, page };
}

test('creates a draft and navigates, adds, duplicates, reorders and deletes a page', () => {
  const { draft, section, page } = outline();
  section.title = 'Forces section';
  page.title = 'First page';
  expect(draft.status).toBe('draft');
  const change = vi.fn();
  const select = vi.fn();
  const props = { course: draft, selected: section.id, change, select, editable: true, issues: new Set<string>() };
  const { rerender } = render(<CourseNavigator {...props}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Add Page' }));
  expect(change.mock.lastCall?.[0].nodes).toHaveLength(5);
  rerender(<CourseNavigator {...props} course={change.mock.lastCall?.[0]} selected={page.id}/>);
  const pageActions = () => screen.getByRole('button', { name: 'Actions for ' + page.title });
  fireEvent.click(pageActions());
  fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
  const duplicated = change.mock.lastCall?.[0] as Course;
  expect(duplicated.nodes).toHaveLength(6);
  rerender(<CourseNavigator {...props} course={duplicated} selected={page.id}/>);
  fireEvent.click(pageActions());
  fireEvent.click(screen.getByRole('button', { name: 'Move' }));
  fireEvent.click(screen.getByRole('button', { name: 'Place at end' }));
  expect(change.mock.lastCall?.[0].nodes.find((item: { id: string }) => item.id === page.id).position).toBe(2);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  if (pageActions().getAttribute('aria-expanded') !== 'true') fireEvent.click(pageActions());
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(change.mock.lastCall?.[0].nodes).toHaveLength(5);
  expect(duplicateCourse(draft).nodes[0].parentId).not.toBe(draft.id);
});

test('edits a block and renders its authored content in student preview', async () => {
  const { page } = outline();
  const block = newBlock('rich-text', page.id);
  const change = vi.fn();
  const { rerender } = render(<WritingCanvas page={{ ...page, blocks: [block] }} selected={block.id} select={vi.fn()} change={change}/>);
  const editor = screen.getByLabelText('Block content');
  editor.focus();
  editor.innerHTML = '<p><strong>Gravity</strong> pulls objects together.</p>';
  fireEvent.input(editor);
  await waitFor(() => expect(change).toHaveBeenCalled());
  const saved = change.mock.lastCall?.[0];
  rerender(<StudentPage page={saved}/>);
  expect(screen.getByText('Gravity').tagName).toBe('STRONG');
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
});

test('quality review links missing alt text to the authored block', () => {
  const { draft, page } = outline();
  const image = newBlock('image', page.id);
  page.blocks = [image];
  expect(review(draft)).toContainEqual({ severity: 'Warning', message: 'Add alternative text', nodeId: page.id, blockId: image.id });
  expect(review(draft)).toContainEqual({ severity: 'Blocker', message: 'Add substantive page content', nodeId: page.id, blockId: undefined });
});

test('debounces edits and retains the draft after failure for explicit retry', async () => {
  vi.useFakeTimers();
  const initial = { ...course(), revision: 1 };
  repository.save.mockRejectedValueOnce(new Error('Network unavailable')).mockImplementationOnce(async (_uid, next) => ({ ...next, revision: 2 }));
  const { result } = renderHook(() => useDraft('owner', initial));
  act(() => result.current.change({ ...initial, title: 'New title' }));
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(repository.save).not.toHaveBeenCalled();
  await act(async () => vi.advanceTimersByTimeAsync(400));
  expect(result.current.error?.message).toBe('Network unavailable');
  expect(result.current.course.title).toBe('New title');
  await act(() => result.current.save());
  expect(result.current.dirty).toBe(false);
  expect(result.current.course.revision).toBe(2);
});


test('creates a course through the Studio Home wizard with curriculum metadata', async () => {
  repository.save.mockImplementationOnce(async (_uid, next) => ({ ...next, revision: 1 }));
  render(<AcademyStudio/>);
  await screen.findByText('Create a course to begin.');
  fireEvent.click(screen.getByRole('button', { name: 'Create course' }));
  fireEvent.change(screen.getByLabelText('Course title'), { target: { value: 'Forces' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.change(screen.getByLabelText('Board or curriculum'), { target: { value: 'CBSE' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Science' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create draft' }));
  await screen.findByText('Forces', { selector: '.cv-document-course-title' });
  expect(repository.save).toHaveBeenCalledWith('owner', expect.objectContaining({
    title: 'Forces', grade: 'VI', board: 'CBSE', subject: 'Science', language: 'English', status: 'draft',
  }), null);
});

test('keeps the selected course page in the editor URL and reopens it after refresh', async () => {
  const previousUrl = location.href;
  const { draft, section, page } = outline();
  page.title = 'First lesson';
  const second = newNode('page', section.id, 1);
  second.title = 'Second lesson';
  draft.nodes.push(second);
  repository.list.mockResolvedValueOnce([draft]);
  repository.load.mockResolvedValueOnce(draft).mockResolvedValueOnce(draft);
  history.replaceState(null, '', '/app/studio');
  try {
    const studio = render(<AcademyStudio/>);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue editing' }));
    await waitFor(() => expect(new URLSearchParams(location.search).get('page')).toBe(page.id));
    fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
    fireEvent.click(screen.getByRole('button', { name: /^2\. Second lesson/ }));
    expect(new URLSearchParams(location.search).get('course')).toBe(draft.id);
    expect(new URLSearchParams(location.search).get('page')).toBe(second.id);

    studio.unmount();
    const listCalls = repository.list.mock.calls.length;
    render(<AcademyStudio/>);
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Page title' }) as HTMLInputElement).value).toBe(second.title));
    expect(repository.load).toHaveBeenLastCalledWith('owner', draft.id);
    expect(repository.list.mock.calls).toHaveLength(listCalls);
    fireEvent.click(screen.getByRole('button', { name: 'Studio home' }));
    await screen.findByText('Create a course to begin.');
    expect(location.search).toBe('');
  } finally {
    history.replaceState(null, '', previousUrl);
    repository.load.mockReset();
  }
});

test('archives and restores courses from the library and confirms permanent deletion', async () => {
  const draft = course();
  repository.list.mockResolvedValueOnce([draft]).mockResolvedValueOnce([{ ...draft, archived: true }])
    .mockResolvedValueOnce([draft]).mockResolvedValueOnce([]);
  updateLifecycle.mockResolvedValue(undefined);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<AcademyStudio/>);
  const actions = () => screen.getByLabelText('Actions for Forces');
  await screen.findByRole('button', { name: 'Continue editing' });
  fireEvent.click(actions());
  fireEvent.click(screen.getByRole('button', { name: 'Archive course' }));
  await screen.findByText('Course moved to Archived.');
  fireEvent.click(screen.getByRole('button', { name: /^Archived/ }));
  fireEvent.click(actions());
  fireEvent.click(screen.getByRole('button', { name: 'Restore course' }));
  await screen.findByText('Course restored.');
  fireEvent.click(screen.getByRole('button', { name: 'Show active courses' }));
  fireEvent.click(actions());
  fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
  expect(updateLifecycle).toHaveBeenCalledTimes(2);
  fireEvent.click(actions());
  fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
  await screen.findByText('Course deleted.');
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(updateLifecycle.mock.calls).toEqual([[draft.id, 'archive'], [draft.id, 'restore'], [draft.id, 'delete']]);
  updateLifecycle.mockReset();
});

test('allows editing and explicit acceptance or rejection of a revision-bound proposal', () => {
  const initial = { ...course(), revision: 1 };
  const proposal = { id: 'proposal', courseId: initial.id, baseRevision: 1, summary: 'Add an objective',
    changes: { objectives: [{ id: 'objective', title: 'Explain', createdAt: 1, updatedAt: 1 }] } };
  const apply = vi.fn();
  const reject = vi.fn();
  const { rerender } = render(<ProposalReview course={initial} proposal={proposal} apply={apply} reject={reject}/>);
  fireEvent.change(screen.getByLabelText('Proposed objective 1'), { target: { value: 'Explain gravity' } });
  fireEvent.click(screen.getByRole('button', { name: 'Accept into draft' }));
  expect(apply.mock.lastCall?.[0].objectives[0].title).toBe('Explain gravity');
  fireEvent.click(screen.getByRole('button', { name: 'Reject proposal' }));
  expect(reject).toHaveBeenCalledOnce();
  rerender(<ProposalReview course={{ ...initial, revision: 2 }} proposal={proposal} apply={apply} reject={reject}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Accept into draft' }));
  expect(screen.getByRole('alert').textContent).toMatch(/does not match/);
  expect(apply).toHaveBeenCalledOnce();
});

test('reviews AI course details and fills only empty settings', async () => {
  const { parseAssistantRequest, parseAssistantResult } = await import('./assistantContract');
  const { prepareProposal } = await import('./StudioAssistant');
  const initial = { ...course(), subject: '', revision: 1 };
  const input = { courseId: initial.id, revision: 1, action: 'details' as const, guidance: '' };
  expect(parseAssistantRequest(input)).toMatchObject(input);
  expect(parseAssistantRequest({ ...input, pageId: 'page' })).toBeNull();
  const suggestion = parseAssistantResult('details', {
    board: '', grade: 'VII', subject: 'Physics', language: 'English', description: 'Explore everyday forces.',
  });
  const proposal = prepareProposal(initial, undefined, suggestion);
  const apply = vi.fn();
  render(<ProposalReview course={initial} proposal={proposal} apply={apply} reject={vi.fn()}/>);
  expect(screen.queryByLabelText('Proposed class or grade')).toBeNull();
  fireEvent.change(screen.getByLabelText('Proposed subject'), { target: { value: 'Physical science' } });
  fireEvent.click(screen.getByRole('button', { name: 'Accept into draft' }));
  expect(apply.mock.lastCall?.[0]).toMatchObject({
    title: 'Forces', grade: 'VI', subject: 'Physical science', description: 'Explore everyday forces.',
  });
});

test('reviews unmapped objectives and applies only chosen valid AI mappings', async () => {
  const { prepareProposal } = await import('./StudioAssistant');
  const { parseAssistantResult } = await import('./assistantContract');
  const { draft, page } = outline();
  const objectives = ['Existing', 'Chosen', 'Skipped'].map(title => ({ id: title, title, createdAt: 1, updatedAt: 1 }));
  page.objectiveIds = ['Existing'];
  const initial = { ...draft, revision: 1, objectives };
  expect(review(initial).map(issue => issue.message)).toContain('Unmapped objective: Chosen');
  expect(review(initial).map(issue => issue.message)).not.toContain('Unmapped objective: Existing');
  const proposal = prepareProposal(initial, page, parseAssistantResult('mapping', { objectiveIds: ['Chosen', 'Skipped', 'Unknown'] }));
  const apply = vi.fn();
  render(<ProposalReview course={initial} proposal={proposal} apply={apply} reject={vi.fn()}/>);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Skipped' }));
  fireEvent.click(screen.getByRole('button', { name: 'Accept into draft' }));
  expect(apply.mock.lastCall?.[0].nodes.find((node: { id: string }) => node.id === page.id).objectiveIds).toEqual(['Existing', 'Chosen']);
});

test('checks rubric totals and revises the selected assessment without adding another block', async () => {
  const { AssessmentFields } = await import('../../../../packages/runtimes/learning/src/AssessmentFields');
  const { prepareProposal } = await import('./StudioAssistant');
  const { acceptProposal } = await import('../../../../packages/application/src/course/studioProposals');
  const { buildStudioContext } = await import('../../studioPromptContext');
  const { starterAssessment } = await import('../../../../packages/runtimes/learning/src/writtenAssessmentModel');
  const { draft, page } = outline();
  const block = newBlock('assessment', page.id);
  block.objectiveIds = ['existing-objective'];
  const assessment = starterAssessment();
  assessment.sections[0].questions[0].prompt = 'Explain friction.';
  assessment.sections[0].questions[0].marks = 2;
  block.fields.assessment = JSON.stringify(assessment);
  page.blocks = [block];
  const change = vi.fn();
  render(<AssessmentFields block={block} change={change}/>);
  expect(screen.getByText(/Rubric mismatch/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Use 2 as total marks' }));
  expect(JSON.parse(change.mock.lastCall?.[0].fields.assessment).totalMarks).toBe(2);
  const input = { action: 'assessment' as const, courseId: draft.id, revision: 1, pageId: page.id, blockId: block.id, guidance: '' };
  expect(buildStudioContext(input, draft, draft.nodes, page, block).targetBlock?.assessment?.sections[0].questions[0].prompt).toBe('Explain friction.');
  const proposal = prepareProposal(draft, page, { action: 'assessment', title: 'Revised assessment', instructions: '', assessment }, block);
  expect(acceptProposal(draft, proposal).nodes.find(node => node.id === page.id)?.blocks).toMatchObject([
    { id: block.id, parentId: block.parentId, objectiveIds: ['existing-objective'], fields: { title: 'Revised assessment' } },
  ]);
});

test('starts a title-only draft with both Course settings AI actions available', async () => {
  repository.save.mockImplementation(async (_uid, draft) => ({ ...draft, revision: 1 }));
  render(<AcademyStudio/>);
  fireEvent.click(await screen.findByRole('button', { name: 'Create course' }));
  const start = screen.getByRole('button', { name: 'Start with AI Write' });
  expect(start).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Course title'), { target: { value: 'Forces' } });
  fireEvent.click(start);
  expect(await screen.findByRole('button', { name: 'AI Write course details' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'AI Write more objectives' })).toBeEnabled();
  expect(repository.save.mock.lastCall?.[1]).toMatchObject({ title: 'Forces', grade: '', subject: '', language: '' });
});

test('validates AI requests and rejects generated activities with invalid answers or executable block types', async () => {
  const { parseAssistantRequest, parseAssistantResult } = await import('./assistantContract');
  expect(parseAssistantRequest({ courseId: 'course', revision: 1, action: 'practice', guidance: '' })).toBeNull();
  expect(parseAssistantRequest({ courseId: 'course', revision: 1, action: 'outline', pageId: 'page', guidance: '' })).toBeNull();
  const draft = { kind: 'practice', title: 'Gravity', question: 'Which force pulls objects toward Earth?',
    options: ['Gravity', 'Magnetism'], answer: 1, hint: 'Think about falling objects.' };
  expect(parseAssistantResult('practice', { blocks: [draft] })).toMatchObject({ blocks: [{ answer: 1 }] });
  expect(() => parseAssistantResult('practice', { blocks: [{ ...draft, answer: 4 }] })).toThrow();
  expect(() => parseAssistantResult('page', { blocks: [{ ...draft, kind: 'code' }] })).toThrow();
});

test('adds suggested blocks while preserving existing page content and settings', async () => {
  const { acceptProposal } = await import('../../../../packages/application/src/course/studioProposals');
  const { draft, page } = outline();
  const initial = { ...draft, revision: 1 };
  const original = newBlock('rich-text', page.id);
  page.blocks = [original];
  const suggested = newBlock('practice', page.id);
  const next = acceptProposal(initial, { id: 'suggestion', courseId: draft.id, baseRevision: 1, summary: '',
    changes: { nodes: [{ ...page, title: 'Ignored title', blocks: [suggested] }] } });
  expect(next.nodes.find(node => node.id === page.id)).toMatchObject({ title: page.title, blocks: [original, suggested] });
  expect(page.blocks).toEqual([original]);
});

test('drags blocks into a nested layout and moves an authored block out without losing content', () => {
  const { page } = outline();
  const columns = newBlock('columns', page.id);
  const block = newBlock('rich-text', columns.id);
  block.fields.body = 'Keep this explanation.';
  const change = vi.fn();
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  const props = { selected: '', select: vi.fn(), change };
  const video = newBlock('video', page.id);
  const { rerender } = render(<WritingCanvas {...props} page={{ ...page, blocks: [columns, block, video] }}/>);
  fireEvent.dragStart(screen.getByRole('button', { name: 'Drag Video' }), { dataTransfer });
  const layout = screen.getByRole('button', { name: 'Drag Columns' }).closest<HTMLElement>('.cv-write-item')!;
  const inside = within(layout).getByRole('button', { name: 'Place at end' });
  fireEvent.dragOver(inside, { dataTransfer });
  fireEvent.drop(inside, { dataTransfer });
  const added = change.mock.lastCall?.[0];
  expect(added.blocks.at(-1)).toMatchObject({ kind: 'video', parentId: columns.id });
  rerender(<WritingCanvas {...props} page={added}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Drag Rich text' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Place at end' }).at(-1)!);
  expect(change.mock.lastCall?.[0].blocks.at(-1)).toMatchObject({ id: block.id, parentId: page.id, fields: block.fields });
  fireEvent.click(screen.getByRole('button', { name: 'Drag Columns' }));
  expect(within(screen.getByRole('button', { name: 'Drag Columns' }).closest<HTMLElement>('.cv-write-item')!).queryByRole('button', { name: 'Place at end' })).toBeNull();
});

test('reports safe field-level details for malformed Gemini responses', async () => {
  const { parseAssistantResponse } = await import('./assistantContract');
  expect(() => parseAssistantResponse('page', undefined)).toThrow('response: Gemini returned no text');
  expect(() => parseAssistantResponse('page', '{ "blocks":')).toThrow('response: Gemini returned invalid JSON');
  expect(() => parseAssistantResponse('page', '{ "blocks":', 'MAX_TOKENS')).toThrow('response: Gemini reached its output limit');
  const result = JSON.stringify({ blocks: [{ kind: 'practice', title: 'Question', question: 'Choose one',
    options: ['A', 'B'], answer: 3 }] });
  expect(() => parseAssistantResponse('practice', result)).toThrow('blocks[0].answer: Expected a one-based index');
  expect(() => parseAssistantResponse('outline', JSON.stringify({ modules: [{ title: 'Forces', description: 'Explore forces.', objectives: ['Explain forces'], topics: [] }] })))
    .toThrow('modules[0].topics: Expected');
});

test('builds Gemini context from saved course settings, page ancestry, mapped objectives and the selected block', async () => {
  const { buildStudioContext } = await import('../../studioPromptContext');
  const { draft, page } = outline();
  const block = newBlock('rich-text', page.id);
  block.fields.body = 'Explain the relationship between force and motion.';
  block.objectiveIds = ['objective-1'];
  page.blocks = [block];
  draft.objectives = [{ id: 'objective-1', title: 'Describe effects of forces', createdAt: 1, updatedAt: 1 }];
  const context = buildStudioContext({
    courseId: draft.id, revision: 1, action: 'page', pageId: page.id, blockId: block.id, guidance: 'Use a bicycle example.',
  }, draft, draft.nodes, page, block);
  expect(context.courseSettings).toMatchObject({ title: 'Forces', curriculum: 'CBSE', grade: 'VI', subject: 'Science', language: 'English' });
  expect(context.page?.within.map(item => item.kind)).toEqual(['module', 'topic', 'section']);
  expect(context.page?.mappedObjectives).toEqual(['Describe effects of forces']);
  expect(context.targetBlock?.content).toBe(block.fields.body);
  expect(context.educatorGuidance).toBe('Use a bicycle example.');
  expect(JSON.stringify(context)).not.toContain(draft.id);
});

test('requires the requested module count and shows every accepted module in Course Outline', async () => {
  const { parseAssistantResult } = await import('./assistantContract');
  const { prepareProposal } = await import('./StudioAssistant');
  const { acceptProposal } = await import('../../../../packages/application/src/course/studioProposals');
  const initial = { ...course(), revision: 1 };
  const existing = newNode('module', initial.id, 0);
  existing.title = 'Existing module';
  initial.nodes = [existing];
  const modules = Array.from({ length: 6 }, (_, index) => ({ title: 'Generated module ' + (index + 1), description: 'Explore forces.', objectives: ['Explain forces'],
    topics: [{ title: 'Topic ' + (index + 1), description: 'Compare types of force.', objectives: ['Compare types of force'], sections: [{
      title: 'Section', description: 'Explore friction.', objectives: ['Identify friction'], pages: [{
        title: 'Generated page ' + (index + 1), description: 'See how friction changes motion.', objectives: ['Predict how friction affects motion'],
      }],
    }] }],
  }));
  expect(() => parseAssistantResult('outline', { modules: modules.slice(0, 3) }, 6)).toThrow('Expected exactly 6 modules');
  const proposal = prepareProposal(initial, undefined, parseAssistantResult('outline', { modules }, 6));
  const accepted = acceptProposal(initial, proposal);
  expect(accepted.nodes.slice(1, 5).map(node => node.learningObjectives?.[0])).toEqual([
    'Explain forces', 'Compare types of force', 'Identify friction', 'Predict how friction affects motion',
  ]);
  const lesson = accepted.nodes[4];
  expect(accepted.nodes.slice(1, 5).map(node => node.description)).toEqual([
    'Explore forces.', 'Compare types of force.', 'Explore friction.', 'See how friction changes motion.',
  ]);
  const input = { courseId: accepted.id, revision: 1, action: 'rewrite-objective' as const, objective: { nodeId: lesson.id, index: 0 }, guidance: '' };
  const { parseAssistantRequest } = await import('./assistantContract');
  expect(parseAssistantRequest(input)).toMatchObject(input);
  const rewrite = prepareProposal(accepted, undefined, parseAssistantResult('rewrite-objective', { objective: 'Predict how surface texture changes friction' }), undefined, input.objective);
  const revised = acceptProposal(accepted, rewrite);
  expect(revised.nodes[4].learningObjectives).toEqual(['Predict how surface texture changes friction']);
  expect(revised.nodes[1].learningObjectives).toEqual(['Explain forces']);
  render(<CourseNavigator course={accepted} selected={accepted.id} select={vi.fn()} change={vi.fn()} editable issues={new Set()}/>);
  expect(screen.getByTitle('Existing module')).toBeDefined();
  for (let index = 1; index <= 6; index++) {
    expect(screen.getByTitle('Generated module ' + index)).toBeDefined();
    expect(screen.getByTitle('Generated page ' + index)).toBeDefined();
  }
  expect(screen.queryByRole('button', { name: 'Course settings' })).toBeNull();
});

test('searches the content library and creates a configured activity in the selected layout cell', async () => {
  const { page } = outline();
  const row = newBlock('layout-row', page.id);
  const cell = newBlock('layout-cell', row.id);
  const change = vi.fn();
  render(<WritingCanvas page={{ ...page, blocks: [row, cell] }} selected="" select={vi.fn()} change={change}/>);
  fireEvent.click(within(screen.getByRole('button', { name: 'Drag Layout cell' }).closest<HTMLElement>('.cv-write-item')!).getByRole('button', { name: 'Add block' }));
  const picker = screen.getByRole('dialog', { name: 'Add content' });
  const search = within(picker).getByRole('searchbox', { name: 'Search blocks' });
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: 'no-match' } });
  expect(within(picker).getByText('No matching blocks')).toBeDefined();
  fireEvent.click(within(picker).getByRole('button', { name: 'Clear filters' }));
  fireEvent.click(within(picker).getByRole('button', { name: 'Activities' }));
  fireEvent.click(within(picker).getByRole('button', { name: 'Interactive Learning Activity' }));
  fireEvent.change(within(picker).getByLabelText(/Topic/), { target: { value: 'Order the stages' } });
  fireEvent.change(within(picker).getByLabelText(/Learning goal/), { target: { value: 'Sequence the steps' } });
  fireEvent.click(within(picker).getByRole('button', { name: 'Add activity draft' }));
  expect(change.mock.lastCall?.[0].blocks.at(-1)).toMatchObject({
    parentId: cell.id, kind: 'learning-activity', fields: { title: 'Order the stages', body: 'Sequence the steps' },
  });
  expect(screen.queryByRole('dialog', { name: 'Add content' })).toBeNull();
});

test('reorders rows by dragging their handles while preserving nested content', async () => {
  const { page } = outline();
  const first = newBlock('layout-row', page.id);
  const second = newBlock('layout-row', page.id);
  first.fields.title = 'First row';
  second.fields.title = 'Second row';
  const cell = newBlock('layout-cell', second.id);
  const nested = newBlock('layout-row', cell.id);
  const content = newBlock('rich-text', cell.id);
  content.fields.body = 'Keep this with the second row.';
  const change = vi.fn();
  render(<WritingCanvas page={{ ...page, blocks: [first, second, cell, nested, content] }} selected="" select={vi.fn()} change={change}/>);
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  fireEvent.dragStart(screen.getByRole('button', { name: 'Drag Second row' }), { dataTransfer });
  const slot = screen.getByRole('button', { name: 'Place before First row' });
  fireEvent.dragOver(slot, { dataTransfer });
  fireEvent.drop(slot, { dataTransfer });
  expect(change.mock.lastCall?.[0].blocks.map(({ id }: { id: string }) => id)).toEqual([second, first, cell, nested, content].map(block => block.id));
  expect(change.mock.lastCall?.[0].blocks.slice(2)).toEqual([cell, nested, content]);
});

test('starts typing on a blank page and hands focus to Tiptap', async () => {
  const { page } = outline();
  function Fixture() {
    const [draft, change] = useState(page);
    const [selected, select] = useState('');
    return <WritingCanvas page={draft} selected={selected} select={select} change={change}/>;
  }
  render(<Fixture/>);
  const blank = screen.getByRole('textbox', { name: 'Start writing' }) as HTMLTextAreaElement;
  expect(document.activeElement).toBe(blank);
  fireEvent.change(blank, { target: { value: 'A first paragraph' } });
  const first = screen.getByRole('textbox', { name: 'Block content' });
  expect(first.textContent).toBe('A first paragraph');
  await waitFor(() => expect(document.activeElement).toBe(first));
});

test('writes a code block from scratch on the canvas and preserves source indentation', () => {
  const { page } = outline();
  function Fixture() {
    const [draft, change] = useState(page);
    const [selected, select] = useState('');
    return <WritingCanvas page={draft} selected={selected} select={select} change={change}/>;
  }
  render(<Fixture/>);
  const blank = screen.getByRole('textbox', { name: 'Start writing' });
  fireEvent.change(blank, { target: { value: '/code' } });
  fireEvent.keyDown(blank, { key: 'Enter' });
  const editor = screen.getByRole('textbox', { name: 'Source code' }) as HTMLTextAreaElement;
  expect(document.activeElement).toBe(editor);
  fireEvent.change(editor, { target: { value: 'if True:\n' } });
  editor.setSelectionRange(editor.value.length, editor.value.length);
  fireEvent.keyDown(editor, { key: 'Tab' });
  expect(editor.value).toBe('if True:\n  ');
  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(fireEvent.keyDown(editor, { key: 'Tab' })).toBe(true);
});

test('converts a paragraph from its block menu without changing its position or text', () => {
  const { page } = outline();
  const paragraph = newBlock('rich-text', page.id);
  paragraph.fields = { title: '', body: 'A heading in the making' };
  const change = vi.fn();
  render(<WritingCanvas page={{ ...page, blocks: [paragraph] }} selected="" select={vi.fn()} change={change}/>);
  fireEvent.click(screen.getByLabelText('Actions for Rich text'));
  fireEvent.click(screen.getByRole('button', { name: 'Turn into heading' }));
  expect(change.mock.lastCall?.[0].blocks[0]).toMatchObject({
    id: paragraph.id, kind: 'heading', parentId: page.id, fields: { title: 'A heading in the making' },
  });
});

test('blank pages can set and remove icons and apply a cover', () => {
  const { page } = outline();
  function Fixture() {
    const [draft, change] = useState(page);
    return <WritingCanvas page={draft} selected="" select={vi.fn()} change={change} focusTitle/>;
  }
  render(<Fixture/>);
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Page title' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add icon' }));
  fireEvent.click(screen.getAllByRole('button', { name: /Use .* icon/ })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Change icon' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove icon' }));
  expect(screen.getByRole('button', { name: 'Add icon' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Add cover' }));
  fireEvent.click(screen.getByRole('button', { name: 'coast' }));
  expect(screen.getByRole('button', { name: 'Change cover' })).toBeDefined();
});

test('inserts a Button via slash command and opens its selected page in preview', () => {
  const { page } = outline();
  const destination = { ...newNode('page', page.parentId, 1), title: 'Practice' };
  function Fixture() {
    const [draft, change] = useState(page);
    const [selected, select] = useState('');
    const [preview, setPreview] = useState(false);
    return <>
      <button type="button" onClick={() => setPreview(true)}>Preview lesson</button>
      {preview ? <StudentPage page={draft} navigation={{ pageHref: id => id === destination.id ? '/practice' : undefined }}/>
        : <WritingCanvas page={draft} pages={[destination]} selected={selected} select={select} change={change}/>}
    </>;
  }
  render(<Fixture/>);
  const blank = screen.getByRole('textbox', { name: 'Start writing' });
  fireEvent.change(blank, { target: { value: '/button' } });
  fireEvent.keyDown(blank, { key: 'Enter' });
  fireEvent.change(screen.getByLabelText('Button label'), { target: { value: 'Start practice' } });
  fireEvent.change(screen.getByLabelText('Destination page'), { target: { value: destination.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Preview lesson' }));
  expect(screen.getByRole('link', { name: 'Start practice' }).getAttribute('href')).toBe('/practice');
});

test('preserves internal Button links when copying a course and rejects unsafe website links', () => {
  const { draft, page } = outline();
  const destination = { ...newNode('page', page.parentId, 1), title: 'Practice' };
  const button = newBlock('button', page.id);
  button.fields.pageId = destination.id;
  page.blocks = [button];
  const duplicate = duplicateCourse({ ...draft, nodes: [...draft.nodes, destination] });
  expect(duplicate.nodes.find(item => item.blocks.length)?.blocks[0].fields.pageId)
    .toBe(duplicate.nodes.find(item => item.title === 'Practice')?.id);
  button.fields = { ...button.fields, target: 'url', url: 'javascript:alert(1)' };
  render(<StudentPage page={page}/>);
  expect(screen.queryByRole('link')).toBeNull();
});

test('configures and replays text animation, then renders the chosen effect in Student Preview', async () => {
  const { BlockFields } = await import('../../../../packages/runtimes/learning/src/blockRegistry');
  const { page } = outline();
  const heading = newBlock('heading', page.id);
  heading.fields.title = 'Gravity';
  const change = vi.fn();
  const { rerender, container } = render(<BlockFields block={heading} change={change}/>);
  fireEvent.change(screen.getByLabelText('Effect'), { target: { value: 'rise' } });
  const animated = change.mock.lastCall?.[0];
  expect(animated.fields.textAnimation).toBe('rise');
  rerender(<BlockFields block={animated} change={change}/>);
  fireEvent.change(screen.getByLabelText('Speed'), { target: { value: 'slow' } });
  const slower = change.mock.lastCall?.[0];
  rerender(<BlockFields block={slower} change={change}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Replay animation' }));
  expect(container.querySelector('.cv-text-motion-rise')).not.toBeNull();
  rerender(<StudentPage page={{ ...page, blocks: [slower] }}/>);
  const motion = container.querySelector<HTMLElement>('.cv-text-motion-rise');
  expect(motion?.style.animationDuration).toBe('750ms');
  expect(motion?.textContent).toBe('Gravity');
});

test('round-trips page JSON with new block IDs and the same nested reading order', async () => {
  const { exportPageJson, importPageJson, pagePrompt } = await import('./pageJson');
  const { draft, page } = outline();
  const group = newBlock('container', page.id);
  const paragraph = newBlock('rich-text', group.id);
  paragraph.fields.body = '**Gravity** pulls objects together.';
  const source = { ...page, title: 'Gravity', description: 'Explore forces', blocks: [group, paragraph] };
  const portable = exportPageJson(source);
  const imported = importPageJson(JSON.stringify(portable), page);
  expect(imported.blocks[0].id).not.toBe(group.id);
  expect(imported.blocks[1].parentId).toBe(imported.blocks[0].id);
  expect(exportPageJson(imported)).toEqual(portable);
  expect(pagePrompt(source, draft)).toContain('Course context:');
  expect(() => importPageJson(JSON.stringify({ ...portable, blocks: [
    { ...portable.blocks[0], parent: portable.blocks[0].id },
  ] }), page)).toThrow('circular parent');
});

test('accepts an AI-generated lesson title, introduction and blocks as one draft change', async () => {
  const { prepareProposal } = await import('./StudioAssistant');
  const { acceptProposal } = await import('../../../../packages/application/src/course/studioProposals');
  const { parseAssistantResult } = await import('./assistantContract');
  const { draft, page } = outline();
  const result = parseAssistantResult('page', {
    title: 'Gravity', description: 'Observe how gravity affects objects.',
    blocks: [{ kind: 'rich-text', title: 'Gravity in action', body: 'Drop a ball and observe what happens.' }],
  });
  const next = acceptProposal(draft, prepareProposal(draft, page, result)).nodes.find(node => node.id === page.id);
  expect(next).toMatchObject({ title: 'Gravity', description: 'Observe how gravity affects objects.', blocks: [{ kind: 'rich-text' }] });
});

test('opens an earlier single flashcard as a one-card deck after page JSON import', async () => {
  const { exportPageJson, importPageJson } = await import('./pageJson');
  const { page } = outline();
  const block = { ...newBlock('flashcard', page.id), fields: { title: 'What is recall?', body: '**Retrieving** information.' } };
  const revised = importPageJson(JSON.stringify(exportPageJson({ ...page, blocks: [block] })), page);
  render(<StudentPage page={revised}/>);
  expect(screen.getByText('Revision card 1 / 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /What is recall/ }));
  expect(screen.getByText('Retrieving').tagName).toBe('STRONG');
});

test('checks pasted page JSON before applying it to a blank page', async () => {
  const { PageJsonPanel } = await import('./PageJsonPanel');
  const { draft, page } = outline();
  const change = vi.fn();
  render(<PageJsonPanel course={draft} page={page} change={change} close={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Import JSON' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Import JSON' }), { target: { value: JSON.stringify({
    version: 1, title: 'Motion', description: 'An introduction',
    blocks: [{ id: 'explanation', parent: null, kind: 'rich-text', fields: { body: 'Describe motion.' } }],
  }) } });
  fireEvent.click(screen.getByRole('button', { name: 'Check JSON' }));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Apply to this page' }));
  expect(change.mock.lastCall?.[0]).toMatchObject({ id: page.id, title: 'Motion', blocks: [{ fields: { body: 'Describe motion.' } }] });
});

test('creates the 20-mark assessment template and flags incomplete or mismatched rubrics', async () => {
  const { BlockFields } = await import('../../../../packages/runtimes/learning/src/blockRegistry');
  const { assessmentErrors, parseAssessment, twentyMarkTemplate } = await import('../../../../packages/runtimes/learning/src/writtenAssessmentModel');
  const { page } = outline();
  const exam = newBlock('assessment', page.id);
  const change = vi.fn();
  render(<BlockFields block={exam} change={change}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Use 20-mark template' }));
  const updated = change.mock.lastCall?.[0];
  expect(JSON.parse(updated.fields.assessment).sections.map(section => section.questions.length)).toEqual([5, 5, 1]);
  expect(assessmentErrors(updated.fields)[0]).toMatch(/prompt|rubric/);
  const ready = twentyMarkTemplate();
  for (const section of ready.sections) {
    for (const question of section.questions) {
      question.prompt = 'Explain a concept';
      question.modelAnswer = 'Describe the idea using evidence.';
      question.rubric[0].description = 'Correct explanation grounded in the lesson.';
    }
  }
  expect(parseAssessment(ready).totalMarks).toBe(20);
  ready.sections[0].questions[0].rubric[0].points = 2;
  expect(() => parseAssessment(ready)).toThrow(/Criterion points/);
});
