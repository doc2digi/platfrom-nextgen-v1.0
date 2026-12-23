import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React from 'react';
import { X, PlayCircle, Edit3, Share2, Sparkles, Copy, Trash2, Clock, Layers, HelpCircle, ExternalLink, BadgeCheck } from 'lucide-react';
import { interactionCount as countInteractions, bookmarkCount as countBookmarks, noteCount as countNotes, type ProjectListEntry } from '../../../../../packages/domain/src/project/projectSummary';
import { formatRelativeTime, getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';

interface ProjectActionsModalProps {
  project: ProjectListEntry | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenEdit: (projectId: string) => void;
  onPlayAsLearner: (projectId: string) => void;
  onShare: (projectId: string) => void;
  onOpenAIGeneration?: (projectId: string) => void;
  onPromoteTemplate?: (projectId: string, audience: 'creator' | 'learner') => void;
  onDuplicate: (projectId: string) => void;
  onRequestDelete: (projectId: string, projectTitle: string) => void;
}

export const ProjectActionsModal: React.FC<ProjectActionsModalProps> = ({
  project,
  isOpen,
  onClose,
  onOpenEdit,
  onPlayAsLearner,
  onShare,
  onOpenAIGeneration,
  onPromoteTemplate,
  onDuplicate,
  onRequestDelete,
}) => {
  if (!isOpen || !project) return null;

  const relativeTime = formatRelativeTime(project.updatedTimestamp || project.createdTimestamp);
  const interactionCount = countInteractions(project);
  const noteCount = countNotes(project);
  const bookmarkCount = countBookmarks(project);
  const thumbnailUrl = getProjectThumbnailUrl(project);

  const handleAction = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-actions-title"
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#161616] text-[#101010] dark:text-white rounded-2xl border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden flex min-h-0 flex-col max-h-[calc(100dvh-2rem)] sm:max-h-[90vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header with Project Overview */}
        <div className="p-5 border-b border-black/8 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.02] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 border border-black/10 dark:border-white/10 overflow-hidden shrink-0 relative flex items-center justify-center shadow-xs">
              {thumbnailUrl ? (
                <LessonThumbnail src={thumbnailUrl} title={project.title} alt={project.title} />
              ) : (
                <Layers size={22} className="text-[#fc7303] opacity-80" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#fc7303]/10 text-[#fc7303]">
                {project.personaTag ? `${project.personaTag} Edition` : 'Interactive Lesson'}
              </span>
              <h3 id="project-actions-title" className="text-base font-extrabold tracking-tight truncate max-w-[280px] sm:max-w-[340px]">
                {project.title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A606A] dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Clock size={11} />
                  <span>{relativeTime}</span>
                </span>
                <span>•</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {interactionCount} checkpoints
                </span>
                <span>•</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5A606A] dark:text-slate-400 hover:text-inherit hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer shrink-0"
            aria-label="Close action menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Action List Section */}
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 divide-y divide-black/6 dark:divide-white/6">
          {/* Main Primary Operations */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A606A] dark:text-slate-400 px-1">
              Learning & Authoring
            </div>

            {/* Play as Learner */}
            <button
              type="button"
              onClick={() => handleAction(() => onPlayAsLearner(project.id))}
              className="w-full p-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:border-[#10b981]/50 hover:bg-[#10b981]/5 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs md:hidden"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <PlayCircle size={20} />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#101010] dark:text-white flex items-center gap-1.5">
                    <span>Play as Learner</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Live Preview
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5A606A] dark:text-slate-400 mt-0.5">
                    Experience interactive video checkpoints, active recall quizzes, and AI tutor as a student.
                  </p>
                </div>
              </div>
              <ExternalLink size={14} className="text-[#5A606A] group-hover:text-emerald-500 transition-colors shrink-0" />
            </button>

            {/* Edit Timeline & Checkpoints */}
            <button
              type="button"
              onClick={() => handleAction(() => onOpenEdit(project.id))}
              className="w-full p-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:border-[#fc7303]/50 hover:bg-[#fc7303]/5 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs md:hidden"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#fc7303]/10 text-[#fc7303] flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Edit3 size={18} />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#101010] dark:text-white">
                    Edit Timeline & Checkpoints
                  </div>
                  <p className="text-[11px] text-[#5A606A] dark:text-slate-400 mt-0.5">
                    Manage pause timestamps, multiple-choice questions, notes ({noteCount}), and bookmarks ({bookmarkCount}).
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold text-[#fc7303] opacity-0 group-hover:opacity-100 transition-opacity">
                Open Studio
              </span>
            </button>
          </div>

          {/* Distribution & AI Section */}
          <div className="pt-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A606A] dark:text-slate-400 px-1">
              Distribution & Automation
            </div>

            {/* Export & Share */}
            <button
              type="button"
              onClick={() => handleAction(() => onShare(project.id))}
              className="w-full p-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:border-sky-500/50 hover:bg-sky-500/5 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Share2 size={18} />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#101010] dark:text-white">
                    Export & Share
                  </div>
                  <p className="text-[11px] text-[#5A606A] dark:text-slate-400 mt-0.5">
                    SCORM 2004 LMS package, Canvas LTI 1.3 embed code, and direct learner share link.
                  </p>
                </div>
              </div>
            </button>

            {/* AI Auto-Quiz Generation */}
            {onOpenAIGeneration && (
              <button
                type="button"
                onClick={() => handleAction(() => onOpenAIGeneration(project.id))}
                className="w-full p-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#101010] dark:text-white flex items-center gap-1.5">
                      <span>AI Interactions Generator</span>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-purple-500/15 text-purple-700 dark:text-purple-300">
                        Auto
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5A606A] dark:text-slate-400 mt-0.5">
                      Re-scan video transcript with Gemini to generate new adaptive checkpoints.
                    </p>
                  </div>
                </div>
              </button>
            )}

            {onPromoteTemplate && (['learner', 'creator'] as const).map(audience => (
              <button
                type="button"
                key={audience}
                onClick={() => handleAction(() => onPromoteTemplate(project.id, audience))}
                className="w-full p-3 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:border-amber-500/50 hover:bg-amber-500/5 transition-all text-left flex items-center justify-between group cursor-pointer shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                    <BadgeCheck size={18} />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#101010] dark:text-white flex items-center gap-1.5">
                      <span>{audience === 'learner' ? 'Add to learner video lesson library' : 'Add to creator examples'}</span>
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        Admin
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5A606A] dark:text-slate-400 mt-0.5">
                    {audience === 'learner' ? 'List the published video lesson as a platform example for learners.' : 'Let creators make an editable copy of this video lesson.'}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Project Management & Delete */}
          <div className="pt-3 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5A606A] dark:text-slate-400 px-1">
              Management
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Duplicate */}
              <button
                type="button"
                onClick={() => handleAction(() => onDuplicate(project.id))}
                className="p-2.5 rounded-xl border border-black/8 dark:border-white/8 bg-white dark:bg-[#1c1c1c] hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-left flex items-center gap-2.5 cursor-pointer text-xs font-semibold"
              >
                <Copy size={15} className="text-[#5A606A] dark:text-slate-400" />
                <span>Duplicate Lesson</span>
              </button>

              {/* Delete */}
              <button
                type="button"
                onClick={() => handleAction(() => onRequestDelete(project.id, project.title))}
                className="p-2.5 rounded-xl border border-red-500/20 bg-red-500/5 hover:bg-red-500/10 text-red-600 dark:text-red-400 transition-colors text-left flex items-center gap-2.5 cursor-pointer text-xs font-semibold"
              >
                <Trash2 size={15} />
                <span>Delete Lesson</span>
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-black/8 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.02] flex items-center justify-between text-xs text-[#5A606A] dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <HelpCircle size={13} />
            <span>Changes in studio save automatically</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#222] font-semibold text-[#101010] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
