import { useEffect, useRef } from 'react';
import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence } from '../../../../domain/src/publishing';
import { createEmbedRuntimeBridge, type EmbedRuntimeBridge } from './runtimeBridge';
import type { EmbedCommandMessage } from './protocol';

export interface UseEmbedRuntimeBridgeOptions {
  enabled?: boolean;
  /** Wait for host resume state before emitting progress and scores. */
  reportingEnabled?: boolean;
  manifestId: string;
  projectId: string;
  evidence: LearnerRuntimeEvidence;
  evaluation: CompletionEvaluation;

  channelId?: string | null;
  parentOrigin?: string | null;

  onRestore?: (evidence: LearnerRuntimeEvidence) => void;
  onCommand?: (command: EmbedCommandMessage['payload']) => void;
}

export interface EmbedRuntimeReporter {
  reportInteraction: (attempt: InteractionAttemptEvidence) => void;
  reportCompleted: () => void;
  reportError: (code: string, message: string) => void;
}

/**
 * React integration for the hosted `/embed/:deploymentId` page.
 *
 * channelId and parentOrigin may be passed explicitly or read from the page
 * query string. The SCORM launch wrapper writes both values when it creates the
 * iframe URL.
 */
export function useEmbedRuntimeBridge(
  options: UseEmbedRuntimeBridgeOptions,
): EmbedRuntimeReporter {
  const bridgeRef = useRef<EmbedRuntimeBridge | null>(null);
  const evidenceRef = useRef(options.evidence);
  const evaluationRef = useRef(options.evaluation);

  evidenceRef.current = options.evidence;
  evaluationRef.current = options.evaluation;

  useEffect(() => {
    if (options.enabled === false) return;

    const query = new URLSearchParams(window.location.search);
    const channelId = options.channelId ?? query.get('channelId');
    const parentOrigin = options.parentOrigin ?? query.get('parentOrigin');

    if (!channelId || !parentOrigin) {
      return;
    }

    const bridge = createEmbedRuntimeBridge({
      channelId,
      parentOrigin,
      manifestId: options.manifestId,
      projectId: options.projectId,
      onRestore: options.onRestore,
      onCommand: options.onCommand,
    });

    bridgeRef.current = bridge;
    bridge.announceReady();

    return () => {
      bridge.dispose();
      bridgeRef.current = null;
    };
  }, [
    options.channelId,
    options.enabled,
    options.manifestId,
    options.onCommand,
    options.onRestore,
    options.parentOrigin,
    options.projectId,
  ]);

  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge || options.reportingEnabled === false) return;

    bridge.reportProgress({
      currentTime: options.evidence.currentTime,
      furthestWatchedTime: options.evidence.furthestWatchedTime,
      activePlaybackSeconds: options.evidence.activePlaybackSeconds,
    });

    bridge.reportState(options.evidence, options.evaluation);
  }, [options.evaluation, options.evidence, options.reportingEnabled]);

  return {
    reportInteraction(attempt) {
      if (options.reportingEnabled === false) return;
      bridgeRef.current?.reportInteraction(attempt);
    },

    reportCompleted() {
      if (options.reportingEnabled === false) return;
      bridgeRef.current?.reportCompleted(
        evidenceRef.current,
        evaluationRef.current,
      );
    },

    reportError(code, message) {
      bridgeRef.current?.reportError(code, message);
    },
  };
}
