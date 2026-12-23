import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence } from '../../../../domain/src/publishing';
import { COGVERSE_EMBED_PROTOCOL_VERSION, isEmbedToHostMessage, type CogverseEmbedToHostMessage, type EmbedCommandMessage, type EmbedRestoreMessage } from './protocol';

export interface EmbedHostBridgeOptions {
  iframe: HTMLIFrameElement;
  channelId: string;
  embedOrigin: string;
  restoreEvidence?: LearnerRuntimeEvidence;

  onReady?: () => void;
  onProgress?: (progress: {
    currentTime: number;
    furthestWatchedTime: number;
    activePlaybackSeconds?: number;
  }) => void;
  onInteraction?: (attempt: InteractionAttemptEvidence) => void;
  onState?: (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => void;
  onCompleted?: (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => void;
  onError?: (code: string, message: string) => void;
}

export interface EmbedHostBridge {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  restore: (evidence: LearnerRuntimeEvidence) => void;
  dispose: () => void;
}

export function createEmbedHostBridge(
  options: EmbedHostBridgeOptions,
): EmbedHostBridge {
  const {
    iframe,
    channelId,
    embedOrigin,
  } = options;

  const post = (message: unknown) => {
    iframe.contentWindow?.postMessage(message, embedOrigin);
  };

  const command = (payload: EmbedCommandMessage['payload']) => {
    const message: EmbedCommandMessage = {
      source: 'cogverse-interactive-video',
      protocolVersion: COGVERSE_EMBED_PROTOCOL_VERSION,
      channelId,
      type: 'cogverse.host.command',
      payload,
    };

    post(message);
  };

  const restore = (evidence: LearnerRuntimeEvidence) => {
    const message: EmbedRestoreMessage = {
      source: 'cogverse-interactive-video',
      protocolVersion: COGVERSE_EMBED_PROTOCOL_VERSION,
      channelId,
      type: 'cogverse.host.restore',
      payload: { evidence },
    };

    post(message);
  };

  const handleMessage = (event: MessageEvent) => {
    if (event.source !== iframe.contentWindow) return;
    if (event.origin !== embedOrigin) return;
    if (!isEmbedToHostMessage(event.data)) return;
    if (event.data.channelId !== channelId) return;

    const message: CogverseEmbedToHostMessage = event.data;

    switch (message.type) {
      case 'cogverse.embed.ready':
        options.onReady?.();
        if (options.restoreEvidence) {
          restore(options.restoreEvidence);
        }
        return;

      case 'cogverse.embed.progress':
        options.onProgress?.(message.payload);
        return;

      case 'cogverse.embed.interaction':
        options.onInteraction?.(message.payload.attempt);
        return;

      case 'cogverse.embed.state':
        options.onState?.(
          message.payload.evidence,
          message.payload.evaluation,
        );
        return;

      case 'cogverse.embed.completed':
        options.onCompleted?.(
          message.payload.evidence,
          message.payload.evaluation,
        );
        return;

      case 'cogverse.embed.error':
        options.onError?.(
          message.payload.code,
          message.payload.message,
        );
        return;
    }
  };

  window.addEventListener('message', handleMessage);

  return {
    play: () => command({ command: 'play' }),
    pause: () => command({ command: 'pause' }),
    seek: (time) => command({ command: 'seek', time }),
    restore,
    dispose: () => window.removeEventListener('message', handleMessage),
  };
}
