import React, { useEffect, useRef, useState } from 'react';
import { parseYouTubeUrl } from '../../../../../../../packages/domain/src/shared/helpers';
import type { VideoAspectRatio, AnyInteraction, TranscriptSegment } from '../../../../../../../packages/domain/src/project/types';
import { AlertCircle } from 'lucide-react';

interface VideoPlayerProps {
  url: string;
  videoType: 'direct' | 'youtube';
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onTimeUpdate: (currentTime: number) => void;
  onDurationChange: (duration: number) => void;
  onEnded: () => void;
  currentTime: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  aspectRatio?: VideoAspectRatio;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  children?: React.ReactNode;
  mode: 'editor' | 'learner';
  interactions?: AnyInteraction[];
  onSeekTo?: (time: number) => void;
  subtitlesEnabled?: boolean;
  transcript?: TranscriptSegment[];
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  url,
  videoType,
  isPlaying,
  onPlay,
  onPause,
  onTimeUpdate,
  onDurationChange,
  onEnded,
  currentTime,
  volume,
  muted,
  playbackRate,
  aspectRatio = '16:9',
  isFullscreen = false,
  onToggleFullscreen,
  children,
  mode,
  subtitlesEnabled = false,
  transcript = [],
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytTimerRef = useRef<any>(null);

  const youtubeId = parseYouTubeUrl(url);

  // Direct HTML5 Video Sync
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoType !== 'direct') return;

    if (isPlaying) {
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('Autoplay error:', err);
          if (err.name === 'NotAllowedError' && !video.muted) {
            video.muted = true;
            video.play().catch(() => onPause());
          } else {
            onPause();
          }
        });
      }
    } else {
      video.pause();
    }
  }, [isPlaying, videoType, url]);

  // Sync seek time for direct video
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoType !== 'direct') return;

    if (Math.abs(video.currentTime - currentTime) > 0.4) {
      video.currentTime = currentTime;
    }
  }, [currentTime, videoType]);

  // Sync volume, speed for direct video
  useEffect(() => {
    const video = videoRef.current;
    if (!video || videoType !== 'direct') return;

    video.volume = muted ? 0 : volume;
    video.playbackRate = playbackRate;
  }, [volume, muted, playbackRate, videoType]);

  // YouTube IFrame API Handling
  useEffect(() => {
    if (videoType !== 'youtube' || !youtubeId) return;

    let isSubscribed = true;

    if (!(window as any).YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag?.parentNode?.insertBefore(tag, firstScriptTag);
    }

    const initYt = () => {
      if (!isSubscribed || !iframeRef.current) return;

      try {
        ytPlayerRef.current = new (window as any).YT.Player(iframeRef.current, {
          events: {
            onReady: (event: any) => {
              const dur = event.target.getDuration();
              if (dur) onDurationChange(dur);
              event.target.setVolume(muted ? 0 : volume * 100);
            },
            onStateChange: (event: any) => {
              // 1 = playing, 2 = paused, 0 = ended
              if (event.data === 1) onPlay();
              else if (event.data === 2) onPause();
              else if (event.data === 0) onEnded();
            },
            onError: (err: any) => {
              console.error('YouTube player error:', err);
              setVideoError('Unable to load YouTube video. Check if embedding is enabled.');
            },
          },
        });
      } catch (e) {
        console.warn('YouTube init deferred:', e);
      }
    };

    if ((window as any).YT && (window as any).YT.Player) {
      initYt();
    } else {
      (window as any).onYouTubeIframeAPIReady = initYt;
    }

    return () => {
      isSubscribed = false;
      if (ytTimerRef.current) clearInterval(ytTimerRef.current);
    };
  }, [videoType, youtubeId]);

  // Sync YouTube playback state & timer
  useEffect(() => {
    if (videoType !== 'youtube' || !ytPlayerRef.current) return;

    try {
      if (isPlaying) {
        ytPlayerRef.current.playVideo?.();
      } else {
        ytPlayerRef.current.pauseVideo?.();
      }
    } catch {
      // ignore
    }
  }, [isPlaying, videoType]);

  // Timer poll for YouTube current time
  useEffect(() => {
    if (videoType !== 'youtube') return;

    ytTimerRef.current = setInterval(() => {
      if (ytPlayerRef.current?.getCurrentTime && isPlaying) {
        const time = ytPlayerRef.current.getCurrentTime();
        if (typeof time === 'number') {
          onTimeUpdate(time);
        }
      }
    }, 250);

    return () => {
      if (ytTimerRef.current) clearInterval(ytTimerRef.current);
    };
  }, [videoType, isPlaying, onTimeUpdate]);

  // Current Subtitle Segment lookup
  const currentSubtitle = subtitlesEnabled
    ? transcript.find((seg) => currentTime >= seg.startTime && currentTime <= seg.endTime)?.text
    : null;

  // Aspect ratio class calculation
  const getAspectRatioClasses = () => {
    if (isFullscreen) return 'w-full h-full aspect-auto';
    switch (aspectRatio) {
      case '9:16':
        return 'aspect-[9/16] max-w-[340px] sm:max-w-[380px] mx-auto shadow-2xl';
      case '1:1':
        return 'aspect-square max-w-[500px] mx-auto shadow-2xl';
      case '16:9':
      default:
        return 'aspect-video w-full';
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative bg-black rounded-none border border-[#D8DFD6] overflow-hidden select-none flex items-center justify-center ${getAspectRatioClasses()} video-player-container`}
      data-testid="video-player"
    >
      {/* DIRECT HTML5 VIDEO */}
      {videoType === 'direct' && url && (
        <video
          ref={videoRef}
          src={url}
          playsInline
          className="w-full h-full object-contain"
          onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => onDurationChange(e.currentTarget.duration)}
          onEnded={onEnded}
          onError={() => setVideoError('Failed to load direct video file. Please check the URL format.')}
          onClick={() => (isPlaying ? onPause() : onPlay())}
        />
      )}

      {/* YOUTUBE EMBED VIDEO */}
      {videoType === 'youtube' && youtubeId && (
        <div className="w-full h-full pointer-events-auto">
          <iframe
            ref={iframeRef}
            src={`https://www.youtube.com/embed/${youtubeId}?enablejsapi=1&origin=${encodeURIComponent(
              window.location.origin,
            )}&controls=0&modestbranding=1&rel=0&iv_load_policy=3`}
            title="YouTube Player"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      )}

      {/* Error State */}
      {videoError && (
        <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center space-y-3 z-40">
          <AlertCircle size={32} className="text-red-400" />
          <p className="text-xs text-red-300 max-w-sm">{videoError}</p>
          <button
            type="button"
            onClick={() => setVideoError(null)}
            className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold hover:bg-slate-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Subtitle / Closed Caption Strip */}
      {currentSubtitle && (
        <div className="absolute bottom-6 left-6 right-6 text-center pointer-events-none z-20">
          <span className="inline-block px-3 py-1.5 rounded-lg bg-black/80 backdrop-blur-xs text-white text-xs sm:text-sm font-semibold tracking-wide shadow-lg max-w-[85%]">
            {currentSubtitle}
          </span>
        </div>
      )}

      {/* Persistent product watermark. It is intentionally non-interactive so
          it never blocks playback, captions, or interactive checkpoints. */}
      <div
        className="pointer-events-none absolute bottom-4 right-4 z-[25] inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-2.5 py-1.5 text-white/90 shadow-lg backdrop-blur-md sm:bottom-5 sm:right-5"
        aria-label="Powered by VLearn Studio"
      >
        <img src="/vlearn-logo-icon.svg" alt="" className="h-5 w-5 rounded-md" />
        <span className="text-[10px] font-bold tracking-wide sm:text-xs">Powered by VLearn Studio</span>
      </div>

      {/* Interactive Overlays Canvas */}
      <div className="absolute inset-0 pointer-events-none z-30">
        <div className="w-full h-full relative pointer-events-auto">
          {children}
        </div>
      </div>
    </div>
  );
};
