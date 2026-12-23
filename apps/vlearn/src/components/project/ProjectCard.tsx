import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React, { useState } from 'react';
import { MoreVertical, Clock, PlayCircle, Edit3 } from 'lucide-react';
import { interactionCount as countInteractions, type ProjectListEntry } from '../../../../../packages/domain/src/project/projectSummary';
import { formatRelativeTime, getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { ProjectActionsModal } from './ProjectActionsModal';
import { LessonFeatureIcons } from './LessonFeatureIcons';

export type ProjectCardProps = {
  project: ProjectListEntry;
  folderControl?: React.ReactNode;
  onClick?: () => void;
  onPlayAsLearner?: (projectId: string) => void;
  onShare?: (projectId: string) => void;
  onDuplicate?: (projectId: string) => void;
  onRequestDelete?: (projectId: string, projectTitle: string) => void;
  onOpenAIGeneration?: (projectId: string) => void;
  onPromoteTemplate?: React.ComponentProps<typeof ProjectActionsModal>['onPromoteTemplate'];
};

export function ProjectCard({
  project,
  folderControl,
  onClick,
  onPlayAsLearner,
  onShare,
  onDuplicate,
  onRequestDelete,
  onOpenAIGeneration,
  onPromoteTemplate,
}: ProjectCardProps) {
  const [showActionsModal, setShowActionsModal] = useState(false);

  const relativeTime = formatRelativeTime(project.updatedTimestamp || project.createdTimestamp);
  const thumbnailUrl = getProjectThumbnailUrl(project);

  const artwork = <LessonThumbnail src={thumbnailUrl} title={project.title} />;
  return (
    <>
      <article aria-label={project.title} className="group flex h-full min-w-0 flex-col gap-2 rounded-xl border bg-[var(--bg-surface-alt)] p-3 text-[var(--text-primary)] shadow-sm">
        {onClick ? <button type="button" onClick={onClick} aria-label={`Open ${project.title}`} className="block aspect-video max-h-48 w-full cursor-pointer overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-emerald-700">
          <span className="block h-full w-full motion-safe:transition-transform motion-safe:group-hover:scale-110">{artwork}</span>
        </button> : <div className="aspect-video max-h-48 overflow-hidden rounded-lg">{artwork}</div>}
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-base leading-tight"><strong>{project.title}</strong></h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1"><Clock size={12} aria-hidden="true" />Updated {relativeTime}</span>
              <span>{countInteractions(project)} checkpoints</span>
            </p>
          </div>
          {(onShare || onDuplicate || onRequestDelete || onPlayAsLearner || onOpenAIGeneration || onPromoteTemplate) && <button type="button" onClick={() => setShowActionsModal(true)} aria-label={`Actions for ${project.title}`} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border hover:bg-emerald-50 hover:text-emerald-950"><MoreVertical size={17} /></button>}
        </div>
        <LessonFeatureIcons project={project} />
        <footer className="mt-auto flex flex-wrap items-center gap-2 border-t pt-2">
          {folderControl && <div className="min-w-0 flex-1 basis-28">{folderControl}</div>}
          {onPlayAsLearner && <button type="button" aria-label={`Preview ${project.title}`} onClick={() => onPlayAsLearner(project.id)} className="grid size-11 cursor-pointer place-items-center rounded-lg border hover:bg-emerald-50 hover:text-emerald-950"><PlayCircle size={16} aria-hidden="true" /></button>}
          {onClick && <button type="button" onClick={onClick} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg bg-[#345640] px-3 text-sm font-bold text-white hover:bg-[#254533]"><Edit3 size={15} aria-hidden="true" />{onPlayAsLearner ? 'Edit' : 'Use example'}</button>}
        </footer>
      </article>

      {/* Dedicated High-Contrast Project Actions Modal */}
      <ProjectActionsModal
        project={project}
        isOpen={showActionsModal}
        onClose={() => setShowActionsModal(false)}
        onOpenEdit={onClick ? () => onClick() : () => {}}
        onPlayAsLearner={onPlayAsLearner || (onClick ? () => onClick() : () => {})}
        onShare={onShare || (() => {})}
        onOpenAIGeneration={onOpenAIGeneration}
        onPromoteTemplate={onPromoteTemplate}
        onDuplicate={onDuplicate || (() => {})}
        onRequestDelete={onRequestDelete || (() => {})}
      />
    </>
  );
}
