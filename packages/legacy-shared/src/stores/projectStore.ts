import type { InteractiveVideoProject } from '../../../domain/src/project/types';

export type ProjectState = {
  projects: InteractiveVideoProject[];
  selectedProjectId: string | null;
  saveStatus: 'idle' | 'saving' | 'saved';
};

export function createProjectState(overrides?: Partial<ProjectState>): ProjectState {
  return {
    projects: [],
    selectedProjectId: null,
    saveStatus: 'idle',
    ...overrides,
  };
}

export function selectProject(state: ProjectState, projectId: string): ProjectState {
  return { ...state, selectedProjectId: projectId };
}
