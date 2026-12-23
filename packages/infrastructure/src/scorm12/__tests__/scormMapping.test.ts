import { describe, expect, it } from 'vitest';
import type { CompletionEvaluation, PublishedVideoManifest } from '../../../../domain/src/publishing';
import { mapEvaluationToScorm12LessonStatus } from '../scormMapping';

const manifest = {
  completion: { requirePassingScore: true },
} as PublishedVideoManifest;

const base = {
  completed: false,
  successStatus: 'unknown',
} as CompletionEvaluation;

describe('mapEvaluationToScorm12LessonStatus', () => {
  it('uses completed for a lesson with no scored assessment', () => {
    expect(mapEvaluationToScorm12LessonStatus(manifest, { ...base, completed: true, successStatus: 'unknown' })).toBe('completed');
  });
  it('keeps unfinished learning incomplete', () => {
    expect(
      mapEvaluationToScorm12LessonStatus(manifest, base),
    ).toBe('incomplete');
  });

  it('maps completed/passed to passed', () => {
    expect(
      mapEvaluationToScorm12LessonStatus(manifest, {
        ...base,
        completed: true,
        successStatus: 'passed',
      }),
    ).toBe('passed');
  });

  it('maps completed/failed to failed', () => {
    expect(
      mapEvaluationToScorm12LessonStatus(manifest, {
        ...base,
        completed: true,
        successStatus: 'failed',
      }),
    ).toBe('failed');
  });

  it('uses completed when no passing score is required', () => {
    expect(
      mapEvaluationToScorm12LessonStatus(
        {
          ...manifest,
          completion: {
            ...manifest.completion,
            requirePassingScore: false,
          },
        },
        {
          ...base,
          completed: true,
        },
      ),
    ).toBe('completed');
  });
});
