import { LearnerCheckpointStatus } from './LearnerCheckpointStatus';
import { LearnerInteractionPanel } from './LearnerInteractionPanel';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { InteractionOverlay } from '../InteractionOverlay';
import { PlayerTimeline } from './PlayerTimeline';
import { PlayerControls } from './PlayerControls';
import { useInteractionEngine, type InteractionResponse } from './useInteractionEngine';
import type { InteractiveVideoPlayerHandle, InteractiveVideoPlayerProps } from './InteractiveVideoPlayer';
import { extractYouTubeVideoId } from './useYouTubeEngine';

type YouTubePlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  setVolume: (volume: number) => void;
  setPlaybackRate: (rate: number) => void;
  getVolume: () => number;
  isMuted: () => boolean;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
};

type YouTubeApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: (event: { target: YouTubePlayer }) => void;
        onStateChange: (event: { data: number }) => void;
        onError: (event: { data: number }) => void;
      };
    },
  ) => YouTubePlayer;
  PlayerState: { PLAYING: number; PAUSED: number; BUFFERING: number; ENDED: number };
};

function isUsableYouTubePlayer(player: YouTubePlayer | null | undefined): player is YouTubePlayer {
  return Boolean(
    player &&
    typeof player.getCurrentTime === 'function' &&
    typeof player.getDuration === 'function' &&
    typeof player.seekTo === 'function' &&
    typeof player.playVideo === 'function' &&
    typeof player.pauseVideo === 'function',
  );
}

let youtubeApiPromise: Promise<YouTubeApi> | null = null;
const FORWARD_SEEK_TOLERANCE_SECONDS = 0.15;
const MAX_CONTINUOUS_TICK_SECONDS = 1.25;

function loadYouTubeApi(): Promise<YouTubeApi> {
  const existing = (window as Window & { YT?: YouTubeApi }).YT;
  if (existing?.Player) return Promise.resolve(existing);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const previousReady = (window as Window & { onYouTubeIframeAPIReady?: () => void }).onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => reject(new Error('Timed out while loading the YouTube player API.')), 15000);

    (window as Window & { onYouTubeIframeAPIReady?: () => void }).onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      previousReady?.();
      const api = (window as Window & { YT?: YouTubeApi }).YT;
      if (api?.Player) resolve(api);
      else reject(new Error('YouTube player API loaded incorrectly.'));
    };

    if (!document.querySelector('script[data-vlearn-youtube-api="true"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.vlearnYoutubeApi = 'true';
      script.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Unable to load the YouTube player API.'));
      };
      document.head.appendChild(script);
    }
  });

  return youtubeApiPromise;
}

function youtubeError(code: number): string {
  if (code === 100) return 'This YouTube video is unavailable or has been removed.';
  if (code === 101 || code === 150) return 'The video owner has disabled playback on embedded players.';
  return 'Unable to play this YouTube video.';
}

export const CompliantYouTubePlayer = forwardRef<
  InteractiveVideoPlayerHandle,
  InteractiveVideoPlayerProps
>(function CompliantYouTubePlayer(
  {
    project,
    aiDeploymentId,
    preparedAIPreview,
    mode,
    onSelectInteraction,
    onInteractionComplete,
    onInteractionRetry,
    onInteractionPresented,
    onTimeChange,
    onDurationChange,
    onPlayingChange,
    onProgressChange,
    onAskAITutor,
    fullscreenOverlay,
    fullscreenBranding,
    fullscreenStatusPanel,
    belowInteractionPanel,
    interactionPortalTarget,
    playerNotice,
    playerIdentity,
    onSaveNote,
    showCaptionsControl = true,
    selectedInteractionId = null,
    onInteractionEdit,
    onInteractionDelete,
    className = '',
  },
  ref,
) {
  const videoId = extractYouTubeVideoId(project.videoUrl);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerContainerRef = useRef<HTMLElement | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const pendingResumeTime = useRef<number | null>(null);
  const progressCallback = useRef(onProgressChange);
  progressCallback.current = onProgressChange;
  const furthestWatchedRef = useRef(0);
  const nativeForwardSeekBlockedRef = useRef(false);
  const seekBlockedTimerRef = useRef<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(project.duration || 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bufferedPercent, setBufferedPercent] = useState(0);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [furthestWatchedTime, setFurthestWatchedTime] = useState(0);
  const [seekBlockedMessage, setSeekBlockedMessage] = useState<string | null>(null);
  const sequentialViewingEnabled = mode === 'learner' && Boolean(project.playbackRestrictions?.sequentialViewing);

  useEffect(() => () => {
    if (seekBlockedTimerRef.current !== null) window.clearTimeout(seekBlockedTimerRef.current);
  }, []);

  useEffect(() => {
    furthestWatchedRef.current = 0;
    nativeForwardSeekBlockedRef.current = false;
    setFurthestWatchedTime(0);
    setSeekBlockedMessage(null);
  }, [project.id, sequentialViewingEnabled]);

  const showSeekBlocked = useCallback(() => {
    setSeekBlockedMessage('Skipping ahead is restricted. Watch the lesson to unlock more of the timeline.');
    if (seekBlockedTimerRef.current !== null) window.clearTimeout(seekBlockedTimerRef.current);
    seekBlockedTimerRef.current = window.setTimeout(() => {
      setSeekBlockedMessage(null);
      seekBlockedTimerRef.current = null;
    }, 2600);
  }, []);

  const engineRef = useRef({ currentTime: 0, duration: project.duration || 0, playing: false });
  const updateTime = useCallback((time: number) => {
    const safeTime = Math.max(0, Number.isFinite(time) ? time : 0);
    engineRef.current.currentTime = safeTime;
    setCurrentTime(safeTime);
    onTimeChange?.(safeTime);
  }, [onTimeChange]);

  const interactionEngine = useInteractionEngine({
    interactions: project.interactions ?? [],
    enabled: mode === 'learner',
    onPauseRequested: () => {
      playerRef.current?.pauseVideo();
      engineRef.current.playing = false;
      setPlaying(false);
      // A native iframe fullscreen view cannot show the question below it.
      if (document.fullscreenElement && document.fullscreenElement !== playerContainerRef.current) {
        void document.exitFullscreen?.().catch(() => {});
      }
    },
    onSeekRequested: (time, _interaction, reason) => {
      if (reason !== 'checkpoint') { furthestWatchedRef.current = Math.max(furthestWatchedRef.current, time); setFurthestWatchedTime(furthestWatchedRef.current); }
      if (!ready) pendingResumeTime.current = time;
      playerRef.current?.seekTo(time, true);
      updateTime(time);
    },
    onResumeRequested: () => playerRef.current?.playVideo(),
    onCompleted: (interaction, result) => onInteractionComplete?.(interaction, result?.correct, result?.response as InteractionResponse | undefined),
  });

  const checkpointEngineRef = useRef(interactionEngine);
  checkpointEngineRef.current = interactionEngine;
  const checkpointLocked = Boolean(mode === 'learner' && interactionEngine.presentedInteraction?.pauseVideo);
  const play = useCallback(async () => {
    if (checkpointEngineRef.current.presentedInteraction?.pauseVideo) {
      playerRef.current?.pauseVideo();
      return false;
    }
    playerRef.current?.playVideo();
    return true;
  }, []);

  const seek = useCallback((time: number) => {
    const branchTarget = mode === 'learner' ? interactionEngine.getBranchSeekTime?.(time) : undefined;
    if (branchTarget !== undefined) { playerRef.current?.seekTo(branchTarget,true); updateTime(branchTarget); return branchTarget; }
    const active = checkpointEngineRef.current.presentedInteraction;
    if (mode === 'learner' && active?.pauseVideo) {
      playerRef.current?.pauseVideo();
      playerRef.current?.seekTo(active.timestamp, true);
      return active.timestamp;
    }
    const max = engineRef.current.duration || Number.MAX_SAFE_INTEGER;
    const boundedTime = Math.max(0, Math.min(max, time));
    const allowedTime = sequentialViewingEnabled
      ? Math.min(boundedTime, furthestWatchedRef.current)
      : boundedTime;
    if (sequentialViewingEnabled && boundedTime > allowedTime + FORWARD_SEEK_TOLERANCE_SECONDS) {
      showSeekBlocked();
    }
    const pending = mode === 'learner' ? interactionEngine.getPendingCheckpoint?.(allowedTime) : null;
    if (pending) {
      interactionEngine.presentInteraction(pending.id, { force: true, honorPauseBehavior: true });
      updateTime(pending.timestamp);
      return pending.timestamp;
    }
    const safeTime = allowedTime;
    if (safeTime < engineRef.current.currentTime) {
      interactionEngine.resetInteractionsAfterTime(safeTime);
      interactionEngine.clearPresentation();
    }
    nativeForwardSeekBlockedRef.current = false;
    playerRef.current?.seekTo(safeTime, true);
    updateTime(safeTime);
    return safeTime;
  }, [mode, sequentialViewingEnabled, showSeekBlocked, updateTime, interactionEngine.getBranchSeekTime, interactionEngine.getPendingCheckpoint, interactionEngine.presentInteraction, interactionEngine.resetInteractionsAfterTime, interactionEngine.clearPresentation]);

  useEffect(() => {
    if (!videoId || !playerHostRef.current) {
      setError('Enter a valid YouTube video URL.');
      return;
    }

    let disposed = false;
    const host = playerHostRef.current;
    host.replaceChildren();
    const mount = document.createElement('div');
    mount.style.width = '100%';
    mount.style.height = '100%';
    host.appendChild(mount);

    void loadYouTubeApi().then((api) => {
      if (disposed) return;
      playerRef.current = new api.Player(mount, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          // Native YouTube controls remain visible and interactive.
          controls: 1,
          playsinline: 1,
          fs: 1,
          disablekb: 0,
          rel: 0,
          origin: window.location.origin,
          widget_referrer: document.referrer || window.location.href,
        },
        events: {
          onReady: ({ target }) => {
            if (disposed) return;
            if (!isUsableYouTubePlayer(target)) {
              setError('The YouTube player is still initializing. Please try again.');
              return;
            }
            const nextDuration = target.getDuration() || project.duration || 0;
            engineRef.current.duration = nextDuration;
            setDuration(nextDuration);
            if (pendingResumeTime.current !== null) {
              const resumeTime = Math.min(nextDuration || Infinity, pendingResumeTime.current);
              pendingResumeTime.current = null;
              target.seekTo(resumeTime, true);
              updateTime(resumeTime);
            }
            setReady(true);
            setError(null);
            onDurationChange?.(nextDuration);
          },
          onStateChange: ({ data }) => {
            if (disposed) return;
            if (data === api.PlayerState.PLAYING && checkpointEngineRef.current.presentedInteraction?.pauseVideo) {
              const checkpoint = checkpointEngineRef.current.presentedInteraction;
              playerRef.current?.pauseVideo();
              playerRef.current?.seekTo(checkpointEngineRef.current.getBranchSeekTime?.(engineRef.current.currentTime) ?? checkpoint.timestamp, true);
              return;
            }
            const isPlaying = data === api.PlayerState.PLAYING;
            setPlaying(isPlaying);
            engineRef.current.playing = isPlaying;
            onPlayingChange?.(isPlaying);
            if (data === api.PlayerState.ENDED) {
              const time = engineRef.current.duration;
              const watched = furthestWatchedRef.current;
              if (checkpointEngineRef.current.getPendingCheckpoint?.(time)) {
                checkpointEngineRef.current.processPlaybackTick({ currentTime: time, previousTime: engineRef.current.currentTime, duration: time, source: 'seeked', seeking: false, playing: false });
                return;
              }
              updateTime(time);
              const endReached = !sequentialViewingEnabled || time - watched <= FORWARD_SEEK_TOLERANCE_SECONDS;
              progressCallback.current?.({currentTime: time, furthestWatchedTime: endReached ? time : watched, playing: false, ended: true});
            }
          },
          onError: ({ data }) => setError(youtubeError(data)),
        },
      });
    }).catch((reason) => {
      if (!disposed) setError(reason instanceof Error ? reason.message : 'Unable to initialize the YouTube player.');
    });

    return () => {
      disposed = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      host.replaceChildren();
    };
  }, [onDurationChange, onPlayingChange, project.duration, sequentialViewingEnabled, updateTime, videoId]);

  useEffect(() => {
    if (!ready) return;
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!isUsableYouTubePlayer(player)) return;
      const time = player.getCurrentTime();
      const active = checkpointEngineRef.current.presentedInteraction;
      if (active?.pauseVideo) {
        if (engineRef.current.playing) player.pauseVideo();
        const lockTime = checkpointEngineRef.current.getBranchSeekTime?.(time) ?? active.timestamp;
        if (Math.abs(time - lockTime) > FORWARD_SEEK_TOLERANCE_SECONDS) player.seekTo(lockTime, true);
        updateTime(lockTime);
        return;
      }
      if (sequentialViewingEnabled && time - engineRef.current.currentTime > MAX_CONTINUOUS_TICK_SECONDS &&
        time > furthestWatchedRef.current + FORWARD_SEEK_TOLERANCE_SECONDS &&
        checkpointEngineRef.current.getBranchSeekTime?.(time) === undefined) {
        player.seekTo(furthestWatchedRef.current, true);
        updateTime(furthestWatchedRef.current);
        showSeekBlocked();
        return;
      }
      const pending = checkpointEngineRef.current.getPendingCheckpoint?.(time);
      if (pending) {
        checkpointEngineRef.current.processPlaybackTick({ currentTime: time, previousTime: engineRef.current.currentTime, duration: engineRef.current.duration, source: 'seeked', seeking: false, playing: engineRef.current.playing });
        return;
      }
      const nextDuration = player.getDuration() || engineRef.current.duration;
      const previousTime = engineRef.current.currentTime;
      const forwardDelta = time - previousTime;
      const jumpedAhead = sequentialViewingEnabled && forwardDelta > MAX_CONTINUOUS_TICK_SECONDS;
      engineRef.current.duration = nextDuration;
      setDuration(nextDuration);
      setBufferedPercent(Math.min(100, Math.max(0, player.getVideoLoadedFraction() * 100)));
      updateTime(time);
      if (sequentialViewingEnabled) {
        if (jumpedAhead && time > furthestWatchedRef.current + FORWARD_SEEK_TOLERANCE_SECONDS) {
          // Native YouTube seeking remains available, but a jump must not
          // unlock the skipped portion of the custom lesson timeline.
          nativeForwardSeekBlockedRef.current = true;
          player.seekTo(furthestWatchedRef.current, true);
          updateTime(furthestWatchedRef.current);
          showSeekBlocked();
          return;
        }
        if (time <= furthestWatchedRef.current + FORWARD_SEEK_TOLERANCE_SECONDS) {
          nativeForwardSeekBlockedRef.current = false;
        }

        const continuousPlayback =
          !nativeForwardSeekBlockedRef.current &&
          engineRef.current.playing &&
          forwardDelta >= 0 &&
          forwardDelta <= MAX_CONTINUOUS_TICK_SECONDS;
        if (continuousPlayback && time > furthestWatchedRef.current + 0.02) {
          furthestWatchedRef.current = time;
          setFurthestWatchedTime(time);
        }

        if (!nativeForwardSeekBlockedRef.current || interactionEngine.getBranchSeekTime?.(time) !== undefined) {
          interactionEngine.processPlaybackTick({
            currentTime: time,
            previousTime,
            duration: nextDuration,
            source: 'timeupdate',
            seeking: false,
            playing: engineRef.current.playing,
          });
        }
      } else {
        furthestWatchedRef.current = Math.max(furthestWatchedRef.current, time);
        setFurthestWatchedTime(furthestWatchedRef.current);
        interactionEngine.processPlaybackTick({
          currentTime: time,
          previousTime,
          duration: nextDuration,
          source: 'timeupdate',
          seeking: false,
          playing: engineRef.current.playing,
        });
      }
      onProgressChange?.({ currentTime: time, furthestWatchedTime: furthestWatchedRef.current, playing: engineRef.current.playing });
    }, 250);
    return () => window.clearInterval(interval);
  }, [interactionEngine.processPlaybackTick, interactionEngine.getBranchSeekTime, onProgressChange, ready, sequentialViewingEnabled, showSeekBlocked, updateTime]);

  useEffect(() => {
    const handleFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFullscreen);
    return () => document.removeEventListener('fullscreenchange', handleFullscreen);
  }, []);

  useImperativeHandle(ref, () => ({
    play,
    pause: () => playerRef.current?.pauseVideo(),
    togglePlay: async () => { if (playing) playerRef.current?.pauseVideo(); else return play(); return true; },
    seek,
    seekBy: (delta) => seek(engineRef.current.currentTime + delta),
    getCurrentTime: () => engineRef.current.currentTime,
    getDuration: () => engineRef.current.duration,
    restoreProgress: (time, restoredFurthestWatchedTime, attempts) => {
      const restored = Math.max(0, Number(restoredFurthestWatchedTime) || 0);
      furthestWatchedRef.current = sequentialViewingEnabled ? restored : Math.max(restored, time);
      setFurthestWatchedTime(furthestWatchedRef.current);
      const restoredTime = ready ? seek(time) : Math.max(0, sequentialViewingEnabled ? Math.min(time, restored) : time);
      if (!ready) {
        pendingResumeTime.current = restoredTime;
        updateTime(restoredTime);
      }
      interactionEngine.restoreBranchProgress?.(restoredTime, attempts ?? {});
      const pending = interactionEngine.getPendingCheckpoint?.(restoredTime);
      if (pending && !ready) pendingResumeTime.current = pending.timestamp;
      return restoredTime;
    },
    openInteraction: (interactionId) => {
      const interaction = project.interactions.find((item) => item.id === interactionId);
      if (!interaction) return false;
      const allowedTime = seek(interaction.timestamp);
      if (allowedTime + FORWARD_SEEK_TOLERANCE_SECONDS < interaction.timestamp) return false;
      return interactionEngine.presentInteraction(interactionId, { force: true, honorPauseBehavior: true });
    },
    clearInteraction: () => interactionEngine.clearPresentation(),
    enterFullscreen: async () => { await playerContainerRef.current?.requestFullscreen?.(); },
    exitFullscreen: async () => { if (document.fullscreenElement) await document.exitFullscreen(); },
    toggleFullscreen: async () => { if (document.fullscreenElement) await document.exitFullscreen(); else await playerContainerRef.current?.requestFullscreen?.(); },
  }), [interactionEngine, play, playing, project.interactions, ready, seek, sequentialViewingEnabled, updateTime]);

  const visibleInteraction = interactionEngine.presentedInteraction;
  const lastReportedPresentationRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'learner' || !visibleInteraction) {
      lastReportedPresentationRef.current = null;
      return;
    }
    if (lastReportedPresentationRef.current === visibleInteraction.id) return;
    lastReportedPresentationRef.current = visibleInteraction.id;
    onInteractionPresented?.(visibleInteraction);
  }, [mode, onInteractionPresented, visibleInteraction]);
  const pathInteractions = project.interactions.filter(item => mode === 'editor' || !interactionEngine.assignedInteractionIds || interactionEngine.assignedInteractionIds.has(item.id));

  const selectedInteraction = selectedInteractionId
    ? project.interactions.find((interaction) => interaction.id === selectedInteractionId) ?? null
    : null;
  const displayedInteraction = mode === 'learner' ? visibleInteraction : selectedInteraction;
  const activeCaption = subtitlesOn
    ? project.transcript?.find((segment) => currentTime >= segment.startTime && currentTime <= (segment.endTime ?? segment.startTime + 4))
    : null;

  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const unlockedPercent = duration > 0
    ? Math.min(100, Math.max(0, (furthestWatchedTime / duration) * 100))
    : 0;
  const openInteraction = (interaction: AnyInteraction) => {
    const allowedTime = seek(interaction.timestamp);
    if (allowedTime + FORWARD_SEEK_TOLERANCE_SECONDS < interaction.timestamp) return false;
    interactionEngine.presentInteraction(interaction.id, { force: true, honorPauseBehavior: true });
    onSelectInteraction?.(interaction.id);
    return true;
  };
  const seekFromTimeline = (clientX: number, element: HTMLDivElement) => {
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || duration <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
    seek(ratio * duration);
  };
  const interactionPanel = displayedInteraction ? (
    <aside className="min-w-0 overflow-hidden bg-[#101a17] text-white" aria-label="Lesson interactions">
      <LearnerCheckpointStatus interactions={pathInteractions} completedIds={interactionEngine.completedInteractionIds} currentTime={currentTime} active={displayedInteraction} />
      {interactionEngine.branchStatus && <p role="status" className="p-3 text-sm text-emerald-200">{interactionEngine.branchStatus}</p>}
      <InteractionOverlay
        key={displayedInteraction.id}
        aiProjectId={project.id} aiDeploymentId={aiDeploymentId} preparedAIPreview={preparedAIPreview}
        interaction={displayedInteraction} mode={mode} mobileInline
        onRetryAnswer={response => onInteractionRetry?.(displayedInteraction, response)}
        onComplete={(correct, response) => interactionEngine.completeInteraction(displayedInteraction.id, { correct, response })}
        onResumeVideo={() => interactionEngine.resumeInteraction({ markCompleted: true })}
        onSeek={seek} onEdit={onInteractionEdit} onDelete={onInteractionDelete}
        onSelect={() => onSelectInteraction?.(displayedInteraction.id)}
        videoTitle={project.title} transcript={project.transcript} onSaveNote={onSaveNote}
      />
    </aside>
  ) : null;

  return (
    <section ref={playerContainerRef} className={`${isFullscreen ? 'flex h-[100dvh] min-h-0 flex-col overflow-y-auto bg-[#0b0f14] p-3 sm:p-5' : ''} w-full min-w-[200px] ${className}`} data-testid="compliant-youtube-player" data-fullscreen={isFullscreen}>
      <div className={`grid gap-4 ${isFullscreen && displayedInteraction ? 'lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] lg:items-start lg:min-h-0 lg:flex-1' : 'grid-cols-1'}`}>
        <div className="w-full min-w-0 overflow-hidden rounded-none border border-slate-400/50 bg-[#0c1217] shadow-[0_20px_55px_rgba(0,0,0,0.28)]">
          <div className={`relative min-h-0 min-w-[200px] w-full overflow-hidden rounded-none bg-black ${checkpointLocked ? 'h-[200px] sm:h-auto sm:aspect-video' : 'aspect-video'}`}>
            <div ref={playerHostRef} inert={checkpointLocked} className="h-full w-full rounded-none [&_iframe]:rounded-none" aria-label={`YouTube video: ${project.title}`} />
          </div>

          <div className="w-full">
            <PlayerControls
              checkpointLocked={checkpointLocked} playing={playing} muted={muted} volume={volume} currentTime={currentTime} duration={duration}
              playbackRate={playbackRate} subtitlesOn={subtitlesOn} speedMenuOpen={speedMenuOpen}
              sequentialViewingEnabled={sequentialViewingEnabled} furthestWatchedTime={furthestWatchedTime}
              overlayControls={false} controlsVisible isFullscreen={isFullscreen} fullscreenPending={false}
              onPlayPause={() => { if (playing) playerRef.current?.pauseVideo(); else void play(); }}
              onReplay={() => seek(currentTime - 10)}
              onMute={() => { if (muted) { playerRef.current?.unMute(); setMuted(false); } else { playerRef.current?.mute(); setMuted(true); } }}
              onVolumeChange={(value) => { setVolume(value); playerRef.current?.setVolume(Math.round(value * 100)); if (value > 0 && muted) { playerRef.current?.unMute(); setMuted(false); } }}
              onSubtitlesToggle={() => setSubtitlesOn((value) => !value)}
              onSpeedToggle={() => setSpeedMenuOpen((value) => !value)}
              onSpeedChange={(rate) => { setPlaybackRate(rate); playerRef.current?.setPlaybackRate(rate); setSpeedMenuOpen(false); }}
              onFullscreenToggle={async () => { if (document.fullscreenElement) await document.exitFullscreen(); else await playerContainerRef.current?.requestFullscreen?.(); }}
              notice={playerNotice} identity={playerIdentity} showCaptionsControl={showCaptionsControl}
            />

            <PlayerTimeline
              checkpointLocked={checkpointLocked}
              duration={duration}
              displayTime={currentTime}
              progressPercent={progressPercent}
              bufferedPercent={bufferedPercent}
              unlockedPercent={unlockedPercent}
              interactions={pathInteractions}
              selectedInteractionId={selectedInteractionId}
              completedInteractionIds={interactionEngine.completedInteractionIds}
              sequentialViewingEnabled={sequentialViewingEnabled}
              progressiveReveal={mode !== 'editor'}
              furthestWatchedTime={furthestWatchedTime}
              controlsVisible
              overlayControls={false}
              isFullscreen={false}
              onSeekStart={(event) => {
                setIsScrubbing(true);
                event.currentTarget.setPointerCapture(event.pointerId);
                seekFromTimeline(event.clientX, event.currentTarget);
              }}
              onSeekMove={(event) => {
                if (isScrubbing) seekFromTimeline(event.clientX, event.currentTarget);
              }}
              onSeekEnd={(event) => {
                setIsScrubbing(false);
                try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Pointer capture may already be released. */ }
              }}
              onSeekCancel={() => setIsScrubbing(false)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowLeft') { event.preventDefault(); seek(currentTime - 5); }
                if (event.key === 'ArrowRight') { event.preventDefault(); seek(currentTime + 5); }
              }}
              onMarkerClick={(event, interaction) => {
                event.preventDefault();
                openInteraction(interaction);
              }}
            />
          </div>

          {!displayedInteraction && <LearnerCheckpointStatus interactions={pathInteractions} completedIds={interactionEngine.completedInteractionIds} currentTime={currentTime} />}
          {seekBlockedMessage ? <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" role="status">{seekBlockedMessage}</p> : null}

          {isFullscreen && (onAskAITutor || fullscreenStatusPanel) && (
            <div className="mx-auto mt-2 w-[94%] overflow-hidden rounded-xl border border-white/10 bg-[#111820] text-center text-xs text-white/70 shadow-sm">
              {onAskAITutor && (
                <div className="flex w-full flex-wrap items-center justify-center gap-3 p-3">
                  <button type="button" onClick={onAskAITutor} className="min-h-11 min-w-48 rounded-xl bg-[#fc7303] px-6 py-2 font-extrabold text-white shadow-[0_8px_18px_rgba(252,115,3,0.22)] transition hover:bg-[#e36300]">Ask AI</button>
                </div>
              )}
              {fullscreenStatusPanel ? <div className="w-full">{fullscreenStatusPanel}</div> : null}
            </div>
          )}

          {activeCaption ? <p className="mt-2 rounded-xl bg-slate-900 px-3 py-2 text-center text-sm text-white" role="status">{activeCaption.text}</p> : null}
        </div>

        <div className={`flex min-w-0 flex-col gap-3 ${isFullscreen ? 'lg:max-h-none' : ''}`}>
          <LearnerInteractionPanel target={interactionPortalTarget} fullscreen={isFullscreen}>{interactionPanel}</LearnerInteractionPanel>
          {belowInteractionPanel ? <div className="shrink-0 overflow-hidden">{belowInteractionPanel}</div> : null}
        </div>
      </div>

      {fullscreenOverlay ? <div className="mt-3">{fullscreenOverlay}</div> : null}
      {error ? <p className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="alert">{error}</p> : null}
    </section>
  );
});

export default CompliantYouTubePlayer;
