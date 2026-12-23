import { createRef } from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { createTestProject } from '../../../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import type { InteractiveVideoPlayerHandle } from './InteractiveVideoPlayer';
import { CompliantYouTubePlayer } from './CompliantYouTubePlayer';

const engine = vi.hoisted(() => ({
  resetInteractionsAfterTime: vi.fn(), clearPresentation: vi.fn(),
  processPlaybackTick: vi.fn(), presentInteraction: vi.fn(),
  presentedInteraction: null, completedInteractionIds: new Set<string>(),
}));
vi.mock('./useInteractionEngine', () => ({ useInteractionEngine: () => engine }));
vi.mock('./PlayerControls', () => ({ PlayerControls: () => null }));
vi.mock('./PlayerTimeline', () => ({ PlayerTimeline: () => null }));
afterEach(() => vi.unstubAllGlobals());

test('applies saved progress when YouTube becomes ready after restoration', async () => {
  const seekTo = vi.fn();
  let ready!: () => void;
  class Player {
    constructor(_host: unknown, config: {events: {onReady: (event: {target: Player}) => void}}) {
      ready = () => config.events.onReady({target: this});
    }
    seekTo = seekTo;
    getCurrentTime = () => 24;
    getDuration = () => 60;
    getVideoLoadedFraction = () => 0;
    playVideo = vi.fn();
    pauseVideo = vi.fn();
    destroy = vi.fn();
  }
  vi.stubGlobal('YT', {Player, PlayerState: {}});
  const ref = createRef<InteractiveVideoPlayerHandle>();
  render(<CompliantYouTubePlayer ref={ref} mode="learner" project={createTestProject({
    videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    duration: 60, interactions: [],
  })} />);
  await act(async () => {});
  act(() => { ref.current!.restoreProgress(24, 28); });
  expect(seekTo).not.toHaveBeenCalled();
  act(() => ready());
  expect(seekTo).toHaveBeenCalledWith(24, true);
});

test('YouTube ending reports the final position even without another playback poll', async () => {
  let change!: (event: {data: number}) => void;
  vi.stubGlobal('YT', {
    Player: class {
      constructor(_host: unknown, config: {events: {onStateChange: typeof change}}) {
        change = config.events.onStateChange;
      }
      destroy = vi.fn();
    },
    PlayerState: {ENDED: 0, PLAYING: 1},
  });
  const onProgressChange = vi.fn();
  render(<CompliantYouTubePlayer mode="learner" project={createTestProject({
    videoType: 'youtube', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    duration: 60, interactions: [],
  })} onProgressChange={onProgressChange} />);
  await act(async () => {});
  act(() => change({data: 0}));
  expect(onProgressChange).toHaveBeenCalledWith({
    currentTime: 60, furthestWatchedTime: 60, playing: false, ended: true,
  });
});

test('retaking a YouTube lesson resets checkpoints after the restart position', async () => {
  vi.stubGlobal('YT', { Player: class { seekTo = vi.fn(); destroy = vi.fn(); }, PlayerState: {} });
  const ref = createRef<InteractiveVideoPlayerHandle>();
  render(<CompliantYouTubePlayer ref={ref} mode="learner" project={createTestProject({ videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', interactions: [] })} />);
  await act(async () => {});
  act(() => { ref.current!.restoreProgress(20, 20); });
  act(() => { ref.current!.seek(0); });
  expect(engine.resetInteractionsAfterTime).toHaveBeenCalledWith(0);
  expect(engine.clearPresentation).toHaveBeenCalled();
});


test('YouTube viewport contains only its host while checkpoints remain outside', async () => {
  vi.stubGlobal('YT', { Player: class { seekTo = vi.fn(); destroy = vi.fn(); }, PlayerState: {} });
  const view = render(<CompliantYouTubePlayer mode="learner" project={createTestProject({ videoType: 'youtube', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })} />);
  await act(async () => {});
  const host = view.getByLabelText(/YouTube video:/);
  const viewport = host.parentElement!;
  expect(viewport.children).toHaveLength(1);
  expect(viewport.querySelector('button, article, aside')).toBeNull();
  expect(view.queryByRole('complementary', { name: 'Lesson interactions' })).toBeNull();
  expect(view.getByText('Next at 00:12')).toBeVisible();
  expect(viewport.contains(view.getByText('Next at 00:12'))).toBe(false);
});
