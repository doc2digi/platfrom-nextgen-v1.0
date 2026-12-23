import { Captions, LockKeyhole, Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatTime } from '../../../../../../../../packages/domain/src/shared/helpers';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

export interface PlayerControlsProps {
  playing: boolean; muted: boolean; volume: number; currentTime: number; duration: number;
  playbackRate: number; subtitlesOn: boolean; speedMenuOpen: boolean; sequentialViewingEnabled: boolean;
  furthestWatchedTime: number; overlayControls: boolean; controlsVisible: boolean; isFullscreen: boolean; fullscreenPending: boolean;
  onPlayPause: () => void; onReplay: () => void; onMute: () => void; onVolumeChange: (value: number) => void;
  onSubtitlesToggle: () => void; onSpeedToggle: () => void; onSpeedChange: (rate: number) => void; onFullscreenToggle: () => void;
  onMouseEnter?: () => void; onMouseLeave?: () => void;
  notice?: ReactNode;
  identity?: ReactNode;
  showCaptionsControl?: boolean;
  checkpointLocked?: boolean;
}

export function PlayerControls(props: PlayerControlsProps) {
  const { playing, muted, volume, currentTime, duration, playbackRate, subtitlesOn, speedMenuOpen, sequentialViewingEnabled, furthestWatchedTime, overlayControls, controlsVisible, isFullscreen, fullscreenPending, onPlayPause, onReplay, onMute, onVolumeChange, onSubtitlesToggle, onSpeedToggle, onSpeedChange, onFullscreenToggle, onMouseEnter, onMouseLeave, notice, identity, showCaptionsControl = true, checkpointLocked = false } = props;
  return (
    <div data-player-controls="true" onMouseEnter={overlayControls && isFullscreen ? onMouseEnter : undefined} onMouseLeave={overlayControls && isFullscreen ? onMouseLeave : undefined}
      className={`flex min-h-[52px] shrink-0 items-center justify-between gap-1.5 flex-wrap border-t border-white/10 px-2 py-1.5 text-white transition-all duration-300 sm:gap-2 sm:px-3 sm:py-1.5 ${overlayControls ? isFullscreen ? `absolute inset-x-0 bottom-0 z-30 ${controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}` : `absolute inset-x-0 bottom-0 z-30 ${controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}` : ''} ${isFullscreen ? 'bg-black/85 backdrop-blur-2xl' : 'bg-slate-950/85 shadow-[0_-4px_14px_rgba(15,23,42,0.18)] backdrop-blur-xl'}`}
      style={isFullscreen ? { paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))', paddingLeft: 'max(0.75rem, env(safe-area-inset-left))', paddingRight: 'max(0.75rem, env(safe-area-inset-right))' } : undefined}>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <button type="button" disabled={checkpointLocked} onClick={onPlayPause} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fc7303] text-white shadow-[0_6px_14px_rgba(252,115,3,0.28)] transition disabled:cursor-not-allowed disabled:opacity-40 hover:bg-[#e36300] hover:scale-105" aria-label={playing ? 'Pause video' : 'Play video'}>{playing ? <Pause size={19} className="fill-current" /> : <Play size={19} className="translate-x-px fill-current" />}</button>
        <button type="button" disabled={checkpointLocked} onClick={onReplay} className="hidden h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition disabled:cursor-not-allowed disabled:opacity-40 hover:bg-white/[0.12] sm:flex" aria-label="Replay 10 seconds"><RotateCcw size={18} /></button>
        <button type="button" disabled={checkpointLocked} onClick={onMute} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition disabled:cursor-not-allowed disabled:opacity-40 hover:bg-white/[0.12]" aria-label={muted ? 'Unmute video' : 'Mute video'}>{muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>
        <input disabled={checkpointLocked} type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(event) => onVolumeChange(Number(event.target.value))} className="hidden w-16 accent-[#fc7303] md:block" aria-label="Volume" />
        <span className="whitespace-nowrap font-mono text-[11px] font-bold text-white sm:text-xs">{formatTime(currentTime)} / {formatTime(duration)}</span>
        {sequentialViewingEnabled && <span className="hidden items-center gap-1 rounded-full bg-slate-700 px-2 py-1 text-[10px] font-bold text-slate-100 sm:flex" title={`Unlocked through ${formatTime(furthestWatchedTime)}`}><LockKeyhole size={11} />Sequential</span>}
      </div>
      {identity}
      {notice}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {showCaptionsControl && <button type="button" onClick={onSubtitlesToggle} className={`flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-extrabold transition ${subtitlesOn ? 'border border-indigo-300/50 bg-indigo-400/20 text-indigo-100' : 'border border-white/15 bg-white/[0.04] text-white hover:bg-white/[0.12]'}`} aria-label={subtitlesOn ? 'Turn captions off' : 'Turn captions on'}><Captions size={19} /></button>}
        <button type="button" onClick={onFullscreenToggle} disabled={fullscreenPending || (checkpointLocked && !isFullscreen)} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition disabled:cursor-wait disabled:opacity-50 ${isFullscreen ? 'text-white/85 hover:bg-white/10' : 'border border-white/10 bg-white/8 text-white/80 hover:bg-white/16'}`} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>{isFullscreen ? <Minimize2 size={19} /> : <Maximize2 size={19} />}</button>
      </div>
    </div>
  );
}
