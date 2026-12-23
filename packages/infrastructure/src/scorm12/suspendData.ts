import type { LearnerRuntimeEvidence } from '../../../domain/src/publishing';
import type { Scorm12RestoredState, Scorm12SuspendState } from './types';

/** SCORM 1.2 suspend_data is only guaranteed to support 4096 characters. */
export const SCORM12_SUSPEND_DATA_MAX_LENGTH = 4096;

function roundTime(value: number | undefined): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round((value ?? 0) * 10) / 10);
}

export function buildScorm12SuspendState(
  evidence: LearnerRuntimeEvidence,
  reportedInteractionIds: Iterable<string>,
): Scorm12SuspendState {
  const attempts: Scorm12SuspendState['attempts'] = {};

  for (const [id, attempt] of Object.entries(evidence.interactionAttempts)) {
    attempts[id] = {
      attempts: Math.max(0, Math.floor(attempt.attempts)),
      completed: Boolean(attempt.completed),
      ...(typeof attempt.correct === 'boolean'
        ? { correct: attempt.correct }
        : {}),
      ...(typeof attempt.score === 'number'
        ? { score: Math.max(0, Math.min(1, attempt.score)) }
        : {}),
    };
  }

  return {
    version: 1,
    currentTime: roundTime(evidence.currentTime),
    furthestWatchedTime: roundTime(evidence.furthestWatchedTime),
    ...(typeof evidence.activePlaybackSeconds === 'number'
      ? { activePlaybackSeconds: roundTime(evidence.activePlaybackSeconds) }
      : {}),
    attempts,
    reportedInteractionIds: [...new Set(reportedInteractionIds)],
  };
}

export function encodeScorm12SuspendData(
  state: Scorm12SuspendState,
): string {
  const full = JSON.stringify(state);
  if (full.length <= SCORM12_SUSPEND_DATA_MAX_LENGTH) {
    return full;
  }

  /**
   * If the detailed state exceeds the SCORM 1.2 minimum limit, keep only the
   * fields required for safe resume/replay and completed interaction flags.
   */
  const compactAttempts: Scorm12SuspendState['attempts'] = {};

  for (const [id, attempt] of Object.entries(state.attempts)) {
    if (!attempt.completed) continue;
    compactAttempts[id] = {
      attempts: attempt.attempts,
      completed: true,
      ...(typeof attempt.correct === 'boolean'
        ? { correct: attempt.correct }
        : {}),
      ...(typeof attempt.score === 'number'
        ? { score: attempt.score }
        : {}),
    };
  }

  const compact: Scorm12SuspendState = {
    ...state,
    attempts: compactAttempts,
  };

  let encoded = JSON.stringify(compact);
  if (encoded.length <= SCORM12_SUSPEND_DATA_MAX_LENGTH) {
    return encoded;
  }

  /** Last-resort minimal resume payload. */
  encoded = JSON.stringify({
    version: 1,
    currentTime: state.currentTime,
    furthestWatchedTime: state.furthestWatchedTime,
    attempts: {},
    reportedInteractionIds: [],
  } satisfies Scorm12SuspendState);

  return encoded.slice(0, SCORM12_SUSPEND_DATA_MAX_LENGTH);
}

export function decodeScorm12SuspendData(
  value: string | null | undefined,
  fallbackCurrentTime = 0,
): Scorm12RestoredState {
  const empty: Scorm12RestoredState = {
    evidence: {
      currentTime: Math.max(0, fallbackCurrentTime),
      furthestWatchedTime: Math.max(0, fallbackCurrentTime),
      interactionAttempts: {},
    },
    reportedInteractionIds: new Set(),
  };

  if (!value?.trim()) return empty;

  try {
    const parsed = JSON.parse(value) as Partial<Scorm12SuspendState>;
    if (parsed.version !== 1) return empty;

    const interactionAttempts: LearnerRuntimeEvidence['interactionAttempts'] = {};

    for (const [id, attempt] of Object.entries(parsed.attempts ?? {})) {
      interactionAttempts[id] = {
        interactionId: id,
        attempts: Math.max(0, Number(attempt.attempts) || 0),
        completed: Boolean(attempt.completed),
        ...(typeof attempt.correct === 'boolean'
          ? { correct: attempt.correct }
          : {}),
        ...(typeof attempt.score === 'number'
          ? { score: Math.max(0, Math.min(1, attempt.score)) }
          : {}),
      };
    }

    const currentTime = Math.max(
      0,
      typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime)
        ? parsed.currentTime
        : fallbackCurrentTime,
    );

    return {
      evidence: {
        currentTime,
        furthestWatchedTime: Math.max(
          currentTime,
          Number(parsed.furthestWatchedTime) || 0,
        ),
        ...(typeof parsed.activePlaybackSeconds === 'number'
          ? { activePlaybackSeconds: Math.max(0, parsed.activePlaybackSeconds) }
          : {}),
        interactionAttempts,
      },
      reportedInteractionIds: new Set(parsed.reportedInteractionIds ?? []),
    };
  } catch {
    return empty;
  }
}
