import type { InteractiveVideoProject } from './types';

export function appendProject(projects: InteractiveVideoProject[], project: InteractiveVideoProject) {
  return [project, ...projects];
}
