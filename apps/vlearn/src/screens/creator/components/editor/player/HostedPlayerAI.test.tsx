import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InteractiveVideoPlayer } from './InteractiveVideoPlayer';
import type { InteractiveVideoProject } from '../../../../../../../../packages/domain/src/project/types';
vi.mock('../../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { getIdToken: async () => 'learner-token' } }) }));
vi.mock('../../../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../../../../../../../../packages/infrastructure/src/client/aiAppCheck', () => ({ aiAppCheckHeaders: async () => ({}) }));
const project: InteractiveVideoProject = {
  bookmarks: [], createdTimestamp: 0, updatedTimestamp: 0, id: 'saved-project', title: 'Hosted lesson', description: '', videoType: 'direct', videoUrl: 'https://example.com/lesson.mp4', duration: 60,
  playbackRestrictions: { sequentialViewing: false },
  interactions: [{ id: 'check', type: 'concept-check', title: 'River check', question: 'Which river?', timestamp: 0, required: true, pauseVideo: true, x: 50, y: 50 }],
};
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
test.each([false, true])('hosted player forwards lesson context and pending review through its engine (fullscreen=%s)', async fullscreen => {
  const request = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'AI unavailable' }) });
  vi.stubGlobal('fetch', request);
  const complete = vi.fn();
  render(<InteractiveVideoPlayer project={project} mode="learner" aiDeploymentId="published-lesson" onInteractionComplete={complete} />);
  if (fullscreen) {
    fireEvent.click(screen.getByRole('button', { name: /enter fullscreen/i }));
    await screen.findByRole('button', { name: /exit fullscreen/i });
  }
  fireEvent.click(screen.getByRole('button', { name: /Open River check/ }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Nile' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check understanding' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('AI unavailable'));
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ projectId: 'saved-project', deploymentId: 'published-lesson', interactionId: 'check', learnerAnswer: 'Nile' });
  fireEvent.click(screen.getByRole('button', { name: 'Submit for review & continue' }));
  expect(complete).toHaveBeenCalledWith(project.interactions[0], undefined, { textAnswer: 'Nile', reviewStatus: 'pending', mediaTime: 0 });
  await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
});

test('hosted player retries AI with the retained answer and continues after evaluation', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Temporary failure' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ isCorrect: true, feedback: 'Correct river.' }) });
  vi.stubGlobal('fetch', request);
  const complete = vi.fn();
  render(<InteractiveVideoPlayer project={project} mode="learner" aiDeploymentId="published-lesson" onInteractionComplete={complete} />);
  fireEvent.click(screen.getByRole('button', { name: /Open River check/ }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Nile' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check understanding' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry AI feedback' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Continue video' }));
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({ deploymentId: 'published-lesson', learnerAnswer: 'Nile' });
  expect(complete).toHaveBeenCalledWith(project.interactions[0], true, { textAnswer: 'Nile', mediaTime: 0 });
  await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
});
