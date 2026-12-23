import React from 'react';
import { ChevronRight, Sparkles, Trophy } from 'lucide-react';
import { useAuth } from '../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';

type CreatorMetricsPanelProps = {
  projects: InteractiveVideoProject[];
};

export function CreatorMetricsPanel({ projects }: CreatorMetricsPanelProps) {
  const { credits } = useAuth();
  const { navigate } = useRouter();

  const totalCheckpoints = projects.reduce(
    (acc, project) => acc + (project.interactions ? project.interactions.length : 0),
    0,
  );

  return (
    <>
      <article
        className="creator-home__panel creator-home__panel--motivation cursor-pointer hover:border-amber-500/40 transition-colors"
        onClick={() => navigate('/app/projects')}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            navigate('/app/projects');
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="View all your projects and stats"
      >
        <div className="creator-home__trophy">
          <Trophy className="creator-home__trophy-icon" />
        </div>
        <div className="flex-1">
          <strong>
            {projects.length > 0 ? `${projects.length} lessons - ${totalCheckpoints} checkpoints` : 'Start your first lesson'}
          </strong>
          <p>
            {projects.length > 0
              ? 'Your interactive library is taking shape. Open the portfolio to keep building.'
              : 'Add YouTube or hosted videos to generate AI checkpoints in minutes.'}
          </p>
        </div>
        <ChevronRight className="creator-home__credits-arrow opacity-60" />
      </article>

      <article
        className="creator-home__panel creator-home__panel--credits cursor-pointer hover:border-orange-500/40 transition-colors"
        onClick={() => navigate('/app/account/billing')}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            navigate('/app/account/billing');
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Manage AI credits and billing"
      >
        <div className="creator-home__credits-icon">
          <Sparkles className="creator-home__credits-icon-svg" />
        </div>
        <div className="flex-1">
          <span>AI credits balance</span>
          <strong>{credits ?? 20} credits</strong>
        </div>
        <ChevronRight className="creator-home__credits-arrow" />
      </article>
    </>
  );
}
