import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { buildPublishedVideoManifest } from '../../../../../../packages/domain/src/publishing/buildPublishedVideoManifest';
import type { PublishedDeployment } from '../../../../../../packages/domain/src/deployment';
const mocks = vi.hoisted(() => ({ props: null as any, seek: vi.fn(), play: vi.fn(), reporter: { reportCompleted: vi.fn(), reportInteraction: vi.fn(), reportProgress: vi.fn() } }));
vi.mock('../../../../../../packages/infrastructure/src/client/firebase', () => ({ auth: { currentUser: { uid: 'learner', getIdToken: async () => 'token' } } }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'learner' }, isLoading: false }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../../../../../../packages/runtimes/video/src/embed', () => ({ useEmbedRuntimeBridge: () => mocks.reporter }));
vi.mock('../../creator/components/editor/player/VideoPlayer', async () => {
  const { forwardRef, useImperativeHandle } = await import('react');
  return { InteractiveVideoPlayer: forwardRef((props: any, ref) => {
    mocks.props = props;
    useImperativeHandle(ref, () => ({ seek: mocks.seek, restoreProgress: (time: number) => time, play: mocks.play, pause: vi.fn(), exitFullscreen: vi.fn() }));
    return <div>Lesson player<button onClick={() => props.onProgressChange({ currentTime: 30, furthestWatchedTime: 30, playing: false })}>Watch part</button><button onClick={() => props.onProgressChange({ currentTime: 42, furthestWatchedTime: 42, playing: false })}>Reach threshold</button><button onClick={() => props.onProgressChange({ currentTime: 46, furthestWatchedTime: 46, playing: false })}>Finish video</button><button onClick={() => props.onInteractionComplete(props.project.interactions[0], true)}>Pass checkpoint</button></div>;
  }) };
});
vi.mock('../CertificationAssessment', () => ({ CertificationAssessment: () => <div>Assessment start screen</div> }));
vi.mock('../LessonSessionGate', () => ({ LessonSessionGate: ({ children }: any) => children('active-lease', vi.fn(), null) }));
import { PublishedEmbedRuntime } from '../PublishedEmbedScreen';
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => vi.clearAllMocks());
test.each([false, true])('assessment is visible from the start and never overlays the video (preview=%s)', async preview => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notes: [] }) }));
  const project = createTestProject({ interactions: [], publishing: { completion: { requiredWatchPercent: 90, requireRequiredInteractions: false, requirePassingScore: false, passingScorePercent: 0 } } });
  const manifest = buildPublishedVideoManifest(project);
  manifest.certification = { enabled: true } as typeof manifest.certification;
  render(<PublishedEmbedRuntime deployment={{ id: 'lesson', manifest, projectSnapshot: project } as PublishedDeployment} learnerSessionId="session" preview={preview} />);
  expect(screen.getByText('Assessment start screen')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Finish video' }));
  expect(screen.getByText('Assessment start screen')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(mocks.props.overlayControls).toBe(false);
  expect(mocks.props.fullscreenOverlay.props.inline).toBe(true);
});

test('video end below the pass mark offers checkpoint practice', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notes: [] }) }));
  const project = createTestProject({ publishing: { completion: { requiredWatchPercent: 90, requireRequiredInteractions: false, requirePassingScore: true, passingScorePercent: 70 } } });
  const manifest = buildPublishedVideoManifest(project); manifest.certification = { enabled: true } as typeof manifest.certification;
  render(<PublishedEmbedRuntime deployment={{ id: 'graded', manifest, projectSnapshot: project } as PublishedDeployment} learnerSessionId="session" />);
  fireEvent.click(screen.getByRole('button', { name: 'Finish video' }));
  expect(screen.getByText(/Earn at least 70%/)).toHaveTextContent('Your current score is 0%');
  fireEvent.click(screen.getByRole('button', { name: 'Retake lesson' }));
  expect(mocks.seek).toHaveBeenCalledWith(0);
  expect(mocks.play).toHaveBeenCalled();
});

test('completion persistence failure offers a real save retry', async () => {
  let completedCalls = 0;
  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (_url, options) => {
    const type = options?.body ? JSON.parse(options.body).type : '';
    return { ok: type !== 'completed' || ++completedCalls > 1, status: 500, json: async () => ({ notes: [] }) };
  }));
  const project = createTestProject({ interactions: [], publishing: { completion: { requiredWatchPercent: 90, requireRequiredInteractions: false, requirePassingScore: false, passingScorePercent: 0 } } });
  const manifest = buildPublishedVideoManifest(project); manifest.certification = { enabled: true } as typeof manifest.certification;
  render(<PublishedEmbedRuntime deployment={{ id: 'retry', manifest, projectSnapshot: project } as PublishedDeployment} learnerSessionId="session" />);
  fireEvent.click(screen.getByRole('button', { name: 'Finish video' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry saving progress' }));
  await waitFor(() => expect(completedCalls).toBeGreaterThan(1));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('YouTube lessons render captions and notes tabs outside the player', () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notes: [] }) }));
  const project = createTestProject({ videoType: 'youtube', transcript: [{ id: 'caption', startTime: 0, endTime: 5, text: 'Welcome to this YouTube lesson.' }] });
  const manifest = buildPublishedVideoManifest(project);
  render(<PublishedEmbedRuntime deployment={{ id: 'youtube', manifest, projectSnapshot: project } as PublishedDeployment} learnerSessionId="session" preview />);
  expect(screen.getByRole('complementary', { name: 'Learner resources' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Captions/ }));
  expect(screen.getByText('Welcome to this YouTube lesson.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Notes/ }));
  expect(screen.getByText('Test note.')).toBeVisible();
  expect(mocks.props.showCaptionsControl).toBe(true);
});

test('learners can review timed summaries and open related resources outside the video', () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ notes: [] }) }));
  const project = createTestProject({ publishing: { studyMaterials: {
    sectionSummaries: [{ id: 's', title: 'Core idea', startTime: 10, endTime: 25, summary: 'A useful takeaway.' }],
    resources: [{ id: 'r', kind: 'link', title: 'Further reading', startTime: 10, endTime: 25, url: 'https://example.com/reading' }],
  } } });
  const manifest = buildPublishedVideoManifest(project);
  render(<PublishedEmbedRuntime deployment={{ id: 'study', manifest, projectSnapshot: project } as PublishedDeployment} learnerSessionId="session" preview />);
  fireEvent.click(screen.getByRole('button', { name: /Section summaries/ }));
  expect(screen.getByText('A useful takeaway.')).toBeVisible();
  expect(screen.getByText('00:10 - 00:25')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Jump to Core idea' }));
  expect(mocks.seek).toHaveBeenCalledWith(10);
  fireEvent.click(screen.getByRole('button', { name: /Extra resources/ }));
  const link = screen.getByRole('link', { name: /Open resource Further reading/ });
  expect(link).toHaveAttribute('href', 'https://example.com/reading');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});
