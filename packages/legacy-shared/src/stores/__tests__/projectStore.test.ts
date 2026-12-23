import { createProjectState, selectProject } from '../projectStore';

test('project selection updates selected project', () => {
  const state = createProjectState();
  expect(selectProject(state, 'p-002').selectedProjectId).toBe('p-002');
});
