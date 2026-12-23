import { isValidProjectTitle } from '../validation';

test('validates project title length', () => {
  expect(isValidProjectTitle('Hi')).toBe(false);
  expect(isValidProjectTitle('Climate Basics')).toBe(true);
});
