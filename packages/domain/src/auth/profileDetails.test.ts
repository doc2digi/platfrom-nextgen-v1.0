import { expect, test } from 'vitest';
import { confirmedFullName, validAccountName } from './profileDetails';
test('certificate names require explicit confirmation and reject email addresses and usernames containing digits', () => {
  expect(confirmedFullName({ fullName: 'Ada Lovelace', fullNameConfirmed: true })).toBe('Ada Lovelace');
  expect(confirmedFullName({ fullName: 'Ada Lovelace' })).toBeNull();
  expect(confirmedFullName({ fullName: 'ada@example.com', fullNameConfirmed: true })).toBeNull();
  expect(validAccountName('learner123')).toBe(false);
  expect(validAccountName('李小明')).toBe(true);
  expect(validAccountName("Anne-Marie O'Neill")).toBe(true);
});
