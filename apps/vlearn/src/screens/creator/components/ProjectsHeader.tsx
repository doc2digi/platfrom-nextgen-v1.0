import React from 'react';
import { Plus } from 'lucide-react';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

type ProjectsHeaderProps = {
  totalCount: number;
  totalCheckpoints: number;
  showCreateAction?: boolean;
};

export function ProjectsHeader({ totalCount, totalCheckpoints, showCreateAction = true }: ProjectsHeaderProps) {
  const { navigate } = useRouter();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Your Lessons
          </h1>
          <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-orange-500/15 text-orange-400 border border-orange-500/20">
            {totalCount}
          </span>
        </div>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {totalCount > 0
            ? `${totalCount} interactive lesson${totalCount === 1 ? '' : 's'} • ${totalCheckpoints} checkpoint quiz${totalCheckpoints === 1 ? '' : 'zes'}`
            : 'Create, organize, and share your interactive video lessons.'}
        </p>
      </div>

      {showCreateAction && <button
        type="button"
        className="min-h-11 px-3 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs sm:text-sm font-bold shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] cursor-pointer"
        onClick={() => navigate('/app/projects/new/source')}
      >
        <Plus size={16} />
        <span>Create interactive lesson</span>
      </button>}
    </div>
  );
}
