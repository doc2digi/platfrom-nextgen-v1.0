import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence } from '../../../../domain/src/publishing';
import { COGVERSE_EMBED_PROTOCOL_VERSION, isHostToEmbedMessage, type CogverseHostToEmbedMessage, type EmbedCommandMessage, type EmbedCompletedMessage, type EmbedErrorMessage, type EmbedInteractionMessage, type EmbedProgressMessage, type EmbedReadyMessage, type EmbedRestoreMessage, type EmbedStateMessage } from './protocol';

export interface EmbedRuntimeBridgeOptions {
  channelId: string;
  manifestId: string;
  projectId: string;

  /**
   * Parent origin allowed to receive runtime events. Do not use `*` in
   * production unless the runtime genuinely needs to be embeddable anywhere.
   */
  parentOrigin: string;

  onRestore?: (evidence: LearnerRuntimeEvidence) => void;
  onCommand?: (command: EmbedCommandMessage['payload']) => void;
}

export interface EmbedRuntimeBridge {
  announceReady: () => void;
  reportProgress: (
    progress: EmbedProgressMessage['payload'],
  ) => void;
  reportInteraction: (
    attempt: InteractionAttemptEvidence,
  ) => void;
  reportState: (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => void;
  reportCompleted: (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => void;
  reportError: (code: string, message: string) => void;
  dispose: () => void;
}

function postToParent(message: unknown, targetOrigin: string) {
  if (window.parent === window) return;
  window.parent.postMessage(message, targetOrigin);
}

export function createEmbedRuntimeBridge(
  options: EmbedRuntimeBridgeOptions,
): EmbedRuntimeBridge {
  const {
    channelId,
    manifestId,
    projectId,
    parentOrigin,
  } = options;

  if (!channelId.trim()) {
    throw new Error('Embed channelId is required.');
  }

  if (!parentOrigin.trim()) {
    throw new Error('Embed parentOrigin is required.');
  }

  const envelope = <TType extends string, TPayload>(
    type: TType,
    payload: TPayload,
  ) => ({
    source: 'cogverse-interactive-video' as const,
    protocolVersion: COGVERSE_EMBED_PROTOCOL_VERSION,
    channelId,
    type,
    payload,
  });

  const handleMessage = (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    if (parentOrigin !== '*' && event.origin !== parentOrigin) return;
    if (!isHostToEmbedMessage(event.data)) return;
    if (event.data.channelId !== channelId) return;

    const message: CogverseHostToEmbedMessage = event.data;

    if (message.type === 'cogverse.host.restore') {
      const restore = message as EmbedRestoreMessage;
      options.onRestore?.(restore.payload.evidence);
      return;
    }

    if (message.type === 'cogverse.host.command') {
      options.onCommand?.(message.payload);
    }
  };

  window.addEventListener('message', handleMessage);

  return {
    announceReady() {
      const message: EmbedReadyMessage = envelope(
        'cogverse.embed.ready',
        { manifestId, projectId },
      );
      postToParent(message, parentOrigin);
    },

    reportProgress(progress) {
      const message: EmbedProgressMessage = envelope(
        'cogverse.embed.progress',
        progress,
      );
      postToParent(message, parentOrigin);
    },

    reportInteraction(attempt) {
      const message: EmbedInteractionMessage = envelope(
        'cogverse.embed.interaction',
        { attempt },
      );
      postToParent(message, parentOrigin);
    },

    reportState(evidence, evaluation) {
      const message: EmbedStateMessage = envelope(
        'cogverse.embed.state',
        { evidence, evaluation },
      );
      postToParent(message, parentOrigin);
    },

    reportCompleted(evidence, evaluation) {
      const message: EmbedCompletedMessage = envelope(
        'cogverse.embed.completed',
        { evidence, evaluation },
      );
      postToParent(message, parentOrigin);
    },

    reportError(code, messageText) {
      const message: EmbedErrorMessage = envelope(
        'cogverse.embed.error',
        { code, message: messageText },
      );
      postToParent(message, parentOrigin);
    },

    dispose() {
      window.removeEventListener('message', handleMessage);
    },
  };
}
