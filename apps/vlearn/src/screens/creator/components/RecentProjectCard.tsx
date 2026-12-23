import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React, { useState } from 'react';
import { LessonFeatureIcons } from '../../../components/project/LessonFeatureIcons';
import { MoreVertical, Clock, Layers, PlayCircle, Edit3 } from 'lucide-react';
import { interactionCount as countInteractions, type ProjectListEntry } from '../../../../../../packages/domain/src/project/projectSummary';
import { formatRelativeTime, getProjectThumbnailUrl } from '../../../../../../packages/domain/src/shared/helpers';
import { ProjectActionsModal } from '../../../components/project/ProjectActionsModal';

type RecentProjectCardProps = {
  project: ProjectListEntry;
  onOpen: (projectId: string) => void;
  onPlayAsLearner?: (projectId: string) => void;
  onShare: (projectId: string) => void;
  onDuplicate: (projectId: string) => void;
  onRequestDelete: (projectId: string, projectTitle: string) => void;
  onOpenAIGeneration?: (projectId: string) => void;
};

export function RecentProjectCard({
  project,
  onOpen,
  onPlayAsLearner,
  onShare,
  onDuplicate,
  onRequestDelete,
  onOpenAIGeneration,
}: RecentProjectCardProps) {
  const [showActionsModal, setShowActionsModal] = useState(false);

  const relativeTime = formatRelativeTime(project.updatedTimestamp || project.createdTimestamp);
  const thumbnailUrl = getProjectThumbnailUrl(project);

  const handleOpenActions = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowActionsModal(true);
  };

  return (
    <>
      <div
        className="creator-home__project-card relative group cursor-pointer"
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
        {/* Thumbnail */}
        <div className="creator-home__project-thumb relative overflow-hidden">
          {thumbnailUrl ? (
            <LessonThumbnail src={thumbnailUrl} title={project.title} alt={project.title} />
          ) : (
            <div className="w-full h-full bg-slate-800 flex items-center justify-center text-slate-500 font-semibold text-xs">
              <Layers size={20} className="opacity-50" />
            </div>
          )}

          {/* Quick Hover Action */}
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 text-white">
            {onPlayAsLearner && (
              <button
                type="button"
                className="px-2.5 py-1 rounded-full bg-emerald-600/90 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-lg transform scale-95 group-hover:scale-100 transition-transform cursor-pointer"
                title="Play as Learner"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlayAsLearner(project.id);
                }}
              >
                <PlayCircle size={13} />
                <span>Play</span>
              </button>
            )}
            <button
              type="button"
              className="px-2.5 py-1 rounded-full bg-[#fc7303]/90 hover:bg-[#fc7303] text-white text-[11px] font-bold flex items-center gap-1 shadow-lg transform scale-95 group-hover:scale-100 transition-transform cursor-pointer"
              title="Edit in Studio"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(project.id);
              }}
            >
              <Edit3 size={13} />
              <span>Edit</span>
            </button>
          </div>
        </div>

        <div className="creator-home__project-copy">
          <div className="creator-home__project-row relative">
            <strong className="truncate pr-8 text-[#101010] dark:text-white" title={project.title}>
              {project.title}
            </strong>

            {/* 3-Dot Action Trigger */}
            <div className="absolute right-0 top-0">
              <button
                type="button"
                className="w-7 h-7 rounded-lg bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/20 border border-black/10 dark:border-white/10 text-[#5A606A] dark:text-slate-300 hover:text-[#101010] dark:hover:text-white flex items-center justify-center transition-all cursor-pointer shadow-xs"
                aria-label={`Actions for ${project.title}`}
                onClick={handleOpenActions}
              >
                <MoreVertical size={15} />
              </button>
            </div>
          </div>

          <span className="flex items-center gap-1 text-[11px] text-[#5A606A] dark:text-slate-400">
            <Clock size={11} className="inline opacity-70" /> Updated {relativeTime}
          </span>

          <p className="text-[11px] text-[#5A606A] dark:text-slate-400 font-medium">
            {countInteractions(project)} checkpoints
          </p>
          <LessonFeatureIcons project={project} />
        </div>
      </div>

      {/* Dedicated High-Contrast Project Actions Modal */}
      <ProjectActionsModal
        project={project}
        isOpen={showActionsModal}
        onClose={() => setShowActionsModal(false)}
        onOpenEdit={onOpen}
        onPlayAsLearner={onPlayAsLearner || onOpen}
        onShare={onShare}
        onOpenAIGeneration={onOpenAIGeneration}
        onDuplicate={onDuplicate}
        onRequestDelete={onRequestDelete}
      />
    </>
  );
}
