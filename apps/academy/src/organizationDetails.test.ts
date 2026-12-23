import { expect, test } from 'vitest';
import { emptyOrganization, validateOrganization } from './organizationDetails';

const valid = { ...emptyOrganization, name: ' Academy School ', adminName: 'School Admin', adminEmail: ' SCHOOL@EXAMPLE.COM ', website: 'https://example.com', city: 'Kolkata' };
test('organization details are normalized and privileged browser fields are discarded', () => {
  const result = validateOrganization({ ...valid, status: 'suspended', role: 'platform_admin' });
  expect(result.error).toBeUndefined();
  expect(result.details).toMatchObject({ name: 'Academy School', adminEmail: 'school@example.com', city: 'Kolkata' });
  expect(result.details).not.toHaveProperty('status');
  expect(result.details).not.toHaveProperty('role');
});
test.each([
  { name: '' }, { type: 'invalid' }, { adminName: '' }, { adminEmail: 'invalid' },
  { website: 'javascript:alert(1)' }, { phoneNumber: 'not a number' }, { description: 'x'.repeat(1501) },
])('rejects invalid organization details: %j', change => {
  expect(validateOrganization({ ...valid, ...change }).error).toBeTruthy();
});
