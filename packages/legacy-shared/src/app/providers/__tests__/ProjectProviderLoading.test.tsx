import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createTestProject } from '../../../test/fixtures/projectFixtures';
import { summarizeProject } from '../../../../../domain/src/project/projectSummary';

const mocks = vi.hoisted(() => ({ library: vi.fn(), load: vi.fn(), template: vi.fn(), save: vi.fn(), folders: vi.fn(), uid: 'creator' }));
vi.mock('../AuthProvider', () => ({ useAuth: () => ({ user: { uid: mocks.uid, email: 'creator@example.com' }, email: 'creator@example.com', isAuthenticated: true, accountAccess: { permissions: { canCreateLessons: true } } }) }));
vi.mock('../../../../../infrastructure/src/client/projectService', () => ({ listProjectLibrary: mocks.library, loadUserProject: mocks.load, loadProjectTemplate: mocks.template, saveUserProject: mocks.save, listLessonFolders: mocks.folders }));
import { ProjectProvider, useProjects } from '../ProjectProvider';

let context: ReturnType<typeof useProjects>;
function Consumer() { context = useProjects(); return <span>{context.draft.title}</span>; }
const project = createTestProject({ creatorId: 'creator' });
beforeEach(() => {
  vi.clearAllMocks(); mocks.uid = 'creator';
  window.localStorage.clear();
  mocks.library.mockResolvedValue({ projects: [summarizeProject(project)], templates: [] });
  mocks.load.mockResolvedValue(project);
  mocks.template.mockResolvedValue({ ...project, id: 'template' });
  mocks.save.mockImplementation(async project => project);
  mocks.folders.mockResolvedValue([]);
});

test('dashboard uses summaries without downloading full lessons, and state changes do not reload the library', async () => {
  const view = render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  expect(context.projectSummaries[0].interactionCount).toBe(project.interactions.length);
  expect(context.projects).toEqual([]);
  expect(mocks.load).not.toHaveBeenCalled(); expect(mocks.template).not.toHaveBeenCalled();
  await act(async () => { context.updateDraft({ title: 'Updated draft' }); });
  view.rerender(<ProjectProvider><Consumer /></ProjectProvider>);
  expect(mocks.library).toHaveBeenCalledTimes(1);
  expect(mocks.folders).toHaveBeenCalledTimes(1);
});

test('opening a lesson shares the in-flight read and retains complete content', async () => {
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  await act(async () => { await Promise.all([context.ensureProject(project.id), context.ensureProject(project.id)]); });
  expect(mocks.load).toHaveBeenCalledTimes(1);
  expect(context.projects[0]).toEqual(project);
});

test('duplication loads full content before saving a new lesson', async () => {
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  await act(async () => { await context.duplicateProject(project.id); });
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ interactions: project.interactions, transcript: project.transcript, bookmarks: project.bookmarks }), expect.anything(), expect.anything());
  expect(mocks.save.mock.calls[0][0].id).not.toBe(project.id);
});

test('moving an unopened lesson preserves its full contents', async () => {
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  await act(async () => { await context.moveProjectToFolder(project.id, 'folder'); });
  expect(mocks.save.mock.calls[0][0]).toMatchObject({ folderId: 'folder', interactions: project.interactions, transcript: project.transcript });
});

test('template use loads the template document and copies its checkpoints', async () => {
  const template = { ...project, id: 'template' };
  mocks.library.mockResolvedValue({ projects: [], templates: [summarizeProject(template)] });
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  await act(async () => { await context.createProjectFromTemplate('template'); });
  expect(mocks.template).toHaveBeenCalledWith('template');
  expect(mocks.load).not.toHaveBeenCalled();
  expect(mocks.save.mock.calls[0][0].interactions).toEqual(project.interactions);
});

test('failed library loads are retryable without falling back to full downloads', async () => {
  mocks.library.mockRejectedValueOnce(new Error('Unavailable'));
  render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryError).toBe('Unavailable'));
  await act(async () => context.retryLibrary());
  await waitFor(() => expect(context.libraryError).toBeNull());
  expect(context.projectSummaries).toHaveLength(1);
  expect(mocks.load).not.toHaveBeenCalled();
});

test('switching accounts rejects a late lesson read and clears loaded documents', async () => {
  let finish!: (project: ReturnType<typeof createTestProject>) => void;
  mocks.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<ProjectProvider><Consumer /></ProjectProvider>);
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  const pending = context.ensureProject(project.id);
  const rejected = expect(pending).rejects.toThrow('Account changed');
  mocks.uid = 'other';
  mocks.library.mockResolvedValue({ projects: [], templates: [] });
  view.rerender(<ProjectProvider><Consumer /></ProjectProvider>);
  await act(async () => { finish(project); await rejected; });
  await waitFor(() => expect(context.libraryLoading).toBe(false));
  expect(context.projects).toEqual([]); expect(context.projectSummaries).toEqual([]);
});
