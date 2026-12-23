import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React, { useState } from 'react';
import { MoreVertical, PlayCircle, Edit3, Clock, Layers } from 'lucide-react';
import { interactionCount as countInteractions, type ProjectListEntry } from '../../../../../../packages/domain/src/project/projectSummary';
import { formatRelativeTime, getProjectThumbnailUrl } from '../../../../../../packages/domain/src/shared/helpers';
import { ProjectActionsModal } from '../../../components/project/ProjectActionsModal';
import { LessonFeatureIcons } from '../../../components/project/LessonFeatureIcons';

type ProjectListItemProps = {
  project: ProjectListEntry;
  folderControl?: React.ReactNode;
  onOpen: (projectId: string) => void;
  onPlayAsLearner?: (projectId: string) => void;
  onShare?: (projectId: string) => void;
  onDuplicate?: (projectId: string) => void;
  onRequestDelete?: (projectId: string, projectTitle: string) => void;
  onOpenAIGeneration?: (projectId: string) => void;
  onPromoteTemplate?: React.ComponentProps<typeof ProjectActionsModal>['onPromoteTemplate'];
};

export function ProjectListItem({
  project,
  folderControl,
  onOpen,
  onPlayAsLearner,
  onShare,
  onDuplicate,
  onRequestDelete,
  onOpenAIGeneration,
  onPromoteTemplate,
}: ProjectListItemProps) {
  const [showActionsModal, setShowActionsModal] = useState(false);

  const relativeTime = formatRelativeTime(project.updatedTimestamp || project.createdTimestamp);
  const checkpointsCount = countInteractions(project);
  const thumbnailUrl = getProjectThumbnailUrl(project);

  const handleOpenActions = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowActionsModal(true);
  };

  return (
    <>
      <div
        className="p-3 sm:p-4 rounded-2xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#161616] hover:border-[#fc7303]/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group cursor-pointer shadow-xs"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(project.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(project.id);
          }
        }}
      >
        {/* Left: Thumbnail & Main Info */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl bg-slate-100 dark:bg-slate-800 border border-black/10 dark:border-white/10 overflow-hidden shrink-0 relative flex items-center justify-center">
            {thumbnailUrl ? (
              <LessonThumbnail src={thumbnailUrl} title={project.title} alt={project.title} />
            ) : (
              <Layers size={18} className="text-slate-400" />
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#fc7303]/10 text-[#fc7303]">
                {project.personaTag ? `${project.personaTag} Edition` : 'Interactive Lesson'}
              </span>
              <span className="text-[11px] text-[#5A606A] dark:text-slate-400 flex items-center gap-1">
                <Clock size={11} /> {relativeTime}
              </span>
            </div>

            <h3 className="text-sm font-bold text-[#101010] dark:text-white truncate max-w-sm sm:max-w-md group-hover:text-[#fc7303] transition-colors">
              {project.title}
            </h3>
            <LessonFeatureIcons project={project} />
            {folderControl && <div onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>{folderControl}</div>}

            <div className="flex items-center gap-3 text-xs text-[#5A606A] dark:text-slate-400">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {checkpointsCount} checkpoints
              </span>
            </div>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-black/5 dark:border-white/5">
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#101010] dark:text-white inline-flex items-center gap-1.5 transition-all cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              onOpen(project.id);
            }}
          >
            <Edit3 size={13} className="text-[#fc7303]" />
            <span>Edit</span>
          </button>

          {onPlayAsLearner && (
            <button
              type="button"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onPlayAsLearner(project.id);
              }}
            >
              <PlayCircle size={13} />
              <span>Play</span>
            </button>
          )}

          {/* 3-Dot Menu */}
          <button
            type="button"
            className="w-8 h-8 rounded-xl bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-[#5A606A] dark:text-slate-300 hover:text-[#101010] dark:hover:text-white flex items-center justify-center transition-all cursor-pointer shadow-xs"
            aria-label={`Actions for ${project.title}`}
            onClick={handleOpenActions}
          >
            <MoreVertical size={15} />
          </button>
        </div>
      </div>

      {/* Dedicated High-Contrast Project Actions Modal */}
      <ProjectActionsModal
        project={project}
        isOpen={showActionsModal}
        onClose={() => setShowActionsModal(false)}
        onOpenEdit={onOpen}
        onPlayAsLearner={onPlayAsLearner || onOpen}
        onShare={onShare || (() => {})}
        onOpenAIGeneration={onOpenAIGeneration}
        onPromoteTemplate={onPromoteTemplate}
        onDuplicate={onDuplicate || (() => {})}
        onRequestDelete={onRequestDelete || (() => {})}
      />
    </>
  );
}
