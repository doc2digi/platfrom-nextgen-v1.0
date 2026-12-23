import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import React from 'react';
import { ChevronRight, Play } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';
import { calculateProjectProgress, getProjectThumbnailUrl } from '../../../../../../packages/domain/src/shared/helpers';

type HomeContinueEditingProps = {
  project: InteractiveVideoProject;
  onOpen: (projectId: string) => void;
};

export function HomeContinueEditing({ project, onOpen }: HomeContinueEditingProps) {
  const progressPercent = calculateProjectProgress(project);
  const interactionCount = project.interactions.length;
  const thumbnailUrl = getProjectThumbnailUrl(project);

  return (
    <article className="creator-home__panel creator-home__panel--feature">
      <h2>Continue editing</h2>
      <button
        className="creator-home__feature"
        type="button"
        onClick={() => onOpen(project.id)}
      >
        <div className="creator-home__feature-thumb">
          {thumbnailUrl ? (
            <LessonThumbnail src={thumbnailUrl} title={project.title} alt={project.title} />
          ) : (
            <div className="w-full h-full bg-slate-800 flex items-center justify-center text-slate-500 font-semibold text-xs">
              Preview
            </div>
          )}
          <span className="creator-home__feature-play" aria-hidden="true">
            <Play className="creator-home__feature-play-icon" />
          </span>
        </div>
        <div className="creator-home__feature-copy">
          <div className="creator-home__feature-top">
            <strong>{project.title}</strong>
            <ChevronRight className="creator-home__feature-arrow" />
          </div>
          <span>
            {interactionCount > 0
              ? `${interactionCount} checkpoint${interactionCount === 1 ? '' : 's'} added`
              : 'Add interactive checkpoints'}
          </span>
          <div className="creator-home__progress-bar">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <p>{progressPercent}% complete</p>
        </div>
      </button>
    </article>
  );
}
