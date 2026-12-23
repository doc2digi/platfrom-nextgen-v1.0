import { getProgressFraction } from '../progress';

test('computes progress fraction', () => {
  expect(getProgressFraction(3, 4)).toBe(0.75);
});
