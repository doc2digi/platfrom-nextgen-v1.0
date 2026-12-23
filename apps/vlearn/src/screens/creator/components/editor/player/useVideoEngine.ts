import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/**
 * Low-level playback tick emitted by the video engine.
 *
 * `frame` is preferred because requestVideoFrameCallback is synchronized with
 * decoded video frames. `timeupdate` is the browser fallback. `seeked` lets
 * higher-level systems (such as the interaction engine) reset their crossing
 * cursor after a seek without accidentally triggering every skipped marker.
 */
export type VideoPlaybackTickSource = 'frame' | 'timeupdate' | 'seeked';

export interface VideoPlaybackTick {
  currentTime: number;
  previousTime: number;
  duration: number;
  source: VideoPlaybackTickSource;
  seeking: boolean;
  playing: boolean;
}

export interface VideoEngineState {
  currentTime: number;
  duration: number;
  playing: boolean;
  paused: boolean;
  ended: boolean;
  seeking: boolean;
  waiting: boolean;
  ready: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  bufferedEnd: number;
  error: string | null;
}

export interface UseVideoEngineOptions {
  initialTime?: number;
  initialVolume?: number;
  initialMuted?: boolean;
  initialPlaybackRate?: number;

  /**
   * Called for precise playback progress. This is intentionally separate from
   * React state so an interaction engine can inspect every decoded frame
   * without forcing the whole workspace to render at video-frame frequency.
   */
  onPlaybackTick?: (tick: VideoPlaybackTick) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onDurationChange?: (duration: number) => void;
  onError?: (message: string) => void;
}

export interface VideoEngine {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: VideoEngineState;

  /** Always-current values for timing-sensitive code. */
  currentTimeRef: RefObject<number>;
  durationRef:    RefObject<number>;
  seekingRef:     RefObject<boolean>;
  playingRef:     RefObject<boolean>;

  play: () => Promise<boolean>;
  pause: () => void;
  togglePlay: () => Promise<boolean>;
  seek: (time: number) => number;
  seekBy: (deltaSeconds: number) => number;
  restart: () => Promise<boolean>;

  setVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  setPlaybackRate: (rate: number) => void;

  /** Clears only the engine error state. */
  clearError: () => void;
}

const DEFAULT_VOLUME = 0.8;
const DEFAULT_RATE = 1;
const REACT_TIME_UPDATE_INTERVAL_MS = 50;
const TIME_EPSILON_SECONDS = 0.001;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeTime(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function normalizeDuration(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function normalizeVolume(value: number): number {
  return Number.isFinite(value) ? clamp(value, 0, 1) : DEFAULT_VOLUME;
}

function normalizePlaybackRate(value: number): number {
  // HTMLMediaElement accepts a wider range in some browsers, but keeping this
  // bounded avoids surprising behavior and matches the UI rates used by VLearn.
  return Number.isFinite(value) ? clamp(value, 0.25, 4) : DEFAULT_RATE;
}

function getBufferedEnd(video: HTMLVideoElement): number {
  try {
    if (video.buffered.length === 0) return 0;
    return video.buffered.end(video.buffered.length - 1);
  } catch {
    return 0;
  }
}

function getMediaErrorMessage(video: HTMLVideoElement): string {
  const mediaError = video.error;

  if (!mediaError) return 'Unable to play this video.';

  switch (mediaError.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return 'Video loading was aborted.';
    case MediaError.MEDIA_ERR_NETWORK:
      return 'A network error interrupted video loading.';
    case MediaError.MEDIA_ERR_DECODE:
      return 'The browser could not decode this video.';
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return 'This video source or format is not supported by the browser.';
    default:
      return 'Unable to play this video.';
  }
}

/**
 * Event-driven HTML5 video engine.
 *
 * Important design rule:
 * The HTMLVideoElement is the playback source of truth. React mirrors its
 * state; React does not continuously command the element from an `isPlaying`
 * state variable. This prevents the player and UI from drifting apart.
 */
export function useVideoEngine(options: UseVideoEngineOptions = {}): VideoEngine {
  const {
    initialTime = 0,
    initialVolume = DEFAULT_VOLUME,
    initialMuted = false,
    initialPlaybackRate = DEFAULT_RATE,
  } = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Keep callbacks in refs so event listeners and frame callbacks do not need
  // to be torn down/re-created whenever a parent renders with new callbacks.
  const callbacksRef = useRef(options);
  useEffect(() => {
    callbacksRef.current = options;
  }, [options]);

  const normalizedInitialTime = normalizeTime(initialTime);
  const normalizedInitialVolume = normalizeVolume(initialVolume);
  const normalizedInitialRate = normalizePlaybackRate(initialPlaybackRate);

  const currentTimeRef = useRef(normalizedInitialTime);
  const durationRef = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const seekingRef = useRef(false);
  const playingRef = useRef(false);

  // Used only by the precise playback tick stream.
  const previousTickTimeRef = useRef(normalizedInitialTime);

  // Throttle currentTime state updates so requestVideoFrameCallback can run at
  // video-frame frequency without re-rendering the full React workspace at
  // 30/60 fps. Timing-sensitive interaction detection should use onPlaybackTick.
  const lastReactTimeUpdateRef = useRef(0);

  const [state, setState] = useState<VideoEngineState>({
    currentTime: normalizedInitialTime,
    duration: 0,
    playing: false,
    paused: true,
    ended: false,
    seeking: false,
    waiting: false,
    ready: false,
    muted: initialMuted,
    volume: normalizedInitialVolume,
    playbackRate: normalizedInitialRate,
    bufferedEnd: 0,
    error: null,
  });

  const publishReactTime = useCallback((time: number, force = false) => {
    const now = performance.now();

    if (!force && now - lastReactTimeUpdateRef.current < REACT_TIME_UPDATE_INTERVAL_MS) {
      return;
    }

    lastReactTimeUpdateRef.current = now;
    setState((previous) => {
      if (Math.abs(previous.currentTime - time) < TIME_EPSILON_SECONDS) {
        return previous;
      }
      return { ...previous, currentTime: time };
    });
  }, []);

  const emitPlaybackTick = useCallback(
    (currentTime: number, source: VideoPlaybackTickSource) => {
      const video = videoRef.current;
      const safeCurrentTime = normalizeTime(currentTime);
      const previousTime = previousTickTimeRef.current;

      currentTimeRef.current = safeCurrentTime;

      callbacksRef.current.onPlaybackTick?.({
        currentTime: safeCurrentTime,
        previousTime,
        duration: durationRef.current,
        source,
        seeking: seekingRef.current,
        playing: playingRef.current,
      });

      previousTickTimeRef.current = safeCurrentTime;

      // Seek completion should always update the visible clock immediately.
      publishReactTime(safeCurrentTime, source === 'seeked');

      // Keep buffered state inexpensive but reasonably fresh.
      if (video && source !== 'frame') {
        const bufferedEnd = getBufferedEnd(video);
        setState((previous) =>
          Math.abs(previous.bufferedEnd - bufferedEnd) < TIME_EPSILON_SECONDS
            ? previous
            : { ...previous, bufferedEnd },
        );
      }
    },
    [publishReactTime],
  );

  /**
   * Attach all media listeners exactly once for the mounted video element.
   */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Apply initial user preferences to the real media element.
    video.volume = normalizedInitialVolume;
    video.muted = initialMuted;
    video.playbackRate = normalizedInitialRate;

    const onLoadedMetadata = () => {
      const duration = normalizeDuration(video.duration);
      durationRef.current = duration;

      // Only seek after metadata exists; some browsers reject/ignore a currentTime
      // assignment before they know the media timeline.
      const requestedTime = pendingSeek.current ?? normalizedInitialTime;
      pendingSeek.current = null;
      const desiredInitialTime = duration > 0
        ? clamp(requestedTime, 0, duration)
        : requestedTime;

      if (desiredInitialTime > 0 && Math.abs(video.currentTime - desiredInitialTime) > TIME_EPSILON_SECONDS) {
        try {
          video.currentTime = desiredInitialTime;
        } catch {
          // Some streaming sources are not seekable immediately. loadeddata or a
          // later explicit seek can still place the player correctly.
        }
      }

      const actualTime = normalizeTime(video.currentTime);
      currentTimeRef.current = actualTime;
      previousTickTimeRef.current = actualTime;

      setState((previous) => ({
        ...previous,
        currentTime: actualTime,
        duration,
        ready: video.readyState >= HTMLMediaElement.HAVE_METADATA,
        ended: false,
        error: null,
        bufferedEnd: getBufferedEnd(video),
      }));

      callbacksRef.current.onDurationChange?.(duration);
    };

    const onDurationChange = () => {
      const duration = normalizeDuration(video.duration);
      durationRef.current = duration;
      setState((previous) =>
        previous.duration === duration ? previous : { ...previous, duration },
      );
      callbacksRef.current.onDurationChange?.(duration);
    };

    const onLoadedData = () => {
      setState((previous) => ({
        ...previous,
        ready: true,
        waiting: false,
        bufferedEnd: getBufferedEnd(video),
        error: null,
      }));
    };

    const onCanPlay = () => {
      setState((previous) => ({ ...previous, ready: true, waiting: false }));
    };

    const onPlay = () => {
      playingRef.current = true;
      setState((previous) => ({
        ...previous,
        playing: true,
        paused: false,
        ended: false,
        waiting: false,
      }));
      callbacksRef.current.onPlay?.();
    };

    const onPause = () => {
      playingRef.current = false;
      setState((previous) => ({
        ...previous,
        playing: false,
        paused: true,
      }));
      callbacksRef.current.onPause?.();
    };

    const onEnded = () => {
      playingRef.current = false;
      const endTime = normalizeTime(video.currentTime);
      currentTimeRef.current = endTime;
      previousTickTimeRef.current = endTime;

      setState((previous) => ({
        ...previous,
        currentTime: endTime,
        playing: false,
        paused: true,
        ended: true,
        waiting: false,
      }));

      callbacksRef.current.onEnded?.();
    };

    const onSeeking = () => {
      seekingRef.current = true;
      setState((previous) => ({ ...previous, seeking: true }));
    };

    const onSeeked = () => {
      const time = normalizeTime(video.currentTime);
      seekingRef.current = false;

      // This reset is deliberate: after a seek, the next normal playback tick
      // starts at the seek destination rather than appearing to cross all
      // interactions between the old position and the destination.
      previousTickTimeRef.current = time;
      currentTimeRef.current = time;

      setState((previous) => ({
        ...previous,
        currentTime: time,
        seeking: false,
        ended: false,
      }));

      callbacksRef.current.onPlaybackTick?.({
        currentTime: time,
        previousTime: time,
        duration: durationRef.current,
        source: 'seeked',
        seeking: false,
        playing: playingRef.current,
      });
    };

    const onWaiting = () => {
      setState((previous) => ({ ...previous, waiting: true }));
    };

    const onPlaying = () => {
      setState((previous) => ({ ...previous, waiting: false, ready: true }));
    };

    const onTimeUpdate = () => {
      // Do not produce two competing tick streams. Modern browsers use the
      // frame callback below for precise interaction timing. Older browsers
      // fall back to timeupdate.
      const frameCapableVideo = video as HTMLVideoElement & {
        requestVideoFrameCallback?: unknown;
      };

      if (typeof frameCapableVideo.requestVideoFrameCallback === 'function') {
        currentTimeRef.current = normalizeTime(video.currentTime);
        publishReactTime(currentTimeRef.current);
        return;
      }

      emitPlaybackTick(video.currentTime, 'timeupdate');
    };

    const onVolumeChange = () => {
      setState((previous) => ({
        ...previous,
        volume: video.volume,
        muted: video.muted,
      }));
    };

    const onRateChange = () => {
      setState((previous) => ({ ...previous, playbackRate: video.playbackRate }));
    };

    const onProgress = () => {
      const bufferedEnd = getBufferedEnd(video);
      setState((previous) => ({ ...previous, bufferedEnd }));
    };

    const onError = () => {
      const message = getMediaErrorMessage(video);
      playingRef.current = false;
      setState((previous) => ({
        ...previous,
        playing: false,
        paused: true,
        waiting: false,
        error: message,
      }));
      callbacksRef.current.onError?.(message);
    };

    const onEmptied = () => {
      currentTimeRef.current = 0;
      durationRef.current = 0;
      previousTickTimeRef.current = 0;
      seekingRef.current = false;
      playingRef.current = false;

      setState((previous) => ({
        ...previous,
        currentTime: 0,
        duration: 0,
        playing: false,
        paused: true,
        ended: false,
        seeking: false,
        waiting: false,
        ready: false,
        bufferedEnd: 0,
        error: null,
      }));
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('loadeddata', onLoadedData);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('volumechange', onVolumeChange);
    video.addEventListener('ratechange', onRateChange);
    video.addEventListener('progress', onProgress);
    video.addEventListener('error', onError);
    video.addEventListener('emptied', onEmptied);

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('loadeddata', onLoadedData);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('volumechange', onVolumeChange);
      video.removeEventListener('ratechange', onRateChange);
      video.removeEventListener('progress', onProgress);
      video.removeEventListener('error', onError);
      video.removeEventListener('emptied', onEmptied);
    };
  }, [
    emitPlaybackTick,
    publishReactTime,
    initialMuted,
    normalizedInitialRate,
    normalizedInitialTime,
    normalizedInitialVolume,
  ]);

  /**
   * High-precision media-time stream for interaction checkpoints.
   *
   * We do not rely solely on `timeupdate`: browsers may emit it only a few
   * times per second, which is exactly how timestamp interactions can be
   * skipped. The interaction engine will consume these frame ticks and detect
   * timestamp crossings (`previousTime < marker <= currentTime`).
   */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    type FrameMetadata = { mediaTime: number };
    type FrameCallback = (now: number, metadata: FrameMetadata) => void;
    type VideoWithFrameCallback = HTMLVideoElement & {
      requestVideoFrameCallback?: (callback: FrameCallback) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    };

    const frameVideo = video as VideoWithFrameCallback;
    if (!frameVideo.requestVideoFrameCallback) return;

    let cancelled = false;
    let callbackId: number | null = null;

    const onFrame: FrameCallback = (_now, metadata) => {
      if (cancelled) return;

      // Do not advance interaction crossing state during an active seek.
      if (!seekingRef.current) {
        emitPlaybackTick(metadata.mediaTime, 'frame');
      }

      callbackId = frameVideo.requestVideoFrameCallback?.(onFrame) ?? null;
    };

    callbackId = frameVideo.requestVideoFrameCallback(onFrame);

    return () => {
      cancelled = true;
      if (callbackId !== null) {
        frameVideo.cancelVideoFrameCallback?.(callbackId);
      }
    };
  }, [emitPlaybackTick]);

  const play = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    if (!video) return false;

    try {
      await video.play();
      return true;
    } catch (error) {
      // Do not silently mute and retry. Mutating learner audio preferences to
      // work around autoplay policy is surprising. A genuine user click should
      // normally satisfy autoplay requirements; otherwise the UI can show the
      // returned error and let the learner retry.
      const message =
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Playback was blocked by the browser. Tap play again to start the video.'
          : error instanceof Error
            ? error.message
            : 'Unable to start video playback.';

      setState((previous) => ({ ...previous, error: message }));
      callbacksRef.current.onError?.(message);
      return false;
    }
  }, []);

  const pause = useCallback(() => {
    videoRef.current?.pause();
  }, []);

  const togglePlay = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    if (!video) return false;

    if (video.paused || video.ended) {
      // If playback ended, native media behavior differs by browser. Explicitly
      // restart from zero before replaying.
      if (video.ended) {
        video.currentTime = 0;
        currentTimeRef.current = 0;
        previousTickTimeRef.current = 0;
      }
      return play();
    }

    video.pause();
    return true;
  }, [play]);

  const seek = useCallback((requestedTime: number): number => {
    const video = videoRef.current;
    const duration = durationRef.current;

    const safeRequestedTime = normalizeTime(requestedTime);
    const safeTime = duration > 0
      ? clamp(safeRequestedTime, 0, duration)
      : safeRequestedTime;

    if (!duration) pendingSeek.current = safeTime;
    currentTimeRef.current = safeTime;

    // Reset now, before the browser emits seek events, so any frame callback
    // delivered in the same task cannot interpret the seek as normal playback.
    previousTickTimeRef.current = safeTime;

    setState((previous) => ({
      ...previous,
      currentTime: safeTime,
      ended: duration > 0 && safeTime >= duration,
    }));

    if (video && Math.abs(video.currentTime - safeTime) > TIME_EPSILON_SECONDS) {
      try {
        video.currentTime = safeTime;
      } catch {
        // Keep UI state coherent. The media error/seekable state can be surfaced
        // separately if a stream temporarily rejects this seek.
      }
    }

    return safeTime;
  }, []);

  const seekBy = useCallback(
    (deltaSeconds: number): number => {
      const delta = Number.isFinite(deltaSeconds) ? deltaSeconds : 0;
      return seek(currentTimeRef.current + delta);
    },
    [seek],
  );

  const restart = useCallback(async (): Promise<boolean> => {
    seek(0);
    return play();
  }, [play, seek]);

  const setVolume = useCallback((requestedVolume: number) => {
    const video = videoRef.current;
    const safeVolume = normalizeVolume(requestedVolume);

    if (video) {
      video.volume = safeVolume;

      // Common player UX: explicitly raising volume above zero also unmutes.
      if (safeVolume > 0 && video.muted) {
        video.muted = false;
      }
      return;
    }

    setState((previous) => ({
      ...previous,
      volume: safeVolume,
      muted: safeVolume > 0 ? false : previous.muted,
    }));
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    const video = videoRef.current;
    if (video) {
      video.muted = muted;
      return;
    }
    setState((previous) => ({ ...previous, muted }));
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = !video.muted;
      return;
    }
    setState((previous) => ({ ...previous, muted: !previous.muted }));
  }, []);

  const setPlaybackRate = useCallback((requestedRate: number) => {
    const safeRate = normalizePlaybackRate(requestedRate);
    const video = videoRef.current;

    if (video) {
      video.playbackRate = safeRate;
      return;
    }

    setState((previous) => ({ ...previous, playbackRate: safeRate }));
  }, []);

  const clearError = useCallback(() => {
    setState((previous) =>
      previous.error === null ? previous : { ...previous, error: null },
    );
  }, []);

  return {
    videoRef,
    state,
    currentTimeRef,
    durationRef,
    seekingRef,
    playingRef,
    play,
    pause,
    togglePlay,
    seek,
    seekBy,
    restart,
    setVolume,
    setMuted,
    toggleMute,
    setPlaybackRate,
    clearError,
  };
}
