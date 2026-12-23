import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { VideoEngineState, VideoPlaybackTick } from './useVideoEngine';

type YouTubePlayerState =
  | -1
  | 0
  | 1
  | 2
  | 3
  | 5;

interface YouTubePlayer {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): YouTubePlayerState;
  getVolume(): number;
  setVolume(volume: number): void;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getAvailablePlaybackRates(): number[];
  getVideoLoadedFraction(): number;
  cueVideoById(videoId: string): void;
}

function hasYouTubePlayerApi(value: unknown): value is YouTubePlayer {
  if (!value || typeof value !== 'object') return false;
  const player = value as Record<string, unknown>;
  return ['getCurrentTime', 'getDuration', 'getVideoLoadedFraction', 'getPlayerState']
    .every((method) => typeof player[method] === 'function');
}

interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data?: number;
}

interface YouTubePlayerOptions {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YouTubePlayerEvent) => void;
    onStateChange?: (event: YouTubePlayerEvent) => void;
    onError?: (event: YouTubePlayerEvent) => void;
    onPlaybackRateChange?: (event: YouTubePlayerEvent) => void;
  };
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: YouTubePlayerOptions,
  ) => YouTubePlayer;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface UseYouTubeEngineOptions {
  videoUrl: string;
  initialVolume?: number;
  initialMuted?: boolean;
  initialPlaybackRate?: number;
  onPlaybackTick?: (tick: VideoPlaybackTick) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onDurationChange?: (duration: number) => void;
  onError?: (message: string) => void;
}

export interface YouTubeEngine {
  containerRef: RefObject<HTMLDivElement | null>;
  state: VideoEngineState;

  currentTimeRef: RefObject<number>;
  durationRef: RefObject<number>;
  seekingRef: RefObject<boolean>;
  playingRef: RefObject<boolean>;

  videoId: string | null;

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

  clearError: () => void;
}

const DEFAULT_VOLUME = 0.8;
const DEFAULT_RATE = 1;
const TICK_INTERVAL_MS = 100;
const SEEK_SETTLE_MS = 180;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeTime(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function getYouTubeErrorMessage(code: number | undefined): string {
  switch (code) {
    case 2:
      return 'The YouTube video ID or URL is invalid.';
    case 5:
      return 'This YouTube video cannot be played in the HTML5 player.';
    case 100:
      return 'This YouTube video is unavailable or has been removed.';
    case 101:
    case 150:
      return 'The video owner has disabled playback on embedded players.';
    default:
      return 'Unable to play this YouTube video.';
  }
}

/**
 * Supports the common YouTube URL shapes:
 * - https://www.youtube.com/watch?v=VIDEO_ID
 * - https://youtu.be/VIDEO_ID
 * - https://www.youtube.com/embed/VIDEO_ID
 * - https://www.youtube.com/shorts/VIDEO_ID
 * - https://www.youtube.com/live/VIDEO_ID
 * - a raw 11-character YouTube video ID
 */
export function extractYouTubeVideoId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  if (/^[A-Za-z0-9_-]{11}$/.test(value)) {
    return value;
  }

  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const watchId = url.searchParams.get('v');
      if (watchId && /^[A-Za-z0-9_-]{11}$/.test(watchId)) {
        return watchId;
      }

      const parts = url.pathname.split('/').filter(Boolean);
      const markerIndex = parts.findIndex((part) =>
        ['embed', 'shorts', 'live', 'v'].includes(part),
      );

      if (markerIndex >= 0) {
        const id = parts[markerIndex + 1];
        return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

let iframeApiPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (iframeApiPromise) {
    return iframeApiPromise;
  }

  iframeApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;

    const timeout = window.setTimeout(() => {
      reject(new Error('Timed out while loading the YouTube player API.'));
    }, 15000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      previousReady?.();

      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube player API loaded incorrectly.'));
      }
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-vlearn-youtube-api="true"]',
    );

    if (!existing) {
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

  return iframeApiPromise;
}

export function useYouTubeEngine(
  options: UseYouTubeEngineOptions,
): YouTubeEngine {
  const {
    videoUrl,
    initialVolume = DEFAULT_VOLUME,
    initialMuted = false,
    initialPlaybackRate = DEFAULT_RATE,
  } = options;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const callbacksRef = useRef(options);

  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const seekingRef = useRef(false);
  const playingRef = useRef(false);
  const previousTickTimeRef = useRef(0);
  const seekTimerRef = useRef<number | null>(null);

  const videoId = extractYouTubeVideoId(videoUrl);

  useEffect(() => {
    callbacksRef.current = options;
  }, [options]);

  const [state, setState] = useState<VideoEngineState>({
    currentTime: 0,
    duration: 0,
    playing: false,
    paused: true,
    ended: false,
    seeking: false,
    waiting: false,
    ready: false,
    muted: initialMuted,
    volume: clamp(initialVolume, 0, 1),
    playbackRate: initialPlaybackRate,
    bufferedEnd: 0,
    error: null,
  });

  const clearError = useCallback(() => {
    setState((previous) => ({ ...previous, error: null }));
  }, []);

  const reportError = useCallback((message: string) => {
    setState((previous) => ({
      ...previous,
      error: message,
      waiting: false,
    }));
    callbacksRef.current.onError?.(message);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    playerRef.current?.destroy();
    playerRef.current = null;

    currentTimeRef.current = 0;
    durationRef.current = 0;
    previousTickTimeRef.current = 0;
    playingRef.current = false;
    seekingRef.current = false;

    if (!videoId) {
      reportError('Enter a valid YouTube video URL.');
      return;
    }

    let disposed = false;

    // The IFrame API replaces the element passed to YT.Player. Keep our React
    // ref on a stable wrapper and let YouTube replace only this disposable host.
    container.replaceChildren();
    const host = document.createElement('div');
    host.style.width = '100%';
    host.style.height = '100%';
    container.appendChild(host);

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (disposed || !containerRef.current) return;

        playerRef.current = new YT.Player(host, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            // YouTube's own controls must stay enabled, especially on mobile.
            // They provide the required native YouTube playback UI and policy
            // actions (including the YouTube menu and fullscreen behavior).
            controls: 1,
            playsinline: 1,
            rel: 0,
            fs: 1,
            disablekb: 0,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (disposed) return;

              const player = event.target;
              // The iframe API can briefly expose a partial player object
              // while another YouTube iframe is being replaced. Do not mark
              // the engine ready until the time APIs are actually available.
              if (!hasYouTubePlayerApi(player)) {
                reportError('The YouTube player is still initializing. Please try again.');
                return;
              }
              const duration = normalizeTime(player.getDuration());
              const volume = clamp(initialVolume, 0, 1);

              player.setVolume(Math.round(volume * 100));
              if (initialMuted) player.mute();
              else player.unMute();

              try {
                player.setPlaybackRate(initialPlaybackRate);
              } catch {
                // YouTube may not expose every rate for every video.
              }

              durationRef.current = duration;

              setState((previous) => ({
                ...previous,
                duration,
                ready: true,
                waiting: false,
                muted: player.isMuted(),
                volume: player.getVolume() / 100,
                playbackRate: player.getPlaybackRate() || DEFAULT_RATE,
                error: null,
              }));

              callbacksRef.current.onDurationChange?.(duration);
            },

            onStateChange: (event) => {
              if (disposed) return;

              const playerState = event.data;
              const YTState = window.YT?.PlayerState;

              if (!YTState) return;

              if (playerState === YTState.PLAYING) {
                playingRef.current = true;
                setState((previous) => ({
                  ...previous,
                  playing: true,
                  paused: false,
                  ended: false,
                  waiting: false,
                  ready: true,
                }));
                callbacksRef.current.onPlay?.();
                return;
              }

              if (playerState === YTState.PAUSED) {
                playingRef.current = false;
                setState((previous) => ({
                  ...previous,
                  playing: false,
                  paused: true,
                  waiting: false,
                }));
                callbacksRef.current.onPause?.();
                return;
              }

              if (playerState === YTState.BUFFERING) {
                setState((previous) => ({
                  ...previous,
                  waiting: true,
                }));
                return;
              }

              if (playerState === YTState.ENDED) {
                playingRef.current = false;
                const endTime = durationRef.current;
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
              }
            },

            onPlaybackRateChange: () => {
              const player = playerRef.current;
              if (!player) return;

              setState((previous) => ({
                ...previous,
                playbackRate: player.getPlaybackRate() || DEFAULT_RATE,
              }));
            },

            onError: (event) => {
              reportError(getYouTubeErrorMessage(event.data));
            },
          },
        });
      })
      .catch((error: unknown) => {
        if (disposed) return;
        reportError(
          error instanceof Error
            ? error.message
            : 'Unable to initialize the YouTube player.',
        );
      });

    return () => {
      disposed = true;

      if (seekTimerRef.current !== null) {
        window.clearTimeout(seekTimerRef.current);
        seekTimerRef.current = null;
      }

      playerRef.current?.destroy();
      playerRef.current = null;

      try {
        container.replaceChildren();
      } catch {
        // The wrapper may already have been removed by React.
      }
    };
  }, [
    initialMuted,
    initialPlaybackRate,
    initialVolume,
    reportError,
    videoId,
  ]);

  /**
   * The IFrame API does not provide frame callbacks. Polling at 100ms is enough
   * because useInteractionEngine detects timestamp crossings rather than exact
   * equality.
   */
  useEffect(() => {
    const interval = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !state.ready || !hasYouTubePlayerApi(player)) return;

      const currentTime = normalizeTime(player.getCurrentTime());
      const duration =
        normalizeTime(player.getDuration()) || durationRef.current;
      const previousTime = previousTickTimeRef.current;
      const loadedFraction = clamp(player.getVideoLoadedFraction(), 0, 1);

      currentTimeRef.current = currentTime;
      durationRef.current = duration;

      setState((previous) => ({
        ...previous,
        currentTime,
        duration,
        bufferedEnd: duration * loadedFraction,
        muted: player.isMuted(),
        volume: clamp(player.getVolume() / 100, 0, 1),
      }));

      if (!seekingRef.current) {
        callbacksRef.current.onPlaybackTick?.({
          currentTime,
          previousTime,
          duration,
          source: 'timeupdate',
          seeking: false,
          playing: playingRef.current,
        });
      }

      previousTickTimeRef.current = currentTime;
    }, TICK_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
    };
  }, [state.ready]);

  const play = useCallback(async (): Promise<boolean> => {
    const player = playerRef.current;
    if (!player) return false;

    try {
      player.playVideo();
      return true;
    } catch (error) {
      reportError(
        error instanceof Error
          ? error.message
          : 'Unable to start YouTube playback.',
      );
      return false;
    }
  }, [reportError]);

  const pause = useCallback(() => {
    playerRef.current?.pauseVideo();
  }, []);

  const togglePlay = useCallback(async (): Promise<boolean> => {
    if (playingRef.current) {
      pause();
      return true;
    }

    return play();
  }, [pause, play]);

  const seek = useCallback((requestedTime: number): number => {
    const player = playerRef.current;
    const duration = durationRef.current;
    const safeTime =
      duration > 0
        ? clamp(normalizeTime(requestedTime), 0, duration)
        : normalizeTime(requestedTime);

    currentTimeRef.current = safeTime;
    previousTickTimeRef.current = safeTime;
    seekingRef.current = true;

    setState((previous) => ({
      ...previous,
      currentTime: safeTime,
      seeking: true,
      ended: false,
    }));

    player?.seekTo(safeTime, true);

    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current);
    }

    seekTimerRef.current = window.setTimeout(() => {
      seekingRef.current = false;

      const actualTime = normalizeTime(
        playerRef.current?.getCurrentTime() ?? safeTime,
      );

      currentTimeRef.current = actualTime;
      previousTickTimeRef.current = actualTime;

      setState((previous) => ({
        ...previous,
        currentTime: actualTime,
        seeking: false,
      }));

      callbacksRef.current.onPlaybackTick?.({
        currentTime: actualTime,
        previousTime: actualTime,
        duration: durationRef.current,
        source: 'seeked',
        seeking: false,
        playing: playingRef.current,
      });
    }, SEEK_SETTLE_MS);

    return safeTime;
  }, []);

  const seekBy = useCallback(
    (deltaSeconds: number): number =>
      seek(currentTimeRef.current + deltaSeconds),
    [seek],
  );

  const restart = useCallback(async (): Promise<boolean> => {
    seek(0);
    return play();
  }, [play, seek]);

  const setVolume = useCallback((requestedVolume: number) => {
    const volume = clamp(requestedVolume, 0, 1);
    const player = playerRef.current;

    if (player) {
      player.setVolume(Math.round(volume * 100));
      if (volume > 0 && player.isMuted()) {
        player.unMute();
      }
    }

    setState((previous) => ({
      ...previous,
      volume,
      muted: volume > 0 ? false : previous.muted,
    }));
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    const player = playerRef.current;

    if (player) {
      if (muted) player.mute();
      else player.unMute();
    }

    setState((previous) => ({
      ...previous,
      muted,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(!state.muted);
  }, [setMuted, state.muted]);

  const setPlaybackRate = useCallback((rate: number) => {
    const safeRate = clamp(rate, 0.25, 2);
    const player = playerRef.current;

    if (player) {
      const available = player.getAvailablePlaybackRates?.() ?? [];
      const target =
        available.length === 0 || available.includes(safeRate)
          ? safeRate
          : available.reduce((closest, candidate) =>
              Math.abs(candidate - safeRate) <
              Math.abs(closest - safeRate)
                ? candidate
                : closest,
            );

      player.setPlaybackRate(target);
    }

    setState((previous) => ({
      ...previous,
      playbackRate: player?.getPlaybackRate() || safeRate,
    }));
  }, []);

  return {
    containerRef,
    state,
    currentTimeRef,
    durationRef,
    seekingRef,
    playingRef,
    videoId,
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

export default useYouTubeEngine;
