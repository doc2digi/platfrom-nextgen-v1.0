import { formatShortTime } from '../time';

test('formats short mm:ss time', () => {
  expect(formatShortTime(185)).toBe('3:05');
});
