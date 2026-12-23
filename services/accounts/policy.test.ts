import { expect, test } from 'vitest';
import { productBillingKey, profileChanges } from './store';
test('shared account updates cannot grant roles, memberships, products, credits or identity changes', () => {
  for (const field of ['uid', 'email', 'accountRole', 'orgId', 'credits', 'subscriptions', 'products']) {
    expect(() => profileChanges({ [field]: 'attacker' })).toThrow();
  }
  expect(profileChanges({ displayName: ' Shared Name ', phoneNumber: '+91 1234567890', photoURL: 'https://example.com/avatar.png' })).toMatchObject({ displayName: 'Shared Name' });
  expect(() => profileChanges({ photoURL: 'javascript:alert(1)' })).toThrow();
});
test('product and payer are part of every cross-product billing key', () => {
  const keys = new Set(['academy', 'vlearn'].flatMap(product => ['individual', 'organization'].map(kind => productBillingKey(product as any, kind as any, 'same-id'))));
  expect(keys.size).toBe(4);
});
