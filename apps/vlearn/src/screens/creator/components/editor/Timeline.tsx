import React, { useRef, useState } from 'react';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';
import type { AnyInteraction, Bookmark, VideoAspectRatio } from '../../../../../../../packages/domain/src/project/types';
import { Play, Pause, Volume2, VolumeX, Plus, HelpCircle, FileText, MousePointer, CheckSquare, Sparkles, Maximize2, Minimize2, Bot, Terminal, RotateCcw, RotateCw, Subtitles } from 'lucide-react';

interface TimelineProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onPlayPause: () => void;
  onSeek: (time: number) => void;
  interactions: AnyInteraction[];
  bookmarks: Bookmark[];
  activeInteractionId?: string | null;
  onSelectInteraction: (id: string) => void;
  onAddInteractionAtCurrentTime?: () => void;
  onAddBookmarkAtCurrentTime?: () => void;
  volume: number;
  setVolume: (vol: number) => void;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;
  aspectRatio?: VideoAspectRatio;
  onAspectRatioChange?: (ratio: VideoAspectRatio) => void;
  mode: 'editor' | 'learner';
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  isSubtitlesOn?: boolean;
  onToggleSubtitles?: () => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  currentTime,
  duration,
  isPlaying,
  onPlayPause,
  onSeek,
  interactions = [],
  bookmarks = [],
  activeInteractionId,
  onSelectInteraction,
  onAddInteractionAtCurrentTime,
  onAddBookmarkAtCurrentTime,
  volume,
  setVolume,
  muted,
  setMuted,
  playbackRate,
  setPlaybackRate,
  mode,
  isFullscreen = false,
  onToggleFullscreen,
  isSubtitlesOn = false,
  onToggleSubtitles,
}) => {
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isSpeedOpen, setIsSpeedOpen] = useState(false);
  const [isVolumeOpen, setIsVolumeOpen] = useState(false);

  const safeDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  // Scrubber drag / pointer calculation
  const handleSeekFromClientX = (clientX: number) => {
    if (!scrubberRef.current) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(pos * safeDuration);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    handleSeekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubberRef.current) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverTime(pos * safeDuration);
    setHoverX(e.clientX - rect.left);

    if (isScrubbing) {
      onSeek(pos * safeDuration);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setIsScrubbing(false);
  };

  const getInteractionIcon = (type: string) => {
    switch (type) {
      case 'multiple-choice':
        return <HelpCircle size={10} className="text-orange-200" />;
      case 'fill-blank':
        return <FileText size={10} className="text-emerald-200" />;
      case 'true-false':
        return <CheckSquare size={10} className="text-amber-200" />;
      case 'popup-text':
        return <Sparkles size={10} className="text-sky-200" />;
      case 'hotspot':
        return <MousePointer size={10} className="text-fuchsia-200" />;
      case 'concept-check':
        return <Bot size={10} className="text-purple-200" />;
      case 'code':
        return <Terminal size={10} className="text-indigo-200" />;
      default:
        return <Sparkles size={10} className="text-orange-200" />;
    }
  };

  const getInteractionColor = (type: string) => {
    switch (type) {
      case 'multiple-choice':
        return 'bg-orange-500 hover:bg-orange-400 border-orange-300';
      case 'fill-blank':
        return 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300';
      case 'true-false':
        return 'bg-amber-500 hover:bg-amber-400 border-amber-300';
      case 'popup-text':
        return 'bg-sky-500 hover:bg-sky-400 border-sky-300';
      case 'hotspot':
        return 'bg-fuchsia-500 hover:bg-fuchsia-400 border-fuchsia-300';
      case 'concept-check':
        return 'bg-purple-500 hover:bg-purple-400 border-purple-300';
      case 'code':
        return 'bg-indigo-500 hover:bg-indigo-400 border-indigo-300';
      default:
        return 'bg-orange-500 hover:bg-orange-400 border-orange-300';
    }
  };

  return (
    <div
      className="w-full bg-slate-900/95 border border-slate-700/80 rounded-2xl p-3 sm:p-4 text-slate-100 shadow-xl select-none space-y-3"
      data-testid="timeline-controls"
    >
      {/* 1. SCRUBBER BAR TRACK */}
      <div className="relative pt-2 pb-1">
        <div
          ref={scrubberRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => !isScrubbing && setHoverTime(null)}
          className="relative h-3 w-full bg-slate-800 rounded-full cursor-pointer touch-none group"
        >
          {/* Progress Fill */}
          <div
            className="absolute top-0 bottom-0 left-0 bg-gradient-to-r from-orange-500 to-amber-500 rounded-full pointer-events-none"
            style={{ width: `${progressPercent}%` }}
          />

          {/* Chapter Bookmark Markers on Track */}
          {bookmarks.map((bm) => {
            const left = Math.min(100, Math.max(0, (bm.timestamp / safeDuration) * 100));
            return (
              <div
                key={bm.id}
                style={{ left: `${left}%` }}
                className="absolute top-0 bottom-0 w-1 bg-cyan-400 z-10 pointer-events-none rounded-full"
                title={`Chapter: ${bm.label} (${formatTime(bm.timestamp)})`}
              />
            );
          })}

          {/* Interaction Pins on Track */}
          {interactions.map((item) => {
            const left = Math.min(99, Math.max(1, (item.timestamp / safeDuration) * 100));
            const isActive = activeInteractionId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                style={{ left: `${left}%` }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectInteraction(item.id);
                  onSeek(item.timestamp);
                }}
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 sm:w-5 sm:h-5 rounded-full border shadow-md flex items-center justify-center transition-transform z-20 cursor-pointer ${getInteractionColor(
                  item.type,
                )} ${isActive ? 'scale-125 ring-2 ring-white z-30' : 'hover:scale-110'}`}
                title={`${item.title} (${formatTime(item.timestamp)})`}
              >
                {getInteractionIcon(item.type)}
              </button>
            );
          })}

          {/* Draggable Playhead Thumb */}
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 bg-white rounded-full shadow-lg border-2 border-orange-500 transition-transform pointer-events-none z-25 ${
              isScrubbing ? 'scale-125' : 'group-hover:scale-110'
            }`}
            style={{ left: `${progressPercent}%` }}
          />
        </div>

        {/* Hover Time Tooltip */}
        {hoverTime !== null && (
          <div
            className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-950 text-white font-mono text-[10px] shadow pointer-events-none border border-slate-700 z-30"
            style={{ left: `${hoverX}px` }}
          >
            {formatTime(hoverTime)}
          </div>
        )}
      </div>

      {/* 2. TRANSPORT CONTROLS & TIMESTAMPS */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        {/* Left: Playback, Skip, Timestamps */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPlayPause}
            className="p-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white shadow-md transition-all cursor-pointer"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>

          {/* Rewind / Forward 5s */}
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTime - 5))}
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors hidden sm:inline-flex cursor-pointer"
            title="Rewind 5s"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(safeDuration, currentTime + 5))}
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors hidden sm:inline-flex cursor-pointer"
            title="Forward 5s"
          >
            <RotateCw size={14} />
          </button>

          {/* Time Display */}
          <div className="font-mono text-xs text-slate-300 pl-1">
            <span className="font-bold text-white">{formatTime(currentTime)}</span>
            <span className="text-slate-500"> / {formatTime(duration)}</span>
          </div>
        </div>

        {/* Right: Checkpoint +, Speed, Subtitles, Volume, Fullscreen */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Add Checkpoint at Playhead Button (Editor Mode) */}
          {mode === 'editor' && onAddInteractionAtCurrentTime && (
            <button
              type="button"
              onClick={onAddInteractionAtCurrentTime}
              className="px-3 py-1.5 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
              title="Add Checkpoint at current timestamp"
            >
              <Plus size={14} />
              <span className="hidden sm:inline">Add Checkpoint</span>
            </button>
          )}

          {/* Subtitles CC Toggle */}
          {onToggleSubtitles && (
            <button
              type="button"
              onClick={onToggleSubtitles}
              className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                isSubtitlesOn
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                  : 'hover:bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
              title="Toggle Captions"
            >
              <Subtitles size={15} />
            </button>
          )}

          {/* Playback Speed Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsSpeedOpen(!isSpeedOpen)}
              className="px-2 py-1 rounded-lg hover:bg-slate-800 text-xs font-mono text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Playback Speed"
            >
              {playbackRate}x
            </button>

            {isSpeedOpen && (
              <div className="absolute bottom-full mb-2 right-0 bg-slate-900 border border-slate-700 rounded-xl p-1 shadow-xl z-40 space-y-0.5 text-xs font-mono min-w-[70px]">
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setPlaybackRate(rate);
                      setIsSpeedOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      playbackRate === rate ? 'bg-orange-500 text-white font-bold' : 'hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Volume Control */}
          <div
            className="relative flex items-center"
            onMouseEnter={() => setIsVolumeOpen(true)}
            onMouseLeave={() => setIsVolumeOpen(false)}
          >
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>

            {isVolumeOpen && (
              <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-slate-900 border border-slate-700 rounded-xl p-2 shadow-xl z-40">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    setVolume(parseFloat(e.target.value));
                    if (muted) setMuted(false);
                  }}
                  className="w-20 accent-orange-500 cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Fullscreen Toggle */}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-2 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
