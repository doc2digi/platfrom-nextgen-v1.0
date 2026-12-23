import { describe, expect, it } from 'vitest';
import { buildScorm12SuspendState, decodeScorm12SuspendData, encodeScorm12SuspendData, SCORM12_SUSPEND_DATA_MAX_LENGTH } from '../suspendData';

describe('SCORM 1.2 suspend data', () => {
  it('preserves a rewind to zero instead of replacing it with the fallback bookmark', () => {
    const decoded = decodeScorm12SuspendData(JSON.stringify({ version: 1, currentTime: 0, furthestWatchedTime: 60, attempts: {} }), 30);
    expect(decoded.evidence.currentTime).toBe(0);
    expect(decoded.evidence.furthestWatchedTime).toBe(60);
  });
  it('round trips learner progress', () => {
    const state = buildScorm12SuspendState(
      {
        currentTime: 42.34,
        furthestWatchedTime: 80.01,
        activePlaybackSeconds: 70,
        interactionAttempts: {
          q1: {
            interactionId: 'q1',
            attempts: 2,
            completed: true,
            correct: true,
          },
        },
      },
      ['q1'],
    );

    const decoded = decodeScorm12SuspendData(
      encodeScorm12SuspendData(state),
    );

    expect(decoded.evidence.currentTime).toBe(42.3);
    expect(decoded.evidence.furthestWatchedTime).toBe(80);
    expect(decoded.evidence.interactionAttempts.q1.completed).toBe(true);
    expect(decoded.reportedInteractionIds.has('q1')).toBe(true);
  });

  it('never exceeds SCORM 1.2 guaranteed suspend_data capacity', () => {
    const attempts = Object.fromEntries(
      Array.from({ length: 400 }, (_, index) => [
        `interaction-${index}-${'x'.repeat(12)}`,
        {
          interactionId: `interaction-${index}`,
          attempts: 1,
          completed: index % 2 === 0,
          correct: index % 3 === 0,
        },
      ]),
    );

    const encoded = encodeScorm12SuspendData(
      buildScorm12SuspendState(
        {
          currentTime: 10,
          furthestWatchedTime: 100,
          interactionAttempts: attempts,
        },
        [],
      ),
    );

    expect(encoded.length).toBeLessThanOrEqual(
      SCORM12_SUSPEND_DATA_MAX_LENGTH,
    );
  });
});
