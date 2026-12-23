import { createLearnerState, recordCorrectAnswer } from '../learnerStore';

test('learner score increments on correct answer', () => {
  const next = recordCorrectAnswer(createLearnerState());
  expect(next.score).toBe(1);
  expect(next.answeredCount).toBe(1);
});
