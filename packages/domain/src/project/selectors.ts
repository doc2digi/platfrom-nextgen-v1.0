import type { InteractiveVideoProject } from './types';

export function getReadyProjectCount(projects: InteractiveVideoProject[]) {
  return projects.filter((project) => (project.transcript?.length || 0) > 0).length;
}
