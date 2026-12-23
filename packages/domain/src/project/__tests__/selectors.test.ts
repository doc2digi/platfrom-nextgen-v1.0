import { getReadyProjectCount } from '../selectors';
import { createTestProject } from '../../../../legacy-shared/src/test/fixtures/projectFixtures';

test('counts ready projects', () => {
  expect(getReadyProjectCount([createTestProject(), createTestProject({ id: 'test-project-002' })])).toBe(2);
});
