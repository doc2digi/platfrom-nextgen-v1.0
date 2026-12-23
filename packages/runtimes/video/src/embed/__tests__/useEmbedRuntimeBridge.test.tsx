import { renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { CompletionEvaluation, LearnerRuntimeEvidence } from '../../../../../domain/src/publishing';
const bridge = vi.hoisted(() => ({ announceReady: vi.fn(), reportProgress: vi.fn(), reportState: vi.fn(), reportInteraction: vi.fn(), reportCompleted: vi.fn(), reportError: vi.fn(), dispose: vi.fn() }));
vi.mock('../runtimeBridge', () => ({ createEmbedRuntimeBridge: () => bridge }));
import { useEmbedRuntimeBridge } from '../useEmbedRuntimeBridge';
beforeEach(() => vi.clearAllMocks());
test('announces readiness while withholding initial evidence until the host restores progress', () => {
  const options = { manifestId: 'manifest', projectId: 'project', channelId: 'channel', parentOrigin: 'https://lms.example.edu', evidence: { currentTime: 0, furthestWatchedTime: 0, interactionAttempts: {} } as LearnerRuntimeEvidence, evaluation: { completed: false } as CompletionEvaluation };
  const { rerender } = renderHook(({ reportingEnabled, evidence }) => useEmbedRuntimeBridge({ ...options, reportingEnabled, evidence }), { initialProps: { reportingEnabled: false, evidence: options.evidence } });
  expect(bridge.announceReady).toHaveBeenCalledOnce();
  expect(bridge.reportState).not.toHaveBeenCalled();
  rerender({ reportingEnabled: true, evidence: { ...options.evidence, currentTime: 30, furthestWatchedTime: 40 } });
  expect(bridge.reportState).toHaveBeenCalledWith(expect.objectContaining({ currentTime: 30, furthestWatchedTime: 40 }), options.evaluation);
});
