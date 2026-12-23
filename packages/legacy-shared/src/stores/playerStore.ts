export type PlayerState = {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
};

export function createPlayerState(overrides?: Partial<PlayerState>): PlayerState {
  return {
    currentTime: 0,
    duration: 720,
    isPlaying: false,
    ...overrides,
  };
}

export function togglePlayback(state: PlayerState): PlayerState {
  return { ...state, isPlaying: !state.isPlaying };
}
