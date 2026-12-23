import { getScorePercent } from '../scoring';

test('computes rounded score percent', () => {
  expect(getScorePercent(5, 6)).toBe(83);
});
