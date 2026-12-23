import { forwardRef } from 'react';
import type { InteractiveVideoPlayerHandle, InteractiveVideoPlayerProps } from './InteractiveVideoPlayer';
import { InteractiveVideoPlayer as LegacyInteractiveVideoPlayer } from './InteractiveVideoPlayer';
import { extractYouTubeVideoId } from './useYouTubeEngine';
import { CompliantYouTubePlayer } from './CompliantYouTubePlayer';

export type {
  InteractiveVideoPlayerHandle,
  InteractiveVideoPlayerProps,
  InteractiveVideoPlayerMode,
  InteractiveVideoProgress,
} from './InteractiveVideoPlayer';

/**
 * Keeps the established HTML5/direct-video player unchanged while routing
 * YouTube projects through the compliance-focused player.
 */
export const InteractiveVideoPlayer = forwardRef<
  InteractiveVideoPlayerHandle,
  InteractiveVideoPlayerProps
>(function VideoPlayer(props, ref) {
  if ((props.project.videoType === 'youtube' || Boolean(extractYouTubeVideoId(props.project.videoUrl))) && props.mode === 'learner') {
    return <CompliantYouTubePlayer {...props} ref={ref} />;
  }

  return <LegacyInteractiveVideoPlayer {...props} ref={ref} />;
});

export default InteractiveVideoPlayer;
