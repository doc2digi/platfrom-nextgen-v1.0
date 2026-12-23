import type { InteractiveVideoProject } from './types';
import { calculateProjectProgress } from '../shared/helpers';

export type ProjectSummary = Pick<InteractiveVideoProject,
  'id' | 'creatorId' | 'creatorEmail' | 'folderId' | 'templateMeta' | 'title' | 'description' |
  'videoUrl' | 'videoType' | 'thumbnailUrl' | 'duration' | 'personaTag' | 'createdTimestamp' | 'updatedTimestamp'> & {
  interactionCount: number; bookmarkCount: number; noteCount: number; progressPercent: number;
  assessmentEnabled?: boolean; noSkipEnabled?: boolean; aiHelpEnabled?: boolean;
};
export type ProjectListEntry = ProjectSummary | InteractiveVideoProject;
export const interactionCount = (project: ProjectListEntry) => 'interactionCount' in project ? project.interactionCount : project.interactions.length;
export const bookmarkCount = (project: ProjectListEntry) => 'bookmarkCount' in project ? project.bookmarkCount : project.bookmarks.length;
export const noteCount = (project: ProjectListEntry) => 'noteCount' in project ? project.noteCount : project.notes?.length || 0;

export function summarizeProject(project: InteractiveVideoProject): ProjectSummary {
  const { id, creatorId, creatorEmail, folderId, templateMeta, title, description, videoUrl, videoType,
    thumbnailUrl, duration, personaTag, createdTimestamp, updatedTimestamp } = project;
  return { id, creatorId, creatorEmail, folderId, templateMeta, title, description, videoUrl, videoType,
    thumbnailUrl, duration, personaTag, createdTimestamp, updatedTimestamp,
    assessmentEnabled: Boolean(project.publishing?.certification?.enabled),
    noSkipEnabled: Boolean(project.playbackRestrictions?.sequentialViewing),
    aiHelpEnabled: project.publishing?.learnerExperience?.showAskAI ?? Boolean(project.aiTutorEnabled),
    interactionCount: project.interactions?.length || 0, bookmarkCount: project.bookmarks?.length || 0,
    noteCount: project.notes?.length || 0, progressPercent: calculateProjectProgress(project) };
}
