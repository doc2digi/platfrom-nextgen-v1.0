export type LearnerState = {
  answeredCount: number;
  score: number;
};

export function createLearnerState(overrides?: Partial<LearnerState>): LearnerState {
  return {
    answeredCount: 0,
    score: 0,
    ...overrides,
  };
}

export function recordCorrectAnswer(state: LearnerState): LearnerState {
  return {
    ...state,
    answeredCount: state.answeredCount + 1,
    score: state.score + 1,
  };
}
