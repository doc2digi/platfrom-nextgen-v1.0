import { LearnerCheckpointStatus } from './LearnerCheckpointStatus';
import { DEFAULT_LESSON_THUMBNAIL } from '../../../../../../../../packages/domain/src/shared/helpers';
import { DefaultThumbnailTitle } from '../../../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { LearnerInteractionPanel } from './LearnerInteractionPanel';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Captions, LockKeyhole, Maximize2, Minimize2, Pause, Play, RotateCcw, Settings, Volume2, VolumeX } from 'lucide-react';
import type { AnyInteraction, InteractiveVideoProject, TranscriptSegment } from '../../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../../packages/domain/src/shared/helpers';
import { InteractionOverlay } from '../InteractionOverlay';
import { useVideoEngine } from './useVideoEngine';
import type { VideoPlaybackTick } from './useVideoEngine';
import { useInteractionEngine, type InteractionResponse } from './useInteractionEngine';
import { useFullscreen } from './useFullscreen';
import { extractYouTubeVideoId, useYouTubeEngine } from './useYouTubeEngine';
import { PlayerControls } from './PlayerControls';
import { PlayerTimeline } from './PlayerTimeline';

export type InteractiveVideoPlayerMode = 'editor' | 'learner';

export interface InteractiveVideoProgress {
  ended?: boolean;
  currentTime: number;
  furthestWatchedTime: number;
  playing: boolean;
}

export interface InteractiveVideoPlayerHandle {
  play: () => Promise<boolean>;
  pause: () => void;
  togglePlay: () => Promise<boolean>;
  seek: (time: number) => number;
  seekBy: (deltaSeconds: number) => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  restoreProgress: (currentTime: number, furthestWatchedTime: number, attempts?: import('../../../../../../../../packages/domain/src/publishing').LearnerRuntimeEvidence['interactionAttempts']) => number;
  openInteraction: (interactionId: string) => boolean;
  clearInteraction: () => void;
  enterFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  toggleFullscreen: () => Promise<void>;
}

export interface InteractiveVideoPlayerProps {
  aiDeploymentId?: string;
  preparedAIPreview?: boolean;
  project: InteractiveVideoProject;
  mode: InteractiveVideoPlayerMode;

  /**
   * Editor selection is deliberately separate from learner presentation state.
   * This lets the editor highlight/select an interaction without causing the
   * learner runtime to believe that interaction is currently active.
   */
  selectedInteractionId?: string | null;
  onSelectInteraction?: (interactionId: string | null) => void;

  onInteractionRetry?: (interaction: AnyInteraction, response: InteractionResponse) => void;
  onInteractionComplete?: (
    interaction: AnyInteraction,
    wasCorrect?: boolean,
    response?: InteractionResponse,
  ) => void;
  /** Fired every time an interaction is actually presented to a learner. */
  onInteractionPresented?: (interaction: AnyInteraction) => void;

  onInteractionEdit?: (interaction: AnyInteraction) => void;
  onInteractionDelete?: (interactionId: string) => void;
  onInteractionPositionUpdate?: (
    interactionId: string,
    x: number,
    y: number,
  ) => void;
  onInteractionSizeUpdate?: (
    interactionId: string,
    width: number,
    height: number,
  ) => void;
  /** Creator-only timeline marker timestamp updates. */
  onInteractionTimestampUpdate?: (interaction: AnyInteraction, timestamp: number) => void;

  /** Optional hook for the parent workspace to observe player time. */
  onTimeChange?: (currentTime: number) => void;

  /** Reports the actual media duration when the browser/YouTube player knows it. */
  onDurationChange?: (duration: number) => void;

  /** Optional hook for the parent workspace to observe play/pause. */
  onPlayingChange?: (playing: boolean) => void;

  /** Opens the learner's on-demand AI tutor from fullscreen playback. */
  onAskAITutor?: () => void;

  /** Optional workspace content shown outside immersive fullscreen playback. */
  fullscreenOverlay?: ReactNode;

  /** Small publisher identity shown inside the fullscreen player surface. */
  fullscreenBranding?: ReactNode;
  fullscreenStatusPanel?: ReactNode;
  /** Learner content rendered directly below the interaction panel. */
  belowInteractionPanel?: ReactNode;
  interactionPortalTarget?: HTMLElement | null;
  playerNotice?: ReactNode;
  playerIdentity?: ReactNode;
  onSaveNote?: (note: { text: string; timestamp: number; tag?: string }) => void | Promise<void>;
  showCaptionsControl?: boolean;

  /** Runtime evidence for embed/SCORM/xAPI reporting. */
  onProgressChange?: (progress: InteractiveVideoProgress) => void;

  /** Lets the editor keep playback controls over the video without changing learner surfaces. */
  overlayControls?: boolean;
  autoHideControls?: boolean;

  /** Constrains the desktop stage so controls remain inside a fixed viewport surface. */
  fitViewport?: boolean;

  className?: string;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];
const FORWARD_SEEK_TOLERANCE_SECONDS = 0.15;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Treat phone-sized landscape viewports as mobile even though their width can
 * exceed Tailwind's tablet breakpoint. A 844 × 390 phone should not inherit a
 * desktop player simply because it is held sideways.
 */
function getMobileViewportLayout() {
  if (typeof window === 'undefined') {
    return { isMobile: false, isCompactLandscape: false };
  }

  const isMobile = window.innerWidth < 1024;
  const isCompactLandscape =
    isMobile &&
    window.innerWidth > window.innerHeight &&
    window.innerHeight <= 560;

  return { isMobile, isCompactLandscape };
}

function getActiveCaption(
  transcript: TranscriptSegment[] | undefined,
  currentTime: number,
): TranscriptSegment | null {
  if (!transcript?.length) return null;

  return (
    transcript.find((segment) => {
      const start = segment.startTime;
      const end =
        typeof segment.endTime === 'number'
          ? segment.endTime
          : segment.startTime + 4;

      return currentTime >= start && currentTime <= end;
    }) ?? null
  );
}

/**
 * InteractiveVideoPlayer V2
 *
 * Responsibilities in this milestone:
 * - Own a common media runtime for direct HTML5 and YouTube video.
 * - Own learner interaction triggering.
 * - Render the existing InteractionOverlay as a compatibility layer.
 * - Render actual project timeline markers.
 * - Provide a compact responsive control bar.
 * - Render transcript captions.
 *
 * Fullscreen/orientation policy is delegated to useFullscreen.ts.

 * Keeping those concerns out of this component prevents recreating the large,
 * tightly coupled LessonWorkspaceScreen player we are replacing.
 */
export const InteractiveVideoPlayer = forwardRef<
  InteractiveVideoPlayerHandle,
  InteractiveVideoPlayerProps
>(function InteractiveVideoPlayer(
  {
    project,
    aiDeploymentId,
    preparedAIPreview = false,
    mode,
    selectedInteractionId = null,
    onSelectInteraction,
    onInteractionComplete,
    onInteractionRetry,
    onInteractionPresented,
    onInteractionEdit,
    onInteractionDelete,
    onInteractionPositionUpdate,
    onInteractionSizeUpdate,
    onInteractionTimestampUpdate,
    onTimeChange,
    onDurationChange,
    onPlayingChange,
    fullscreenOverlay,
    interactionPortalTarget,
    fullscreenBranding,
    playerNotice,
    playerIdentity,
    showCaptionsControl = true,
    onProgressChange,
    overlayControls = false,
    autoHideControls = false,
    fitViewport = false,
    className = '',
  },
  ref,
) {
  const interactionTickRef = useRef<(tick: VideoPlaybackTick) => void>(() => { });
  const playerContainerRef = useRef<HTMLElement | null>(null);
  const controlsHideTimerRef = useRef<number | null>(null);

  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const [mobileViewportLayout, setMobileViewportLayout] = useState(
    getMobileViewportLayout,
  );
  const sequentialViewingEnabled =
    mode === 'learner' &&
    Boolean(project.playbackRestrictions?.sequentialViewing);

  const sequentialViewingRef = useRef(sequentialViewingEnabled);
  const furthestWatchedTimeRef = useRef(0);
  const [furthestWatchedTime, setFurthestWatchedTime] = useState(0);
  const [seekBlockedMessage, setSeekBlockedMessage] = useState<string | null>(null);
  const seekBlockedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sequentialViewingRef.current = sequentialViewingEnabled;
  }, [sequentialViewingEnabled]);

  useEffect(() => {
    return () => {
      if (seekBlockedTimerRef.current !== null) {
        window.clearTimeout(seekBlockedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const updateMobileViewportLayout = () => {
      setMobileViewportLayout(getMobileViewportLayout());
    };

    updateMobileViewportLayout();
    window.addEventListener('resize', updateMobileViewportLayout);

    return () => {
      window.removeEventListener('resize', updateMobileViewportLayout);
    };
  }, []);

  const handleMediaPlaybackTick = useCallback((tick: VideoPlaybackTick) => {
    if (
      tick.playing &&
      !tick.seeking &&
      tick.source !== 'seeked' &&
      tick.currentTime >= tick.previousTime
    ) {
      const next = Math.max(
        furthestWatchedTimeRef.current,
        tick.currentTime,
      );

      if (next > furthestWatchedTimeRef.current + 0.02) {
        furthestWatchedTimeRef.current = next;
        setFurthestWatchedTime(next);
      }
    }

    onProgressChange?.({
      currentTime: tick.currentTime,
      furthestWatchedTime: Math.max(
        furthestWatchedTimeRef.current,
        tick.currentTime,
      ),
      playing: tick.playing,
    });

    interactionTickRef.current(tick);
  }, [onProgressChange]);

  const fullscreen = useFullscreen({
    targetRef: playerContainerRef,
    allowCssFallback: true,
    lockLandscapeOnEnter: true,
    unlockOrientationOnExit: true,
    lockBodyScrollInCssFullscreen: true,
    exitCssFullscreenOnEscape: true,
  });
  // Fullscreen always layers controls over the media. This keeps its idle
  // state video-only, regardless of how the surrounding workspace is laid out.
  // YouTube owns its playback surface and native controls. Keep our branded
  // control panel in normal document flow for YouTube so it sits below the
  // iframe instead of covering the native mobile control bar.
  const immersiveControls = (overlayControls || fullscreen.state.isFullscreen)
    && project.videoType !== 'youtube' && !extractYouTubeVideoId(project.videoUrl);

  // Native fullscreen excludes surrounding DOM, but CSS fullscreen remains in
  // the document. Mark the document so workspace-level controls never leak
  // over the immersive player in that fallback.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle(
      'vlearn-player-fullscreen-active',
      fullscreen.state.isFullscreen,
    );

    return () => {
      root.classList.remove('vlearn-player-fullscreen-active');
    };
  }, [fullscreen.state.isFullscreen]);

  const checkpointGuardRef = useRef<(time: number) => boolean>(() => false);
  const videoEngine = useVideoEngine({
    initialVolume: 0.8,
    onPlaybackTick: handleMediaPlaybackTick,
    onEnded: () => {
      const time = videoEngine.currentTimeRef.current;
      if (checkpointGuardRef.current(time)) return;
      onProgressChange?.({currentTime: time, furthestWatchedTime: Math.max(time, furthestWatchedTimeRef.current), playing: false, ended: true});
    },
    onPlay: () => {
      if (!checkpointGuardRef.current(videoEngine.currentTimeRef.current)) onPlayingChange?.(true);
    },
    onPause: () => onPlayingChange?.(false),
  });

  const youtubeEngine = useYouTubeEngine({
    videoUrl: project.videoUrl,
    initialVolume: 0.8,
    onPlaybackTick: handleMediaPlaybackTick,
    onPlay: () => onPlayingChange?.(true),
    onPause: () => onPlayingChange?.(false),
  });

  const isYouTube =
    project.videoType === 'youtube' ||
    Boolean(youtubeEngine.videoId);

  const isDirect =
    !isYouTube && project.videoType === 'direct';
  const mediaEngine = isYouTube ? youtubeEngine : videoEngine;

  const unlockThrough = useCallback((time: number) => {
    const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0;
    if (safeTime <= furthestWatchedTimeRef.current) return;

    furthestWatchedTimeRef.current = safeTime;
    setFurthestWatchedTime(safeTime);
  }, []);

  useEffect(() => {
    // A learner starting a sequential-viewing preview starts at the beginning.
    // Editor mode is unrestricted and may seek anywhere for authoring.
    if (sequentialViewingEnabled) {
      furthestWatchedTimeRef.current = 0;
      setFurthestWatchedTime(0);
      mediaEngine.setPlaybackRate(1);
      mediaEngine.seek(0);
      setSpeedMenuOpen(false);
      return;
    }

    furthestWatchedTimeRef.current = 0;
    setFurthestWatchedTime(0);
    setSeekBlockedMessage(null);
  }, [project.id, sequentialViewingEnabled]);

  const interactionEngine = useInteractionEngine({
    interactions: project.interactions ?? [],
    enabled: mode === 'learner',

    onPauseRequested: () => {
      mediaEngine.pause();
    },

    onSeekRequested: (time, _interaction, reason) => {
      if (reason === 'adaptive-correct' || reason === 'adaptive-incorrect' || reason === 'branch-review' || reason === 'branch-return') {
        unlockThrough(time);
      }

      // Interaction/system navigation is educator-controlled and bypasses the
      // learner seek guard. User-originated seeking never calls this path.
      mediaEngine.seek(time);
    },

    onResumeRequested: () => {
      void mediaEngine.play();
    },

    onCompleted: (interaction, result) => {
      onInteractionComplete?.(interaction, result?.correct, result?.response);
    },
  });

  checkpointGuardRef.current = (time) => {
    const pending = interactionEngine.getPendingCheckpoint(time);
    if (!pending) return false;
    mediaEngine.pause();
    interactionEngine.presentInteraction(pending.id, { force: true, honorPauseBehavior: true });
    return true;
  };

  useEffect(() => {
    interactionTickRef.current = interactionEngine.processPlaybackTick;
  }, [interactionEngine.processPlaybackTick]);

  useEffect(() => {
    onTimeChange?.(mediaEngine.state.currentTime);
  }, [onTimeChange, mediaEngine.state.currentTime]);

  /**
   * Reset learner interaction history when a completely different project is
   * loaded into the same mounted player instance.
   */
  const previousProjectIdRef = useRef(project.id);
  const resetInteractionSession = interactionEngine.resetSession;
  const pauseVideo = mediaEngine.pause;
  const seekVideo = mediaEngine.seek;

  useEffect(() => {
    if (previousProjectIdRef.current === project.id) return;

    previousProjectIdRef.current = project.id;
    resetInteractionSession();
    pauseVideo();
    seekVideo(0);
  }, [pauseVideo, project.id, resetInteractionSession, seekVideo]);

  const duration = mediaEngine.state.duration || project.duration || 0;

  useEffect(() => {
    const loadedDuration = mediaEngine.state.duration;
    if (loadedDuration > 0 && Math.abs(loadedDuration - project.duration) > 0.5) {
      onDurationChange?.(loadedDuration);
    }
  }, [mediaEngine.state.duration, onDurationChange, project.duration]);

  const showSeekBlocked = useCallback(
    (requestedTime: number) => {
      const limit = Math.min(
        duration || requestedTime,
        furthestWatchedTimeRef.current,
      );

      setSeekBlockedMessage(
        `Skipping ahead is restricted, but you can rewind anytime.`,
      );

      if (seekBlockedTimerRef.current !== null) {
        window.clearTimeout(seekBlockedTimerRef.current);
      }

      seekBlockedTimerRef.current = window.setTimeout(() => {
        setSeekBlockedMessage(null);
        seekBlockedTimerRef.current = null;
      }, 2600);
    },
    [duration],
  );

  const showBlockingInteractionMessage = useCallback(() => {
    setSeekBlockedMessage(
      'Complete the current interaction before continuing the lesson.',
    );

    if (seekBlockedTimerRef.current !== null) {
      window.clearTimeout(seekBlockedTimerRef.current);
    }

    seekBlockedTimerRef.current = window.setTimeout(() => {
      setSeekBlockedMessage(null);
      seekBlockedTimerRef.current = null;
    }, 2600);
  }, []);

  const getAllowedUserSeekTime = useCallback(
    (requestedTime: number) => {
      const normalized = Number.isFinite(requestedTime)
        ? Math.max(0, requestedTime)
        : 0;
      const bounded = duration > 0
        ? clamp(normalized, 0, duration)
        : normalized;

      if (!sequentialViewingEnabled) {
        return bounded;
      }

      const limit = Math.min(
        duration || Number.POSITIVE_INFINITY,
        furthestWatchedTimeRef.current,
      );

      if (bounded > limit) {
        showSeekBlocked(bounded);
        return Math.max(0, Math.min(limit, duration || limit));
      }

      return bounded;
    },
    [duration, sequentialViewingEnabled, showSeekBlocked],
  );

  const displayTime = scrubPreviewTime ?? mediaEngine.state.currentTime;

  const progressPercent =
    duration > 0 ? clamp((displayTime / duration) * 100, 0, 100) : 0;

  const bufferedPercent =
    duration > 0
      ? clamp((mediaEngine.state.bufferedEnd / duration) * 100, 0, 100)
      : 0;

  const unlockedPercent =
    duration > 0
      ? clamp((furthestWatchedTime / duration) * 100, 0, 100)
      : 0;



  const activeCaption = useMemo(
    () => getActiveCaption(project.transcript, mediaEngine.state.currentTime),
    [project.transcript, mediaEngine.state.currentTime],
  );

  /**
   * Editor mode keeps the old editor-selection behavior for now.
   * Learner mode ONLY renders the interaction that the interaction engine has
   * actually presented. This prevents the old "selected interaction stays
   * visible forever" bug.
   */
  const pathInteractions = project.interactions.filter(item => mode === 'editor' || !interactionEngine.assignedInteractionIds || interactionEngine.assignedInteractionIds.has(item.id));

  const editorSelectedInteraction = useMemo(() => {
    if (mode !== 'editor' || !selectedInteractionId) return null;

    return (
      project.interactions.find(
        (interaction) => interaction.id === selectedInteractionId,
      ) ?? null
    );
  }, [mode, project.interactions, selectedInteractionId]);

  const runtimeInteraction =
    interactionEngine.presentedInteraction;

  const lastReportedPresentationRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'learner' || !runtimeInteraction) {
      lastReportedPresentationRef.current = null;
      return;
    }
    if (lastReportedPresentationRef.current === runtimeInteraction.id) return;
    lastReportedPresentationRef.current = runtimeInteraction.id;
    onInteractionPresented?.(runtimeInteraction);
  }, [mode, onInteractionPresented, runtimeInteraction]);


  const checkpointLocked = mode === 'learner' && Boolean(runtimeInteraction?.pauseVideo);

  const visibleInteraction =
    mode === 'editor'
      ? editorSelectedInteraction
      : runtimeInteraction;

  const seekWithReplayReset = useCallback(
    (requestedTime: number): number => {
      const branchTarget = mode === 'learner' ? interactionEngine.getBranchSeekTime?.(requestedTime) : undefined;
      if (branchTarget !== undefined) return mediaEngine.seek(branchTarget);
      const previousTime = mediaEngine.currentTimeRef.current;
      const blockingInteraction =
        mode === 'learner' && runtimeInteraction?.pauseVideo
          ? runtimeInteraction
          : null;
      const targetTime = getAllowedUserSeekTime(requestedTime);

      if (blockingInteraction) {
        showBlockingInteractionMessage();
        mediaEngine.pause();
        return mediaEngine.seek(blockingInteraction.timestamp);
      }
      const pending = mode === 'learner' ? interactionEngine.getPendingCheckpoint(targetTime) : null;
      if (pending) {
        interactionEngine.presentInteraction(pending.id, { force: true, honorPauseBehavior: true });
        return pending.timestamp;
      }

      if (targetTime < previousTime) {
        interactionEngine.resetInteractionsAfterTime(targetTime);
      }

      interactionEngine.clearPresentation();
      return mediaEngine.seek(targetTime);
    },
    [
      getAllowedUserSeekTime,
      interactionEngine.getBranchSeekTime,
      interactionEngine.getPendingCheckpoint,
      interactionEngine.presentInteraction,
      mediaEngine.pause,
      interactionEngine.clearPresentation,
      interactionEngine.resetInteractionsAfterTime,
      mediaEngine.currentTimeRef,
      mediaEngine.seek,
      mode,
      runtimeInteraction,
      showBlockingInteractionMessage,
    ],
  );

  const handleTimelineSeek = (
    clientX: number,
    element: HTMLElement,
  ) => {
    if (duration <= 0) return;

    const rect =
      element.getBoundingClientRect();

    if (rect.width <= 0) return;

    const fraction = clamp(
      (clientX - rect.left) / rect.width,
      0,
      1,
    );

    const targetTime =
      fraction * duration;

    const allowedTime = seekWithReplayReset(targetTime);
    setScrubPreviewTime(allowedTime);
  };

  const handleMarkerClick = (
    event: MouseEvent<HTMLButtonElement>,
    interaction: AnyInteraction,
  ) => {
    event.stopPropagation();

    if (
      mode === 'learner' &&
      runtimeInteraction?.pauseVideo &&
      runtimeInteraction.id !== interaction.id
    ) {
      showBlockingInteractionMessage();
      return;
    }

    if (mode === 'editor') {
      // In Edit mode a marker click means "open this interaction for authoring".
      mediaEngine.pause();
      interactionEngine.clearPresentation();
      seekWithReplayReset(interaction.timestamp);
      // Seeking must not turn a paused editor preview back into playback.
      mediaEngine.pause();
      onSelectInteraction?.(interaction.id);
      return;
    }

    // Learners and public demo viewers discover interactions progressively.
    // Keep future markers visible as quiet timeline landmarks, but do not let
    // them open the interaction before playback reaches that moment.
    const revealTime = mode === 'learner' ? furthestWatchedTime : mediaEngine.currentTimeRef.current;
    if (interaction.timestamp > revealTime + FORWARD_SEEK_TOLERANCE_SECONDS) {
      showBlockingInteractionMessage();
      return;
    }

    const allowedTime = seekWithReplayReset(interaction.timestamp);

    if (
      sequentialViewingEnabled &&
      allowedTime + FORWARD_SEEK_TOLERANCE_SECONDS < interaction.timestamp
    ) {
      onSelectInteraction?.(null);
      return;
    }

    onSelectInteraction?.(interaction.id);

    interactionEngine.presentInteraction(interaction, {
      force: true,
      honorPauseBehavior: true,
    });
  };

  const handleInteractionComplete = (
    wasCorrect?: boolean,
    response?: InteractionResponse,
  ) => {
    const interaction = visibleInteraction;

    if (!interaction) return;

    const enrichedResponse = response && interaction.type === 'prediction-pause'
      ? {
          ...response,
          matchedExpectedOutcome: response.selectedOptionId
            ? interaction.options.some((option) => option.id === response.selectedOptionId && option.isExpectedOutcome === true)
            : false,
          mediaTime: response.mediaTime ?? interaction.timestamp,
        }
      : response;

    if (runtimeInteraction) {
      interactionEngine.completeInteraction(
        interaction.id,
        {
          correct: wasCorrect,
          response: enrichedResponse,
        },
      );

      return;
    }

    onInteractionComplete?.(
      interaction,
      wasCorrect,
      enrichedResponse,
    );
  };

  const handleResumeInteraction = () => {
    if (runtimeInteraction) {
      interactionEngine.resumeInteraction({
        markCompleted: true,
      });

      return;
    }

    void mediaEngine.play();
  };

  const handlePlayPauseClick = () => {
    if (mode === 'learner' && runtimeInteraction?.pauseVideo) {
      mediaEngine.pause();
      showBlockingInteractionMessage();
      return;
    }

    void mediaEngine.togglePlay();
  };

  const clearControlsHideTimer = useCallback(() => {
    if (controlsHideTimerRef.current !== null) {
      window.clearTimeout(controlsHideTimerRef.current);
      controlsHideTimerRef.current = null;
    }
  }, []);

  const scheduleControlsHide = useCallback(() => {
    // Fullscreen is a complete player surface, not a transient preview.
    // Keep its timeline and essential controls visible so learners can always
    // see progress and leave fullscreen without hunting for a hidden affordance.
    if (
      !immersiveControls ||
      speedMenuOpen
    ) {
      clearControlsHideTimer();
      setControlsVisible(true);
      return;
    }

    clearControlsHideTimer();
    controlsHideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
      controlsHideTimerRef.current = null;
    }, 5000);
  }, [
    clearControlsHideTimer,
    fullscreen.state.isFullscreen,
    immersiveControls,
    speedMenuOpen,
  ]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleControlsHide();
  }, [scheduleControlsHide]);

  const keepControlsVisible = useCallback(() => {
    clearControlsHideTimer();
    setControlsVisible(true);
  }, [clearControlsHideTimer]);

  useEffect(() => {
    if (!immersiveControls) {
      clearControlsHideTimer();
      setControlsVisible(true);
      return;
    }

    setControlsVisible(true);
    scheduleControlsHide();

    return clearControlsHideTimer;
  }, [clearControlsHideTimer, immersiveControls, scheduleControlsHide]);

  useEffect(() => {
    if (!immersiveControls) return;

    const playerSurface = playerContainerRef.current;
    if (!playerSurface) return;

    // React's delegated pointer handlers are not consistently notified by
    // media elements once the browser has promoted the player to fullscreen.
    // Capture activity natively so moving the pointer anywhere over the
    // fullscreen surface always restores the custom controls.
    const activityTarget: Document | HTMLElement = fullscreen.state.isFullscreen
      ? document
      : playerSurface;
    const handlePointerActivity = () => revealControls();
    const listenerOptions: AddEventListenerOptions = {
      capture: true,
      passive: true,
    };

    const activityEvents = [
      'pointermove',
      'pointerdown',
      'pointerup',
      'touchstart',
      'touchmove',
      'touchend',
    ] as const;

    activityEvents.forEach((eventName) => {
      activityTarget.addEventListener(eventName, handlePointerActivity, listenerOptions);
    });

    return () => {
      activityEvents.forEach((eventName) => {
        activityTarget.removeEventListener(eventName, handlePointerActivity, listenerOptions);
      });
    };
  }, [fullscreen.state.isFullscreen, immersiveControls, revealControls]);

  const overlayMode: InteractiveVideoPlayerMode = mode === 'editor' ? 'editor' : 'learner';
  const shouldRenderInlineInteraction = Boolean(
    visibleInteraction &&
      (isYouTube || mode === 'learner' || (mobileViewportLayout.isMobile && !fullscreen.state.isFullscreen)),
  );

  useImperativeHandle(
    ref,
    () => ({
      play: async () => {
        if (checkpointLocked) { mediaEngine.pause(); return false; }
        return mediaEngine.play();
      },
      pause: mediaEngine.pause,
      togglePlay: async () => {
        if (checkpointLocked) { mediaEngine.pause(); return false; }
        return mediaEngine.togglePlay();
      },
      seek: seekWithReplayReset,
      seekBy: (deltaSeconds: number) =>
        seekWithReplayReset(
          mediaEngine.currentTimeRef.current + deltaSeconds,
        ),
      getCurrentTime: () => mediaEngine.currentTimeRef.current,
      getDuration: () => duration || project.duration || 0,
      restoreProgress: (currentTime: number, restoredFurthest: number, attempts) => {
        const safeFurthest = Math.max(
          0,
          Number.isFinite(restoredFurthest) ? restoredFurthest : 0,
          Number.isFinite(currentTime) ? currentTime : 0,
        );
        unlockThrough(safeFurthest);
        interactionEngine.clearPresentation();
        interactionEngine.resetInteractionsAfterTime(
          Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0,
        );
        const restoredTime = mediaEngine.seek(Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0);
        interactionEngine.restoreBranchProgress?.(restoredTime, attempts ?? {});
        return restoredTime;
      },
      openInteraction: (interactionId: string) => {
        const interaction = project.interactions.find(
          (item) => item.id === interactionId,
        );

        if (!interaction) return false;

        if (
          mode === 'learner' &&
          runtimeInteraction?.pauseVideo &&
          runtimeInteraction.id !== interaction.id
        ) {
          showBlockingInteractionMessage();
          return false;
        }

        mediaEngine.pause();
        const allowedTime = seekWithReplayReset(interaction.timestamp);

        if (
          mode === 'learner' &&
          sequentialViewingEnabled &&
          allowedTime + FORWARD_SEEK_TOLERANCE_SECONDS < interaction.timestamp
        ) {
          onSelectInteraction?.(null);
          return false;
        }

        onSelectInteraction?.(interaction.id);

        if (mode === 'editor') {
          return true;
        }

        return interactionEngine.presentInteraction(interaction, {
          force: true,
          honorPauseBehavior: true,
        });
      },
      clearInteraction: () => {
        interactionEngine.clearPresentation();
        onSelectInteraction?.(null);
      },
      enterFullscreen: async () => {
        await fullscreen.enterFullscreen();
      },
      exitFullscreen: async () => {
        await fullscreen.exitFullscreen();
      },
      toggleFullscreen: async () => {
        await fullscreen.toggleFullscreen();
      },
    }),
    [
      duration,
      checkpointLocked,
      fullscreen.enterFullscreen,
      fullscreen.exitFullscreen,
      fullscreen.toggleFullscreen,
      interactionEngine.clearPresentation,
      interactionEngine.presentInteraction,
      interactionEngine.restoreBranchProgress,
      interactionEngine.resetInteractionsAfterTime,
      mode,
      runtimeInteraction,
      sequentialViewingEnabled,
      onSelectInteraction,
      project.duration,
      project.interactions,
      seekWithReplayReset,
      showBlockingInteractionMessage,
      unlockThrough,
      mediaEngine.currentTimeRef,
      mediaEngine.pause,
      mediaEngine.play,
      mediaEngine.togglePlay,
    ],
  );

  if (!isDirect && !isYouTube) {
    return (
      <div
        className={`rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 ${className}`}
      >
        <p className="font-bold">Unsupported video source</p>
        <p className="mt-1 leading-relaxed">
          Player V2 currently supports direct HTML5 video URLs and YouTube URLs.
        </p>
      </div>
    );
  }

  if (isYouTube && !youtubeEngine.videoId) {
    return (
      <div
        className={`rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 ${className}`}
      >
        <p className="font-bold">Invalid YouTube URL</p>
        <p className="mt-1 leading-relaxed">
          Use a standard YouTube watch, youtu.be, embed, Shorts, or Live URL.
        </p>
      </div>
    );
  }

  return (
    <section
      ref={playerContainerRef}
      className={[
        'overflow-hidden focus:outline-none',
        immersiveControls && 'relative',
        fullscreen.state.isFullscreen
          ? 'flex h-[100dvh] w-screen flex-col overflow-y-auto overscroll-contain border-0 bg-black text-white shadow-none'
          : 'rounded-none border border-[#D8DFD6] bg-[#FCFCFA] shadow-[0_16px_36px_rgba(25,37,32,0.08)]',
        fullscreen.cssFullscreenClassName,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid="interactive-video-player-v2"
      data-fullscreen-mode={fullscreen.state.mode}
      data-fullscreen-orientation={
        fullscreen.state.isFullscreen
          ? fullscreen.state.isLandscape
            ? 'landscape'
            : 'portrait'
          : undefined
      }
      tabIndex={0}
      style={
        fullscreen.state.isFullscreen
          ? {
              width: '100vw',
              height: '100dvh',
              maxWidth: 'none',
              maxHeight: 'none',
            }
          : undefined
      }
      onPointerMove={immersiveControls ? revealControls : undefined}
      onPointerDown={immersiveControls ? revealControls : undefined}
      onTouchStart={immersiveControls ? revealControls : undefined}
      onKeyDown={immersiveControls ? (event) => {
        revealControls();
        if (event.target instanceof HTMLElement && (event.target.tagName === 'BUTTON' || event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA' || event.target.tagName === 'SELECT' || event.target.isContentEditable || event.target.getAttribute('role') === 'slider')) return;
        if (event.key === ' ') {
          event.preventDefault();
          handlePlayPauseClick();
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          seekWithReplayReset(Math.max(0, mediaEngine.currentTimeRef.current - 5));
        }
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          seekWithReplayReset(Math.min(duration, mediaEngine.currentTimeRef.current + 5));
        }
      } : undefined}
    >
      {/* ============================================================= */}
      {/* VIDEO STAGE                                                   */}
      {/* ============================================================= */}
      <div
        data-interaction-stage="true"
        style={{ borderRadius: 0, containerType: 'inline-size' }}
        data-mobile-layout={
          fullscreen.state.isFullscreen
            ? 'fullscreen'
            : mobileViewportLayout.isCompactLandscape
              ? 'landscape'
              : mobileViewportLayout.isMobile
                ? 'portrait'
                : 'desktop'
        }
        className={
          fullscreen.state.isFullscreen
            ? checkpointLocked ? 'group relative aspect-video max-h-[35dvh] w-full shrink-0 overflow-hidden bg-black' : 'group relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden bg-black'
            : checkpointLocked && mobileViewportLayout.isMobile
              ? 'group relative h-36 w-full shrink-0 overflow-hidden bg-black'
              : mobileViewportLayout.isCompactLandscape
              ? 'group relative h-[min(56dvw,calc(100dvh-9rem))] min-h-[11rem] w-full overflow-hidden bg-black'
              : fitViewport
                ? 'group relative h-[min(56.25vw,calc(100dvh-17rem))] min-h-0 w-full overflow-hidden bg-black'
                : 'group relative aspect-video w-full overflow-hidden bg-black'
        }
      >
        {isDirect ? (
          <video
            ref={videoEngine.videoRef}
            src={project.videoUrl}
            poster={project.thumbnailUrl?.trim() || DEFAULT_LESSON_THUMBNAIL}
            playsInline
            preload="metadata"
            disablePictureInPicture
            controlsList="nodownload nofullscreen noplaybackrate"
            className="h-full w-full rounded-none object-contain"
            style={{ borderRadius: 0 }}
            onClick={() => {
              if (
                mode === 'learner' &&
                interactionEngine.hasBlockingInteraction
              ) {
                return;
              }

              void mediaEngine.togglePlay();
            }}
          />
        ) : (
          <>
            <div
              ref={youtubeEngine.containerRef}
              className="absolute inset-0 h-full w-full rounded-none [&>iframe]:h-full [&>iframe]:w-full [&>iframe]:rounded-none"
              aria-label={`YouTube video: ${project.title}`}
            />
            {/* Keep the iframe interactive so YouTube's native controls remain
                visible and usable on touch devices. */}
          </>
        )}

        {isDirect && (!project.thumbnailUrl?.trim() || project.thumbnailUrl === DEFAULT_LESSON_THUMBNAIL) && !mediaEngine.state.playing && mediaEngine.state.currentTime === 0 && <DefaultThumbnailTitle title={project.title} />}

        {/* Loading indicator */}
        {isDirect && mediaEngine.state.waiting && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/20">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/35 border-t-white" />
          </div>
        )}

        {/* Large play button only while paused and no blocking interaction. */}
        {isDirect && !mediaEngine.state.playing &&
          !interactionEngine.hasBlockingInteraction &&
          !visibleInteraction && (
            <button
              type="button"
              onClick={() => void mediaEngine.play()}
              className="absolute inset-0 z-20 m-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white shadow-2xl backdrop-blur-sm transition hover:scale-105 hover:bg-black/60 sm:h-20 sm:w-20"
              aria-label="Play video"
            >
              <Play className="translate-x-0.5 fill-current" size={30} />
            </button>
          )}

        {immersiveControls && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-20 h-36 bg-gradient-to-t from-black/75 via-black/35 to-transparent transition-opacity duration-300 ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}

        {/* Captions */}
        {isDirect && subtitlesOn && activeCaption && (
          <div className={`pointer-events-none absolute left-1/2 z-30 w-auto max-w-[88%] -translate-x-1/2 rounded-lg bg-black/75 px-3 py-1.5 text-center text-xs font-medium leading-relaxed text-white shadow-lg sm:text-sm ${immersiveControls ? 'bottom-28 sm:bottom-30' : 'bottom-4 sm:bottom-5'}`}>
            {activeCaption.text}
          </div>
        )}

        {/* Keep learner checkpoints and all YouTube interactions outside the media surface. */}

        {visibleInteraction && !shouldRenderInlineInteraction && (
          <div
            className={shouldRenderInlineInteraction ? 'hidden' : 'contents'}
          >
            <InteractionOverlay
              key={visibleInteraction.id}
              interaction={visibleInteraction}
              mode={overlayMode}
              isFullscreen={fullscreen.state.isFullscreen}
              onComplete={handleInteractionComplete}
              onRetryAnswer={response => onInteractionRetry?.(visibleInteraction, response)}
              onResumeVideo={handleResumeInteraction}
              onSeek={seekWithReplayReset}
              onPositionUpdate={onInteractionPositionUpdate}
              onSizeUpdate={onInteractionSizeUpdate}
              onEdit={onInteractionEdit}
              onDelete={onInteractionDelete}
              onClose={mode === 'editor' ? () => {
                interactionEngine.clearPresentation();
                onSelectInteraction?.(null);
              } : undefined}
              showEditorActions={false}
              videoTitle={project.title}
              transcript={project.transcript}
              aiProjectId={project.id}
              aiDeploymentId={aiDeploymentId}
              preparedAIPreview={preparedAIPreview}
              isSelected={selectedInteractionId === visibleInteraction.id}
              onSelect={() => onSelectInteraction?.(visibleInteraction.id)}
            />
          </div>
        )}

        {/* Error surface */}
        {isDirect && mediaEngine.state.error && (
          <div className="absolute inset-x-3 bottom-3 z-[70] rounded-xl border border-red-400/30 bg-red-950/90 p-3 text-xs text-white shadow-xl sm:inset-x-auto sm:right-3 sm:max-w-md">
            <div className="flex items-start justify-between gap-3">
              <p className="leading-relaxed">{mediaEngine.state.error}</p>
              <button
                type="button"
                onClick={mediaEngine.clearError}
                className="shrink-0 rounded-md px-2 py-1 font-bold hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {isDirect && fullscreen.state.error && (
          <div className="absolute inset-x-3 top-3 z-[75] rounded-xl border border-amber-300/30 bg-black/90 p-3 text-xs text-white shadow-xl sm:inset-x-auto sm:right-3 sm:max-w-md">
            <div className="flex items-start justify-between gap-3">
              <p className="leading-relaxed">{fullscreen.state.error}</p>
              <button
                type="button"
                onClick={fullscreen.clearError}
                className="shrink-0 rounded-md px-2 py-1 font-bold hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {isDirect && fullscreenBranding && (
          <div className={`${fullscreen.state.isFullscreen ? 'fixed right-3 top-3 sm:right-5 sm:top-5' : 'absolute right-3 top-3 sm:right-4 sm:top-4'} z-[65] max-w-[min(75vw,20rem)] rounded-xl border border-white/15 bg-black/55 px-3 py-2 text-right text-[11px] text-white/75 shadow-lg backdrop-blur-md`}>
            {fullscreenBranding}
          </div>
        )}

        {immersiveControls && !checkpointLocked && (
          <PlayerControls
            checkpointLocked={checkpointLocked}
            playing={mediaEngine.state.playing}
            muted={mediaEngine.state.muted}
            volume={mediaEngine.state.volume}
            currentTime={displayTime}
            duration={duration}
            playbackRate={mediaEngine.state.playbackRate}
            subtitlesOn={subtitlesOn}
            speedMenuOpen={speedMenuOpen}
            sequentialViewingEnabled={sequentialViewingEnabled}
            furthestWatchedTime={furthestWatchedTime}
            overlayControls={immersiveControls && !checkpointLocked}
            controlsVisible={controlsVisible}
            isFullscreen={fullscreen.state.isFullscreen}
            fullscreenPending={fullscreen.state.transitionPending}
            onPlayPause={handlePlayPauseClick}
            onReplay={() => seekWithReplayReset(Math.max(0, mediaEngine.currentTimeRef.current - 10))}
            onMute={mediaEngine.toggleMute}
            onVolumeChange={mediaEngine.setVolume}
            onSubtitlesToggle={() => setSubtitlesOn((value) => !value)}
            onSpeedToggle={() => {
              if (!sequentialViewingEnabled) setSpeedMenuOpen((value) => !value);
            }}
            onSpeedChange={(rate) => {
              mediaEngine.setPlaybackRate(rate);
              setSpeedMenuOpen(false);
            }}
            onFullscreenToggle={() => {
              setSpeedMenuOpen(false);
              void fullscreen.toggleFullscreen();
            }}
            onMouseEnter={keepControlsVisible}
            onMouseLeave={scheduleControlsHide}
            notice={playerNotice}
            identity={playerIdentity}
            showCaptionsControl={showCaptionsControl}
          />
        )}
      </div>
      {!isDirect && subtitlesOn && activeCaption && <p className="border-b border-white/10 bg-[#17221f] px-4 py-3 text-center text-sm text-white" aria-live="off">{activeCaption.text}</p>}
      {!isDirect && (mediaEngine.state.error || fullscreen.state.error) && <p role="alert" className="bg-red-950 px-4 py-3 text-sm text-red-100">{mediaEngine.state.error || fullscreen.state.error}</p>}
      {(!immersiveControls || checkpointLocked) && (
        <PlayerControls
          checkpointLocked={checkpointLocked}
          playing={mediaEngine.state.playing}
          muted={mediaEngine.state.muted}
          volume={mediaEngine.state.volume}
          currentTime={displayTime}
          duration={duration}
          playbackRate={mediaEngine.state.playbackRate}
          subtitlesOn={subtitlesOn}
          speedMenuOpen={speedMenuOpen}
          sequentialViewingEnabled={sequentialViewingEnabled}
          furthestWatchedTime={furthestWatchedTime}
          overlayControls={immersiveControls && !checkpointLocked}
          controlsVisible={controlsVisible}
          isFullscreen={fullscreen.state.isFullscreen}
          fullscreenPending={fullscreen.state.transitionPending}
          onPlayPause={handlePlayPauseClick}
          onReplay={() => seekWithReplayReset(Math.max(0, mediaEngine.currentTimeRef.current - 10))}
          onMute={mediaEngine.toggleMute}
          onVolumeChange={mediaEngine.setVolume}
          onSubtitlesToggle={() => setSubtitlesOn((value) => !value)}
          onSpeedToggle={() => {
            if (!sequentialViewingEnabled) setSpeedMenuOpen((value) => !value);
          }}
          onSpeedChange={(rate) => {
            mediaEngine.setPlaybackRate(rate);
            setSpeedMenuOpen(false);
          }}
          onFullscreenToggle={() => {
            setSpeedMenuOpen(false);
            void fullscreen.toggleFullscreen();
          }}
          onMouseEnter={keepControlsVisible}
          onMouseLeave={scheduleControlsHide}
          notice={playerNotice}
          identity={playerIdentity}
          showCaptionsControl={showCaptionsControl}
        />
      )}
      <PlayerTimeline
        checkpointLocked={checkpointLocked}
        duration={duration}
        displayTime={displayTime}
        progressPercent={progressPercent}
        bufferedPercent={bufferedPercent}
        unlockedPercent={unlockedPercent}
        interactions={pathInteractions}
        selectedInteractionId={selectedInteractionId}
        completedInteractionIds={interactionEngine.completedInteractionIds}
        sequentialViewingEnabled={sequentialViewingEnabled}
        progressiveReveal={mode !== 'editor'}
        furthestWatchedTime={furthestWatchedTime}
        controlsVisible={controlsVisible}
        overlayControls={immersiveControls && !checkpointLocked}
        isFullscreen={fullscreen.state.isFullscreen}
        onSeekStart={(event) => {
          setIsScrubbing(true);
          event.currentTarget.setPointerCapture(event.pointerId);
          handleTimelineSeek(event.clientX, event.currentTarget);
        }}
        onSeekMove={(event) => {
          if (isScrubbing) handleTimelineSeek(event.clientX, event.currentTarget);
        }}
        onSeekEnd={(event) => {
          if (!isScrubbing) return;
          setIsScrubbing(false);
          setScrubPreviewTime(null);
          try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Browser may have released it. */ }
        }}
        onSeekCancel={() => {
          setIsScrubbing(false);
          setScrubPreviewTime(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            seekWithReplayReset(Math.max(0, mediaEngine.currentTimeRef.current - 5));
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            seekWithReplayReset(Math.min(duration, mediaEngine.currentTimeRef.current + 5));
          }
        }}
        onMarkerClick={handleMarkerClick}
        markerDraggingEnabled={mode === 'editor' && Boolean(onInteractionTimestampUpdate)}
        onMarkerTimestampUpdate={onInteractionTimestampUpdate}
      />
      {mode === 'learner' && !visibleInteraction && <LearnerCheckpointStatus interactions={pathInteractions} completedIds={interactionEngine.completedInteractionIds} currentTime={displayTime} />}
      <LearnerInteractionPanel target={interactionPortalTarget} fullscreen={fullscreen.state.isFullscreen}>
      {mode === 'learner' && visibleInteraction && <LearnerCheckpointStatus interactions={pathInteractions} completedIds={interactionEngine.completedInteractionIds} currentTime={displayTime} active={visibleInteraction} />}
      {visibleInteraction &&
        shouldRenderInlineInteraction && (
          <div data-mobile-inline-interaction>
            <InteractionOverlay
              key={visibleInteraction.id}
              interaction={visibleInteraction}
              mobileInline
              mode={overlayMode}
              isFullscreen={false}
              onComplete={handleInteractionComplete}
              onRetryAnswer={response => onInteractionRetry?.(visibleInteraction, response)}
              onResumeVideo={handleResumeInteraction}
              onSeek={seekWithReplayReset}
              onPositionUpdate={onInteractionPositionUpdate}
              onSizeUpdate={onInteractionSizeUpdate}
              onEdit={onInteractionEdit}
              onDelete={onInteractionDelete}
              onClose={mode === 'editor' ? () => {
                interactionEngine.clearPresentation();
                onSelectInteraction?.(null);
              } : undefined}
              showEditorActions={false}
              videoTitle={project.title}
              transcript={project.transcript}
              aiProjectId={project.id}
              aiDeploymentId={aiDeploymentId}
              preparedAIPreview={preparedAIPreview}
              isSelected={
                selectedInteractionId ===
                visibleInteraction.id
              }
              onSelect={() =>
                onSelectInteraction?.(
                  visibleInteraction.id,
                )
              }
            />
          </div>
        )}
      </LearnerInteractionPanel>
      {seekBlockedMessage && (
        <div
          role="status"
          aria-live="polite"
          className="mx-3 mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 sm:mx-5"
        >
          <LockKeyhole size={14} className="mt-0.5 shrink-0" />
          <span>{seekBlockedMessage}</span>
        </div>
      )}

      {false && (
        <>
      {/* Legacy inline timeline and controls retained only as a migration reference. */}
      <div
        data-player-timeline="true"
        className={[
          overlayControls
            ? `absolute inset-x-0 bottom-[60px] z-30 px-3 pt-1.5 transition-opacity duration-300 sm:px-5 sm:pt-2 ${controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`
            : '',
          fullscreen.state.isFullscreen
            ? 'shrink-0 bg-black'
            : 'border-t border-white/10 bg-[#101513]/50 backdrop-blur-xl',
        ].filter(Boolean).join(' ')}
      >
        <div
          role="slider"
          aria-label="Video progress"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, duration)}
          aria-valuenow={displayTime}
          tabIndex={0}
          className="relative flex h-11 w-full touch-none items-center outline-none"
          onPointerDown={(event) => {
            setIsScrubbing(true);
            event.currentTarget.setPointerCapture(event.pointerId);
            handleTimelineSeek(event.clientX, event.currentTarget);
          }}
          onPointerMove={(event) => {
            if (!isScrubbing) return;
            handleTimelineSeek(event.clientX, event.currentTarget);
          }}
          onPointerUp={(event) => {
            if (!isScrubbing) return;
            setIsScrubbing(false);
            setScrubPreviewTime(null);

            try {
              event.currentTarget.releasePointerCapture(event.pointerId);
            } catch {
              // Pointer may already have been released by the browser.
            }
          }}
          onPointerCancel={() => {
            setIsScrubbing(false);
            setScrubPreviewTime(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              seekWithReplayReset(
                Math.max(0, mediaEngine.currentTimeRef.current - 5),
              );
            }
            if (event.key === 'ArrowRight') {
              event.preventDefault();
              seekWithReplayReset(
                Math.min(duration, mediaEngine.currentTimeRef.current + 5),
              );
            }
          }}
        >
          <div className="absolute inset-x-0 h-2 rounded-full bg-[#E5E7EB]">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-[#D1D5DB]"
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-[#fc7303]"
              style={{ width: `${progressPercent}%` }}
            />

            {sequentialViewingEnabled && (
              <div
                className="absolute inset-y-0 right-0 rounded-r-full bg-slate-500/30"
                style={{ width: `${Math.max(0, 100 - unlockedPercent)}%` }}
                aria-hidden="true"
              />
            )}
          </div>

          {/* Real project interaction markers. The button target is 44px while
              the visual marker remains small enough not to clutter the track. */}
          {pathInteractions.map((interaction) => {
            const left =
              duration > 0
                ? clamp((interaction.timestamp / duration) * 100, 0, 100)
                : 0;

            const completed = interactionEngine.completedInteractionIds.has(
              interaction.id,
            );

            const revealTime = mode === 'learner' ? furthestWatchedTime : displayTime;
            const futureLocked =
              mode !== 'editor' &&
              interaction.timestamp > revealTime + FORWARD_SEEK_TOLERANCE_SECONDS;

            return (
              <button
                key={interaction.id}
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => handleMarkerClick(event, interaction)}
                className={`absolute z-20 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fc7303] focus-visible:ring-offset-2 ${selectedInteractionId === interaction.id ? 'bg-white/20 ring-2 ring-[#fc7303]/70' : ''}`}
                style={{ left: `${left}%` }}
                title={
                  futureLocked
                    ? `${interaction.title} at ${formatTime(interaction.timestamp)} — locked until watched`
                    : `${interaction.title} at ${formatTime(interaction.timestamp)}`
                }
                aria-label={
                  futureLocked
                    ? `${interaction.title} at ${formatTime(interaction.timestamp)}, locked until watched`
                    : `Open ${interaction.title} at ${formatTime(interaction.timestamp)}`
                }
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full border-2 border-white text-[8px] font-black text-white shadow-md transition-transform hover:scale-125 ${
                    futureLocked
                      ? 'bg-slate-500'
                      : completed
                        ? 'bg-emerald-500'
                        : 'bg-[#fc7303]'
                  }`}
                >
                  {futureLocked ? (
                    <LockKeyhole size={8} />
                  ) : interaction.type === 'multiple-choice'
                    ? 'Q'
                    : interaction.type === 'true-false'
                      ? 'T'
                      : interaction.type === 'fill-blank'
                        ? 'B'
                        : interaction.type === 'concept-check'
                          ? 'C'
                          : interaction.type === 'hotspot'
                            ? 'H'
                            : '•'}
                </span>
              </button>
            );
          })}

          <div
            className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 rounded-full border-2 border-[#fc7303] bg-white shadow-md"
            style={{ left: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* ============================================================= */}
      {/* RESPONSIVE CONTROL BAR                                        */}
      {/* ============================================================= */}
      <div
        data-player-controls="true"
        onMouseEnter={overlayControls ? keepControlsVisible : undefined}
        onMouseLeave={overlayControls ? scheduleControlsHide : undefined}
        className={`flex min-h-14 shrink-0 items-center justify-between gap-2 px-3 transition-opacity duration-300 sm:px-5 ${overlayControls ? `absolute inset-x-0 bottom-0 z-30 ${controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}` : ''} ${fullscreen.state.isFullscreen
          ? 'border-t border-white/10 bg-black/[0.32] pb-3 text-white backdrop-blur-2xl sm:pb-4'
          : 'border-t border-white/10 bg-[#101513]/[0.25] pb-3 text-white backdrop-blur-2xl sm:pb-4'
          }`}
        style={
          fullscreen.state.isFullscreen
            ? {
              paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
              paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
            }
            : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handlePlayPauseClick}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fc7303] text-white shadow-[0_6px_14px_rgba(252,115,3,0.28)] transition hover:bg-[#e36300] hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fc7303]"
            aria-label={mediaEngine.state.playing ? 'Pause video' : 'Play video'}
            title={mediaEngine.state.playing ? 'Pause video' : 'Play video'}
          >
            {mediaEngine.state.playing ? (
              <Pause size={19} className="fill-current" />
            ) : (
              <Play size={19} className="translate-x-px fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const previous =
                mediaEngine.currentTimeRef.current;

              const target =
                Math.max(0, previous - 10);

              seekWithReplayReset(target);
            }}
            className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:bg-white/[0.12] hover:text-white sm:flex"
            aria-label="Replay 10 seconds"
            title="Replay 10 seconds"
          >
            <RotateCcw size={18} />
          </button>

          <button
            type="button"
            onClick={mediaEngine.toggleMute}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:bg-white/[0.12] hover:text-white"
            aria-label={mediaEngine.state.muted ? 'Unmute video' : 'Mute video'}
            title={mediaEngine.state.muted ? 'Unmute video' : 'Mute video'}
          >
            {mediaEngine.state.muted || mediaEngine.state.volume === 0 ? (
              <VolumeX size={19} />
            ) : (
              <Volume2 size={19} />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={mediaEngine.state.muted ? 0 : mediaEngine.state.volume}
            onChange={(event) => mediaEngine.setVolume(Number(event.target.value))}
            className="hidden w-16 accent-[#fc7303] md:block"
            aria-label="Volume"
          />

          <span className="whitespace-nowrap font-mono text-[11px] font-bold text-white sm:text-xs">
            {formatTime(displayTime)} / {formatTime(duration)}
          </span>

          {sequentialViewingEnabled && (
            <span
              className="hidden items-center gap-1 rounded-full bg-[#fff0e5] px-2 py-1 text-[10px] font-bold text-[#d65e00] sm:flex"
              title={`Unlocked through ${formatTime(furthestWatchedTime)}`}
            >
              <LockKeyhole size={11} />
              Sequential
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={() => setSubtitlesOn((value) => !value)}
              className={`flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-extrabold transition ${subtitlesOn
              ? 'border border-[#fc7303]/50 bg-[#fc7303]/20 text-[#ff9a52]'
              : 'border border-white/15 bg-white/[0.04] text-white hover:bg-white/[0.12] hover:text-white'
              }`}
            aria-label={subtitlesOn ? 'Turn captions off' : 'Turn captions on'}
            aria-pressed={subtitlesOn}
            title={subtitlesOn ? 'Turn captions off' : 'Turn captions on'}
          >
            <Captions size={19} />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (sequentialViewingEnabled) return;
                setSpeedMenuOpen((value) => !value);
              }}
              disabled={sequentialViewingEnabled}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition hover:bg-white/[0.12] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
              aria-label={
                sequentialViewingEnabled
                  ? 'Playback speed locked to 1x for sequential viewing'
                  : 'Playback speed'
              }
              aria-expanded={speedMenuOpen}
              title={
                sequentialViewingEnabled
                  ? 'Sequential viewing locks playback speed to 1x'
                  : 'Playback speed'
              }
            >
              <Settings size={19} />
            </button>

            {speedMenuOpen && (
              <div className="absolute bottom-full right-0 z-[80] mb-2 w-36 overflow-hidden rounded-xl border border-[#EBEBEB] bg-white p-1 text-xs font-semibold text-[#101010] shadow-xl">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      mediaEngine.setPlaybackRate(rate);
                      setSpeedMenuOpen(false);
                    }}
                    className={`w-full rounded-lg px-3 py-2 text-left transition ${mediaEngine.state.playbackRate === rate
                      ? 'bg-[#fc7303] text-white'
                      : 'hover:bg-[#F5F5F5]'
                      }`}
                  >
                    {rate === 1 ? 'Normal (1x)' : `${rate}x`}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSpeedMenuOpen(false);
              void fullscreen.toggleFullscreen();
            }}
            disabled={fullscreen.state.transitionPending}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition disabled:cursor-wait disabled:opacity-50 ${fullscreen.state.isFullscreen
              ? 'text-white/85 hover:bg-white/10 hover:text-white'
              : 'border border-white/10 bg-white/8 text-white/80 hover:bg-white/16 hover:text-white'
              }`}
            aria-label={
              fullscreen.state.isFullscreen
                ? 'Exit fullscreen'
                : 'Enter fullscreen'
            }
            aria-pressed={fullscreen.state.isFullscreen}
            title={
              fullscreen.state.isFullscreen
                ? 'Exit fullscreen'
                : 'Enter fullscreen'
            }
          >
            {fullscreen.state.isFullscreen ? (
              <><Minimize2 size={19} /><span className="hidden text-[10px] font-bold sm:inline">Exit</span></>
            ) : (
              <Maximize2 size={19} />
            )}
          </button>
        </div>
      </div>
        </>
      )}

      {mode === 'learner' && interactionEngine.branchStatus && <p role="status" className="border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{interactionEngine.branchStatus}</p>}
      {/* Useful runtime status while integrating V2. Remove this after the
          workspace migration is verified. */}
      {!fullscreen.state.isFullscreen && mode === 'learner' && interactionEngine.queuedInteractionIds.length > 0 && (
        <div className="border-t border-[#F0F0F0] px-4 py-2 text-[11px] text-[#8C93A0]">
          {interactionEngine.queuedInteractionIds.length} interaction
          {interactionEngine.queuedInteractionIds.length === 1 ? '' : 's'} queued
        </div>
      )}
      {!fullscreen.state.isFullscreen && fullscreenOverlay}
      {fullscreen.state.isFullscreen && !controlsVisible && (
        <div
          data-player-controls-wake-surface="true"
          aria-hidden="true"
          className="absolute inset-0 z-[29] touch-manipulation"
          onPointerMove={revealControls}
          onPointerDown={(event) => {
            // The first tap should wake the controls rather than accidentally
            // toggling playback underneath them on a phone or tablet.
            event.preventDefault();
            event.stopPropagation();
            revealControls();
          }}
          onTouchStart={(event) => {
            event.stopPropagation();
            revealControls();
          }}
        />
      )}
    </section>
  );
});
