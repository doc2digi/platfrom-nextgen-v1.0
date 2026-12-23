import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTestProject } from '../../../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { InteractiveVideoPlayer } from './VideoPlayer';
import type { InteractiveVideoPlayerHandle } from './InteractiveVideoPlayer';

vi.mock('../../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../InteractionOverlay', () => ({ InteractionOverlay: ({ interaction, onComplete }: any) => <article><h2>{interaction.title}</h2><button onClick={() => onComplete(true, { selectedOptionId: 'option-test-1' })}>Submit checkpoint</button></article> }));

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

test.each([['direct', false], ['youtube', false], ['direct', true], ['youtube', true]] as const)('%s blocks playback, seeking and clearing until answered (guided=%s)', async (videoType, guided) => {
  let ready: (() => void) | undefined;
  const nativePlay = vi.fn();
  const nativePause = vi.fn();
  const nativeSeek = vi.fn();
  let stateChange: ((event: { data: number }) => void) | undefined;
  if (videoType === 'youtube') {
    vi.stubGlobal('YT', { PlayerState: { PLAYING: 1, ENDED: 0 }, Player: class {
      constructor(_host: unknown, config: any) { ready = () => config.events.onReady({ target: this }); stateChange = config.events.onStateChange; }
      playVideo = nativePlay; pauseVideo = nativePause; seekTo = nativeSeek;
      getCurrentTime = () => 0; getDuration = () => 46; getVideoLoadedFraction = () => 0;
      destroy = vi.fn();
    } });
  }
  const base = createTestProject();
  const first = { ...base.interactions[0], required: true };
  const second = { ...first, id: 'second', title: 'Second checkpoint', timestamp: 25 };
  const project = createTestProject({ videoType, videoUrl: videoType === 'youtube' ? 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' : base.videoUrl, playbackRestrictions: { sequentialViewing: guided }, interactions: [first, second] });
  const ref = createRef<InteractiveVideoPlayerHandle>();
  render(<InteractiveVideoPlayer ref={ref} project={project} mode="learner" />);
  await act(async () => {});
  if (ready) act(() => ready!());
  if (guided) act(() => { ref.current!.restoreProgress(0, 46, {}); });
  act(() => { ref.current!.seek(40); });
  expect(screen.getByRole('heading', { name: first.title })).toBeVisible();
  expect(screen.getByRole('button', { name: /^Play video$/ })).toBeDisabled();
  expect(screen.getByRole('slider', { name: 'Video progress' })).toHaveAttribute('aria-disabled', 'true');
  if (stateChange) {
    nativePause.mockClear();
    act(() => stateChange!({ data: 1 }));
    expect(nativePause).toHaveBeenCalled();
    expect(nativeSeek).toHaveBeenLastCalledWith(12, true);
  }
  let started: boolean | undefined;
  await act(async () => { started = await ref.current!.play(); });
  expect(started).toBe(false);
  act(() => { expect(ref.current!.seek(40)).toBe(12); ref.current!.clearInteraction(); });
  expect(screen.getByRole('heading', { name: first.title })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Submit checkpoint' }));
  expect(screen.queryByRole('heading', { name: first.title })).toBeNull();
  act(() => { ref.current!.seek(40); });
  expect(screen.getByRole('heading', { name: second.title })).toBeVisible();
  expect(screen.getByRole('button', { name: /^Play video$/ })).toBeDisabled();
});
