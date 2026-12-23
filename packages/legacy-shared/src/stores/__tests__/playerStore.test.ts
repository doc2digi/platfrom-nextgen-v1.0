import { createPlayerState, togglePlayback } from '../playerStore';

test('player toggles playback', () => {
  expect(togglePlayback(createPlayerState()).isPlaying).toBe(true);
});
