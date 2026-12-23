import { createBillingState, selectBillingPackage } from '../billingStore';

test('billing package selection stores chosen package', () => {
  expect(selectBillingPackage(createBillingState(), 50).selectedPackage).toBe(50);
});
