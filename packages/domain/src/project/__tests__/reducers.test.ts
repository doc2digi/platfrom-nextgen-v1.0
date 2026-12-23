import { appendProject } from '../reducers';
import { createTestProject } from '../../../../legacy-shared/src/test/fixtures/projectFixtures';

test('prepends new project', () => {
  const result = appendProject([createTestProject()], createTestProject({ id: 'test-project-003' }));
  expect(result[0].id).toBe('test-project-003');
});
