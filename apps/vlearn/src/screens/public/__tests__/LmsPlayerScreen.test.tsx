import { forwardRef, useImperativeHandle } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ bridge: vi.fn(), restore: vi.fn(), interaction: vi.fn(), completed: vi.fn(), props: null as any }));
vi.mock('../../../../../../packages/runtimes/video/src/embed', () => ({ useEmbedRuntimeBridge: (options: any) => { mocks.bridge(options); return { reportInteraction: mocks.interaction, reportCompleted: mocks.completed, reportError: vi.fn() }; } }));
vi.mock('../../creator/components/editor/player/VideoPlayer', () => ({ InteractiveVideoPlayer: forwardRef(function Player(props: any, ref) {
  mocks.props = props;
  useImperativeHandle(ref, () => ({ restoreProgress: mocks.restore }));
  return <div>Lesson video</div>;
}) }));
import { LmsPlayerScreen } from '../LmsPlayerScreen';

const manifest = { project: { id: 'project', title: 'LMS lesson' }, manifestId: 'manifest', media: { duration: 60 }, completion: { requiredWatchPercent: 90, requireRequiredInteractions: true, requirePassingScore: false, passingScorePercent: 70 }, interactions: [], scoring: { totalAvailablePoints: 0 } };
const deployment = { id: 'lesson', manifest, projectSnapshot: { title: 'LMS lesson', interactions: [] } };
const launch = { mode: 'lti' as const, token: 'a'.repeat(43) };
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => vi.unstubAllGlobals());

test('opens an LMS lesson without Firebase sign-in and restores saved progress', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ deployment, evidence: { currentTime: 20, furthestWatchedTime: 30, interactionAttempts: {} }, gradeSyncAvailable: true })));
  vi.stubGlobal('fetch', fetchMock);
  render(<LmsPlayerScreen deploymentId="lesson" launch={launch} />);
  await screen.findByRole('heading', { name: 'LMS lesson' });
  expect(mocks.restore).toHaveBeenCalledWith(20, 30, {});
  expect(fetchMock).toHaveBeenCalledWith('/api/lti/session', expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${launch.token}` }) }));
  expect(screen.getByText(/50% watched/)).toBeVisible();
});
test('SCORM waits for LMS restore before reporting progress', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ deployment }))));
  render(<LmsPlayerScreen deploymentId="lesson" launch={{ ...launch, mode: 'scorm' }} />);
  await screen.findByRole('heading', { name: 'LMS lesson' });
  expect(mocks.bridge.mock.calls.at(-1)?.[0].reportingEnabled).toBe(false);
  act(() => mocks.bridge.mock.calls.at(-1)?.[0].onRestore({ currentTime: 30, furthestWatchedTime: 40, interactionAttempts: {} }));
  expect(mocks.restore).toHaveBeenCalledWith(30, 40, {});
  expect(mocks.bridge.mock.calls.at(-1)?.[0].reportingEnabled).toBe(true);
});
test('rejects a session for a different publication', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ deployment: { ...deployment, id: 'other' } }))));
  render(<LmsPlayerScreen deploymentId="lesson" launch={launch} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('different lesson');
});
test('grade sync failures offer a retry and preserve the lesson', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ deployment, gradeSyncAvailable: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ gradeSync: 'failed' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ gradeSync: 'sent' })));
  vi.stubGlobal('fetch', fetchMock);
  render(<LmsPlayerScreen deploymentId="lesson" launch={launch} />);
  const button = await screen.findByRole('button', { name: 'Save and sync grade' });
  fireEvent.click(button);
  await screen.findByText('Progress saved. Grade sync failed; retry below.');
  expect(screen.getByText('Lesson video')).toBeVisible();
  fireEvent.click(button);
  await screen.findByText('Grade sent to your LMS.');
  const payload = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(payload.syncGrade).toBe(true);
  expect(payload).not.toHaveProperty('userId');
  expect(payload).not.toHaveProperty('score');
});
test('completion triggers one grade sync for the completed score', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ deployment, gradeSyncAvailable: true })))
    .mockImplementation(async () => new Response(JSON.stringify({ gradeSync: 'sent' })));
  vi.stubGlobal('fetch', fetchMock);
  render(<LmsPlayerScreen deploymentId="lesson" launch={launch} />);
  await screen.findByRole('heading', { name: 'LMS lesson' });
  act(() => mocks.props.onProgressChange({ currentTime: 60, furthestWatchedTime: 60, playing: false }));
  await screen.findByText('Grade sent to your LMS.');
  act(() => mocks.props.onProgressChange({ currentTime: 60, furthestWatchedTime: 60, playing: false }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
});
