import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../../packages/domain/src/shared/helpers';

/** One quiet status line while watching; a clear status when it is time to answer. */
export function LearnerCheckpointStatus({ interactions, completedIds, currentTime, active }: {
  interactions: AnyInteraction[];
  completedIds: ReadonlySet<string>;
  currentTime: number;
  active?: AnyInteraction | null;
}) {
  const checkpoints = interactions.filter(item => item.active !== false).sort((a, b) => a.timestamp - b.timestamp);
  const completed = checkpoints.filter(item => completedIds.has(item.id)).length;
  const next = checkpoints.find(item => !completedIds.has(item.id) && item.timestamp > currentTime);
  if (!checkpoints.length) return null;
  return <div className="border-b border-white/10 bg-[#16211e] px-4 py-3 text-white">
    {active ? <>
      <p className="text-sm font-bold text-emerald-300 focus:outline-none">
        Checkpoint {Math.max(1, checkpoints.findIndex(item => item.id === active.id) + 1)} of {checkpoints.length}
        {active.required !== false ? ' · Required' : ''}
      </p>
      {active.pauseVideo && <p className="mt-1 text-sm text-white/75">Video paused. Complete this checkpoint to continue.</p>}
    </> : <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-white/75">
      <span>{completed} of {checkpoints.length} checkpoints complete</span>
      {next && <span>Next at {formatTime(next.timestamp)}</span>}
    </p>}
  </div>;
}
