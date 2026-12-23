import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { LearnerLibrary } from '../../../../../../packages/infrastructure/src/client/learnerLibraryService';
const mocks = vi.hoisted(() => ({ library: vi.fn(), activity: vi.fn(), start: vi.fn(), navigate: vi.fn(), folders: vi.fn(), role: 'individual_learner' }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ getLearnerLibrary: mocks.library, getLearnerInteractionEvents: mocks.activity, startLibraryLesson: mocks.start }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ displayName: 'Taylor', accountAccess: { role: mocks.role } }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: mocks.navigate }) }));
vi.mock('../../../../../../packages/infrastructure/src/client/learnerFolderService', () => ({ learnerFolders: mocks.folders }));
import { LearnerHomeScreen } from '../LearnerHomeScreen';
const library: LearnerLibrary = {
  enrolled: [
    { deploymentId: 'active', title: 'Understanding oceans', description: 'Ocean science', thumbnailUrl: '', versionLabel: '1', durationSeconds: 600, visibility: 'organization', sessionId: 'old-session', status: 'In Progress', watchPercent: 42, lastActivityAt: 20, timeSpentSeconds: 250 },
    { deploymentId: 'done', title: 'Creative thinking', description: 'Grow your ideas', thumbnailUrl: '', versionLabel: '1', durationSeconds: 300, visibility: 'free_platform', sessionId: 'completed-session', status: 'Passed', watchPercent: 100, score: 90 },
  ],
  discoverable: [{ deploymentId: 'new', title: 'Digital safety', description: 'Stay safe online', thumbnailUrl: '', versionLabel: '1', durationSeconds: 120, visibility: 'invite_only', assigned: true }],
};
beforeEach(() => { vi.resetAllMocks(); mocks.folders.mockResolvedValue({ folders: [], lessonFolders: {} }); mocks.role = 'individual_learner'; sessionStorage.clear(); mocks.library.mockResolvedValue(library); mocks.activity.mockResolvedValue([]); mocks.start.mockResolvedValue({ sessionId: 'current-session', deploymentId: 'active' }); });

test('lesson cards without a thumbnail display the branded default cover', async () => {
  render(<LearnerHomeScreen />);
  const card = await screen.findByRole('article', { name: 'Digital safety' });
  expect(card.querySelector('img')).toHaveAttribute('src', '/images/default-lesson-thumbnail.png');
});

test('Video lesson library shows platform examples and invitations while My video lessons keeps progress', async () => {
  const base = library.discoverable[0];
  mocks.library.mockResolvedValue({
    ...library,
    discoverable: [
      base,
      { ...base, deploymentId: 'example', title: 'Platform physics', exampleLesson: true },
      { ...base, deploymentId: 'invitation', title: 'Invited biology', assigned: false, invited: true, invitationPending: true },
    ],
  });
  const page = render(<LearnerHomeScreen catalog />);
  expect(screen.getByRole('heading', { name: 'Video lesson library' })).toBeVisible();
  expect(await screen.findByRole('article', { name: 'Platform physics' })).toBeVisible();
  expect(screen.getByRole('article', { name: 'Creative thinking' })).toBeVisible();
  expect(screen.getByRole('article', { name: 'Invited biology' })).toHaveTextContent('Invitation pending');
  expect(screen.queryByRole('article', { name: 'Understanding oceans' })).not.toBeInTheDocument();
  expect(mocks.library).toHaveBeenCalledWith({ catalog: true });
  expect(mocks.folders).not.toHaveBeenCalled();
  page.unmount();

  render(<LearnerHomeScreen />);
  expect(screen.getByRole('heading', { name: 'My video lessons' })).toBeVisible();
  expect(await screen.findByRole('article', { name: 'Understanding oceans' })).toBeVisible();
  expect(screen.queryByRole('article', { name: 'Platform physics' })).not.toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'Invited biology' })).not.toBeInTheDocument();
});

test.each([
  ['individual_learner', '/app/learn', 'free_platform'],
  ['organization_learner', '/app/org/learn', 'organization'],
] as const)('%s can start a discoverable lesson and file it from My video lessons', async (role, learnRoute, visibility) => {
  mocks.role = role;
  const example = { ...library.discoverable[0], deploymentId: 'example', title: 'Platform physics', visibility, assigned: false };
  mocks.library.mockResolvedValue({ enrolled: [], discoverable: [example] });
  mocks.start.mockImplementation(async () => {
    mocks.library.mockResolvedValue({ enrolled: [{ ...example, sessionId: 'opened', status: 'In Progress' }], discoverable: [] });
    return { deploymentId: 'example', sessionId: 'opened' };
  });
  mocks.folders.mockImplementation(async action => ({
    folders: [{ id: 'science', name: 'Science' }],
    lessonFolders: action?.action === 'move' ? { example: action.folderId } : {},
  }));

  const user = userEvent.setup();
  const catalogPage = render(<LearnerHomeScreen catalog />);
  await user.click(await screen.findByRole('button', { name: 'Open Platform physics' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(`${learnRoute}/example`));
  catalogPage.unmount();

  render(<LearnerHomeScreen />);
  const folder = await screen.findByRole('combobox', { name: 'Folder for Platform physics' });
  await waitFor(() => expect(folder).toBeEnabled());
  await user.selectOptions(folder, 'science');
  expect(mocks.folders).toHaveBeenCalledWith({ action: 'move', deploymentId: 'example', folderId: 'science' });
  await user.click(screen.getByRole('button', { name: 'Science' }));
  expect(screen.getByRole('article', { name: 'Platform physics' })).toBeVisible();
});

test.each(['individual_learner', 'organization_learner'])('%s can create folders, move lessons, filter and delete a folder without losing lessons', async role => {
  mocks.role = role;
  let state = { folders: [] as { id: string; name: string }[], lessonFolders: {} as Record<string, string> };
  mocks.folders.mockImplementation(async action => {
    if (action?.action === 'create') state = { ...state, folders: [{ id: 'science', name: action.name }] };
    if (action?.action === 'move') state = { ...state, lessonFolders: { [action.deploymentId]: action.folderId } };
    if (action?.action === 'delete') state = { folders: [], lessonFolders: {} };
    return state;
  });
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await screen.findByRole('article', { name: 'Understanding oceans' });
  expect(screen.queryByRole('textbox', { name: 'New folder name' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'New folder' }));
  await user.type(screen.getByRole('textbox', { name: 'New folder name' }), 'Science');
  await user.click(screen.getByRole('button', { name: 'Create folder' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Folder for Understanding oceans' }), 'science');
  await user.click(screen.getByRole('button', { name: /^Science$/ }));
  expect(screen.getByRole('button', { name: /^Science$/ })).toHaveAttribute('aria-current', 'location');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('article', { name: 'Understanding oceans' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Delete folder' }));
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.getByRole('combobox', { name: 'Folder for Understanding oceans' })).toHaveValue('');
});

test('failed folder moves keep the lesson unfiled and offer recovery', async () => {
  const state = { folders: [{ id: 'science', name: 'Science' }], lessonFolders: {} };
  mocks.folders.mockResolvedValueOnce(state).mockRejectedValueOnce(new Error('Could not save folder.'));
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await screen.findByRole('article', { name: 'Understanding oceans' });
  await user.selectOptions(screen.getByRole('combobox', { name: 'Folder for Understanding oceans' }), 'science');
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save folder.');
  expect(screen.getByRole('combobox', { name: 'Folder for Understanding oceans' })).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Reload folders' })).toBeEnabled();
});

test.each(['individual_learner', 'organization_learner'])('%s sees enabled and disabled lesson features in the library', async role => {
  mocks.role = role;
  mocks.library.mockResolvedValue({ enrolled: [{ ...library.enrolled[0], assessmentEnabled: true, noSkipEnabled: true, aiHelpEnabled: false }], discoverable: [] });
  render(<LearnerHomeScreen />);
  const card = within(await screen.findByRole('article', { name: 'Understanding oceans' }));
  expect(card.getByLabelText('Assessment enabled')).toBeVisible();
  expect(card.getByLabelText('No-skip playback enabled')).toBeVisible();
  expect(card.getByLabelText('AI help disabled')).toBeVisible();
});

test('organization learner opens the lesson in the organization app container', async () => {
  mocks.role = 'organization_learner';
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await user.click(within(await screen.findByRole('article', { name: 'Understanding oceans' })).getByRole('button', { name: 'Continue lesson' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/org/learn/active'));
  expect(sessionStorage.getItem('vlearn_active_learner_session_active')).toBe('current-session');
});
test('search and status filters narrow lessons and can be cleared', async () => {
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await screen.findByRole('article', { name: 'Digital safety' });
  await user.type(screen.getByRole('searchbox', { name: 'Search video lessons' }), 'safety');
  expect(screen.getAllByRole('article')).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: /Completed 1/ }));
  expect(screen.getByText('No video lessons match this view')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getAllByRole('article')).toHaveLength(3);
});
test('completed lessons have a revisit action instead of appearing unfinished', async () => {
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await screen.findByRole('article', { name: 'Creative thinking' });
  await user.click(screen.getByRole('button', { name: /Completed 1/ }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Revisit lesson' })).toBeVisible();
  expect(screen.getByText('Video lesson score: 90%')).toBeVisible();
});
test('opening a lesson from its thumbnail validates access and uses the returned session', async () => {
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  const card = await screen.findByRole('article', { name: 'Understanding oceans' });
  await user.click(within(card).getByRole('button', { name: 'Open Understanding oceans' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/learn/active'));
  expect(mocks.start).toHaveBeenCalledWith('active');
  expect(sessionStorage.getItem('vlearn_active_learner_session_active')).toBe('current-session');
});
test('failed start can be retried without losing the library', async () => {
  mocks.start.mockRejectedValueOnce(new Error('Lesson access is unavailable.'));
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await user.click(within(await screen.findByRole('article', { name: 'Understanding oceans' })).getByRole('button', { name: 'Continue lesson' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Lesson access is unavailable.');
  expect(screen.getAllByRole('article')).toHaveLength(3);
  await user.click(screen.getByRole('button', { name: 'Retry video lesson' }));
  await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/app/learn/active'));
});
test('failed library load has a working retry without fetching activity', async () => {
  mocks.library.mockRejectedValueOnce(new Error('Connection unavailable.'));
  mocks.activity.mockRejectedValue(new Error('Activity unavailable.'));
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable.');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('article', { name: 'Digital safety' })).toBeVisible();
  expect(mocks.activity).not.toHaveBeenCalled();
});
test('sorts by duration without showing the removed sidebar panels', async () => {
  mocks.activity.mockResolvedValue([{ id: 'presented', event: 'presented', recordedAt: Date.now(), interactionType: 'multiple-choice' }]);
  const user = userEvent.setup(); render(<LearnerHomeScreen />);
  await screen.findByRole('article', { name: 'Digital safety' });
  await user.selectOptions(screen.getByLabelText('Sort video lessons'), 'shortest');
  expect(screen.getAllByRole('article').map(card => card.getAttribute('aria-label'))).toEqual(['Digital safety', 'Creative thinking', 'Understanding oceans']);
  expect(screen.queryByRole('button', { name: 'View lesson activity' })).not.toBeInTheDocument();
  expect(screen.queryByText('TIME WELL SPENT')).not.toBeInTheDocument();
  expect(screen.queryByText('Need a hand?')).not.toBeInTheDocument();
  expect(mocks.activity).not.toHaveBeenCalled();
});

test('assigned lessons are visible before starting and labelled on the dashboard', async () => {
  mocks.library.mockResolvedValue({ enrolled: [], discoverable: [{ ...library.discoverable[0], assigned: true, assignedByName: 'Lesson Admin' }] });
  render(<LearnerHomeScreen />);
  const card = await screen.findByRole('article', { name: 'Digital safety' });
  expect(within(card).getByText('Assigned to you')).toBeVisible();
  expect(within(card).getByText('Assigned by Lesson Admin')).toBeVisible();
});

test('continue lesson spotlight identifies who assigned the enrolled lesson', async () => {
  mocks.library.mockResolvedValue({ enrolled: [{ ...library.enrolled[0], assigned: true, assignedByName: 'Continue Lesson Admin' }], discoverable: [] });
  render(<LearnerHomeScreen />);
  const spotlight = await screen.findByRole('region', { name: 'Pick up where you left off' });
  expect(within(spotlight).getByText('Assigned by Continue Lesson Admin')).toBeVisible();
});

test('lesson loading and refresh never fetch checkpoint activity', async () => {
  mocks.activity.mockReturnValue(new Promise(() => {}));
  render(<LearnerHomeScreen />);
  const card = await screen.findByRole('article', { name: 'Digital safety' });
  expect(within(card).getByRole('button', { name: 'Start lesson' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Refresh video lessons' })).toBeEnabled();
  await userEvent.setup().click(screen.getByRole('button', { name: 'Refresh video lessons' }));
  expect(mocks.activity).not.toHaveBeenCalled();
});
