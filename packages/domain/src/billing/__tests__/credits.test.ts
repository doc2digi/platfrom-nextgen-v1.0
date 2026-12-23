import { applyCreditPurchase } from '../credits';

test('applies credit purchases to running balance', () => {
  expect(applyCreditPurchase(20, 50)).toBe(70);
});
