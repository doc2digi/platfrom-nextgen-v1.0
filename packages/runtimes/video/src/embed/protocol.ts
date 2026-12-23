import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence } from '../../../../domain/src/publishing';

export const COGVERSE_EMBED_PROTOCOL_VERSION = '1.0.0' as const;

export type CogverseEmbedProtocolVersion =
  typeof COGVERSE_EMBED_PROTOCOL_VERSION;

export interface EmbedMessageEnvelope<TType extends string, TPayload> {
  source: 'cogverse-interactive-video';
  protocolVersion: CogverseEmbedProtocolVersion;
  channelId: string;
  type: TType;
  payload: TPayload;
}

export type EmbedReadyMessage = EmbedMessageEnvelope<
  'cogverse.embed.ready',
  {
    manifestId: string;
    projectId: string;
  }
>;

export type EmbedStateMessage = EmbedMessageEnvelope<
  'cogverse.embed.state',
  {
    evidence: LearnerRuntimeEvidence;
    evaluation: CompletionEvaluation;
  }
>;

export type EmbedProgressMessage = EmbedMessageEnvelope<
  'cogverse.embed.progress',
  {
    currentTime: number;
    furthestWatchedTime: number;
    activePlaybackSeconds?: number;
  }
>;

export type EmbedInteractionMessage = EmbedMessageEnvelope<
  'cogverse.embed.interaction',
  {
    attempt: InteractionAttemptEvidence;
  }
>;

export type EmbedCompletedMessage = EmbedMessageEnvelope<
  'cogverse.embed.completed',
  {
    evidence: LearnerRuntimeEvidence;
    evaluation: CompletionEvaluation;
  }
>;

export type EmbedErrorMessage = EmbedMessageEnvelope<
  'cogverse.embed.error',
  {
    code: string;
    message: string;
  }
>;

export type EmbedRestoreMessage = EmbedMessageEnvelope<
  'cogverse.host.restore',
  {
    evidence: LearnerRuntimeEvidence;
  }
>;

export type EmbedCommandMessage = EmbedMessageEnvelope<
  'cogverse.host.command',
  | { command: 'play' }
  | { command: 'pause' }
  | { command: 'seek'; time: number }
>;

export type CogverseEmbedToHostMessage =
  | EmbedReadyMessage
  | EmbedStateMessage
  | EmbedProgressMessage
  | EmbedInteractionMessage
  | EmbedCompletedMessage
  | EmbedErrorMessage;

export type CogverseHostToEmbedMessage =
  | EmbedRestoreMessage
  | EmbedCommandMessage;

export function isEmbedToHostMessage(
  value: unknown,
): value is CogverseEmbedToHostMessage {
  if (!value || typeof value !== 'object') return false;

  const candidate = value as Record<string, unknown>;

  return (
    candidate.source === 'cogverse-interactive-video' &&
    candidate.protocolVersion === COGVERSE_EMBED_PROTOCOL_VERSION &&
    typeof candidate.channelId === 'string' &&
    typeof candidate.type === 'string' &&
    candidate.type.startsWith('cogverse.embed.') &&
    'payload' in candidate
  );
}

export function isHostToEmbedMessage(
  value: unknown,
): value is CogverseHostToEmbedMessage {
  if (!value || typeof value !== 'object') return false;

  const candidate = value as Record<string, unknown>;

  return (
    candidate.source === 'cogverse-interactive-video' &&
    candidate.protocolVersion === COGVERSE_EMBED_PROTOCOL_VERSION &&
    typeof candidate.channelId === 'string' &&
    typeof candidate.type === 'string' &&
    candidate.type.startsWith('cogverse.host.') &&
    'payload' in candidate
  );
}
