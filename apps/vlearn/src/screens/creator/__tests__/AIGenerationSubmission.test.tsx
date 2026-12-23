import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
const mocks = vi.hoisted(() => ({ navigate: vi.fn(), update: vi.fn(), reload: vi.fn(), select: vi.fn(), fetch: vi.fn() }));
const project = createTestProject();
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({
  useRouter: () => ({ match: { kind: 'editor', projectId: 'test-project-001' }, navigate: mocks.navigate }),
  projectRoutes: { editTimeline: (id: string) => `/app/projects/${id}/edit/timeline` },
}));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/ProjectProvider', () => ({ useProjects: () => ({ projects: [project], selectedProjectId: project.id, updateProject: mocks.update, reloadProject: mocks.reload, getSaveState: () => ({status: 'saved'}), setSelectedProjectId: mocks.select }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'light' }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ credits: 0, user: { getIdToken: async () => 'token' }, refreshCredits: async () => 0 }) }));
import { AIGenerationSetupScreen } from '../AIGenerationSetupScreen';
beforeEach(() => { vi.clearAllMocks(); window.localStorage.clear(); vi.useFakeTimers(); vi.stubGlobal('fetch', mocks.fetch); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('queues a job, polls progress, and reloads the server project without saving stale data', async () => {
  mocks.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ jobId: 'job1', status: 'queued' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'generating', completedChunks: 1, totalChunks: 3 }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'completed' }) });
  render(<AIGenerationSetupScreen />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Generate$/ })); });
  expect(mocks.fetch).toHaveBeenCalledWith('/api/generate-interactions', expect.objectContaining({ method: 'POST' }));
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(screen.getAllByText(/Generating 1\/3/).length).toBeGreaterThan(0);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(mocks.reload).toHaveBeenCalledWith(project.id);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.navigate).toHaveBeenCalledWith(`/app/projects/${project.id}/edit/timeline`);
});

test('credit rejection stays on setup and shows the server error', async () => {
  mocks.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Your organization AI-credit allowance has been reached.' }) });
  render(<AIGenerationSetupScreen />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Generate$/ })); });
  expect(screen.getByRole('alert')).toHaveTextContent('AI-credit allowance has been reached');
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: /^Generate$/ })).toBeEnabled();
});
