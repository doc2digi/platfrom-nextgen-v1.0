import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React from 'react';
import { ArrowRight, BookOpen, Layers, Sparkles } from 'lucide-react';
import { interactionCount as countInteractions, bookmarkCount as countBookmarks, type ProjectListEntry } from '../../../../../../packages/domain/src/project/projectSummary';
import { projectRoutes, useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getProjectThumbnailUrl } from '../../../../../../packages/domain/src/shared/helpers';

type TemplateSpotlightProps = {
  templates: ProjectListEntry[];
  onUseTemplate: (templateId: string) => void;
};

/** Uses the same full-width panel and card grid as Recent lessons. */
export function TemplateSpotlight({ templates, onUseTemplate }: TemplateSpotlightProps) {
  const { navigate } = useRouter();
  return (
    <article className="creator-home__panel creator-home__panel--recent">
      <div className="creator-home__section-head">
        <h2>Example lessons</h2>
        {!!templates?.length && (
          <span className="text-xs font-semibold text-slate-400">
            {templates.length} available
          </span>
        )}
      </div>

      {!templates?.length ? (
        <p className="text-sm text-slate-400">
          Example lessons will appear here when they are available.
        </p>
      ) : (
        <div className="creator-home__recent-grid">
          {templates.map((template) => {
            const thumbnailUrl = getProjectThumbnailUrl(template);

            return (
              <article
                key={template.id}
                className="creator-home__project-card group text-left"
              >
                <button type="button" className="creator-home__project-thumb relative block w-full overflow-hidden text-left" onClick={() => navigate(projectRoutes.learn(template.id))} aria-label={`Preview ${template.title}`}>
                  {thumbnailUrl ? (
                    <LessonThumbnail src={thumbnailUrl} title={template.title} />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-400">
                      <Layers size={20} />
                    </div>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="rounded-full bg-[#fc7303] px-3 py-1.5 text-xs font-bold text-white shadow-lg">
                      Use example lesson
                    </span>
                  </div>
                </button>
                <div className="creator-home__project-copy">
                  <div className="creator-home__project-row">
                    <strong className="truncate text-[#101010] dark:text-white" title={template.title}>
                      {template.title}
                    </strong>
                  </div>
                  <span className="mt-1 flex items-center gap-1 text-[11px] text-[#5A606A] dark:text-slate-400">
                    <Sparkles size={11} /> Example lesson
                  </span>
                  <div className="mt-2 flex items-center justify-between gap-3 text-[11px] font-medium text-[#5A606A] dark:text-slate-400">
                    <span className="inline-flex items-center gap-1"><Layers size={11} /> {countInteractions(template)} checkpoints</span>
                    <span className="inline-flex items-center gap-1"><BookOpen size={11} /> {countBookmarks(template)} chapters</span>
                  </div>
                  <button type="button" className="mt-3 inline-flex items-center gap-1 rounded-lg bg-[#fc7303] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#e36300]" onClick={() => onUseTemplate(template.id)}>Use example lesson <ArrowRight size={14} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </article>
  );
}
