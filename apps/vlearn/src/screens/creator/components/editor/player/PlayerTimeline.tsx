import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, MouseEvent } from 'react';
import { LockKeyhole } from 'lucide-react';
import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../../packages/domain/src/shared/helpers';

export interface PlayerTimelineProps {
  checkpointLocked?: boolean;
  duration: number;
  displayTime: number;
  progressPercent: number;
  bufferedPercent: number;
  unlockedPercent: number;
  interactions: AnyInteraction[];
  selectedInteractionId?: string | null;
  completedInteractionIds: ReadonlySet<string>;
  sequentialViewingEnabled: boolean;
  progressiveReveal?: boolean;
  furthestWatchedTime: number;
  controlsVisible: boolean;
  overlayControls: boolean;
  isFullscreen: boolean;
  onSeekStart: (event: PointerEvent<HTMLDivElement>) => void;
  onSeekMove: (event: PointerEvent<HTMLDivElement>) => void;
  onSeekEnd: (event: PointerEvent<HTMLDivElement>) => void;
  onSeekCancel: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onMarkerClick: (event: MouseEvent<HTMLButtonElement>, interaction: AnyInteraction) => void;
  markerDraggingEnabled?: boolean;
  onMarkerTimestampUpdate?: (interaction: AnyInteraction, timestamp: number) => void;
}

const FORWARD_SEEK_TOLERANCE_SECONDS = 0.15;

export function PlayerTimeline({
  checkpointLocked = false, duration, displayTime, progressPercent, bufferedPercent, unlockedPercent,
  interactions, selectedInteractionId, completedInteractionIds,
  sequentialViewingEnabled, furthestWatchedTime, controlsVisible,
  progressiveReveal = false,
  overlayControls, isFullscreen, onSeekStart, onSeekMove, onSeekEnd,
  onSeekCancel, onKeyDown, onMarkerClick, markerDraggingEnabled = false,
  onMarkerTimestampUpdate,
}: PlayerTimelineProps) {
  const [dragging, setDragging] = useState<{ id: string; timestamp: number } | null>(null);
  const dragStartXRef = useRef(0);
  const draggedRef = useRef(false);
  const suppressClickRef = useRef<string | null>(null);
  const timestampAtPointer = (clientX: number, target: HTMLElement) => {
    const timeline = target.closest<HTMLElement>('[role="slider"]');
    if (!timeline || duration <= 0) return 0;
    const rect = timeline.getBoundingClientRect();
    return Math.round(Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration)) * 10) / 10;
  };
  return (
    <div
      data-player-timeline="true"
      className={[
        'shrink-0 px-2 py-1 sm:px-5 sm:py-2',
        overlayControls
          ? isFullscreen
            ? `absolute inset-x-0 bottom-[60px] z-30 transition-opacity duration-300 ${controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`
            : `transition-opacity duration-300 lg:absolute lg:inset-x-0 lg:bottom-[60px] lg:z-30 ${controlsVisible ? 'lg:opacity-100' : 'lg:pointer-events-none lg:opacity-0'}`
          : '',
        isFullscreen
          ? 'bg-black'
          : (markerDraggingEnabled || progressiveReveal) ? 'border-t border-white/10 bg-[#17202b]' : 'border-t border-[#E5E8E2] bg-[#F6F6F4] lg:border-white/10 lg:bg-[#101513]/50 lg:backdrop-blur-xl',
      ].filter(Boolean).join(' ')}
    >
      {markerDraggingEnabled && !isFullscreen && <div className="flex items-center justify-between gap-2 pt-1 text-[10px]"><span className="font-bold uppercase tracking-widest text-white/70">Lesson timeline</span><span className="text-white/40">{interactions.length ? 'Drag markers to adjust timing' : 'Add checkpoints at key moments'}</span></div>}
      <div
        role="slider"
        aria-label="Video progress"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, duration)}
        aria-valuenow={displayTime}
        aria-disabled={checkpointLocked}
        tabIndex={checkpointLocked ? -1 : 0}
        className={`relative flex h-11 w-full touch-none items-center focus-visible:ring-2 focus-visible:ring-orange-400 ${checkpointLocked ? 'cursor-not-allowed opacity-50' : ''}`}
        onPointerDown={checkpointLocked ? undefined : onSeekStart}
        onPointerMove={checkpointLocked ? undefined : onSeekMove}
        onPointerUp={onSeekEnd}
        onPointerCancel={onSeekCancel}
        onKeyDown={checkpointLocked ? undefined : onKeyDown}
      >
        <div className="absolute inset-x-0 h-2 rounded-full bg-[#E5E7EB]">
          <div className="absolute inset-y-0 left-0 rounded-full bg-[#D1D5DB]" style={{ width: `${bufferedPercent}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-[#fc7303]" style={{ width: `${progressPercent}%` }} />
          {sequentialViewingEnabled && <div className="absolute inset-y-0 right-0 rounded-r-full bg-slate-500/30" style={{ width: `${Math.max(0, 100 - unlockedPercent)}%` }} aria-hidden="true" />}
        </div>
        {interactions.map((interaction) => {
          const markerTime = dragging?.id === interaction.id ? dragging.timestamp : interaction.timestamp;
          const left = duration > 0 ? Math.min(100, Math.max(0, (markerTime / duration) * 100)) : 0;
          const completed = completedInteractionIds.has(interaction.id);
          const revealTime = progressiveReveal ? displayTime : furthestWatchedTime;
          const futureLocked = (progressiveReveal || sequentialViewingEnabled) && interaction.timestamp > revealTime + FORWARD_SEEK_TOLERANCE_SECONDS;
          return (
            <button
              key={interaction.id}
              type="button"
              disabled={checkpointLocked || futureLocked}
              onPointerDown={(event) => {
                event.stopPropagation();
                if (!markerDraggingEnabled || futureLocked) return;
                dragStartXRef.current = event.clientX;
                draggedRef.current = false;
                event.currentTarget.setPointerCapture(event.pointerId);
                setDragging({ id: interaction.id, timestamp: interaction.timestamp });
              }}
              onPointerMove={(event) => {
                if (!markerDraggingEnabled || dragging?.id !== interaction.id) return;
                event.stopPropagation();
                if (Math.abs(event.clientX - dragStartXRef.current) >= 3) draggedRef.current = true;
                setDragging({ id: interaction.id, timestamp: timestampAtPointer(event.clientX, event.currentTarget) });
              }}
              onPointerUp={(event) => {
                event.stopPropagation();
                if (!markerDraggingEnabled || dragging?.id !== interaction.id) return;
                const timestamp = timestampAtPointer(event.clientX, event.currentTarget);
                try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Pointer capture may already be released. */ }
                if (draggedRef.current) {
                  suppressClickRef.current = interaction.id;
                  onMarkerTimestampUpdate?.(interaction, timestamp);
                }
                setDragging(null);
              }}
              onPointerCancel={(event) => { event.stopPropagation(); setDragging(null); }}
              onClick={(event) => {
                if (suppressClickRef.current === interaction.id) { suppressClickRef.current = null; event.preventDefault(); event.stopPropagation(); return; }
                onMarkerClick(event, interaction);
              }}
              onKeyDown={(event) => {
                if (!markerDraggingEnabled || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
                event.preventDefault(); event.stopPropagation();
                const step = event.shiftKey ? 1 : 0.1;
                const timestamp = Math.round(Math.min(duration, Math.max(0, interaction.timestamp + (event.key === 'ArrowRight' ? step : -step))) * 10) / 10;
                onMarkerTimestampUpdate?.(interaction, timestamp);
              }}
              className={`absolute z-20 flex h-11 w-11 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc7303] focus-visible:ring-offset-2 disabled:cursor-not-allowed ${markerDraggingEnabled ? 'cursor-ew-resize touch-none' : ''} ${selectedInteractionId === interaction.id ? 'bg-white/20 ring-1 ring-[#fc7303]/60' : ''}`}
              style={{ left: `clamp(0px, calc(${left}% - 22px), calc(100% - 44px))` }}
              title={futureLocked ? `${interaction.title} at ${formatTime(interaction.timestamp)} - locked until watched` : `${interaction.title} at ${formatTime(interaction.timestamp)}`}
              aria-label={futureLocked ? `${interaction.title} at ${formatTime(interaction.timestamp)}, locked until watched` : markerDraggingEnabled ? `${interaction.title} at ${formatTime(interaction.timestamp)}. Drag or use arrow keys to adjust time.` : `Open ${interaction.title} at ${formatTime(interaction.timestamp)}`}
            >
              {dragging?.id === interaction.id && <span className="pointer-events-none absolute bottom-9 whitespace-nowrap rounded-md bg-[#17231f] px-2 py-1 font-mono text-[10px] font-bold text-white shadow-lg">{markerTime.toFixed(1)}s</span>}
              <span className={`flex h-3 w-3 items-center justify-center rounded-full border border-white text-[7px] font-black text-white shadow-sm transition-transform hover:scale-125 ${futureLocked ? 'bg-slate-500' : completed ? 'bg-emerald-500' : 'bg-[#fc7303]'}`}>
                {futureLocked ? <LockKeyhole size={8} /> : interaction.type === 'multiple-choice' ? 'Q' : interaction.type === 'true-false' ? 'T' : interaction.type === 'fill-blank' ? 'B' : interaction.type === 'concept-check' ? 'C' : interaction.type === 'hotspot' ? 'H' : '•'}
              </span>
            </button>
          );
        })}
        <div className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 rounded-full border-2 border-[#fc7303] bg-white shadow-sm" style={{ left: `${progressPercent}%` }} />
      </div>
    </div>
  );
}
