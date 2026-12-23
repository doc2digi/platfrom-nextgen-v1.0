import { describe, expect, it, vi } from 'vitest';
import type { CompletionEvaluation, PublishedVideoManifest } from '../../../../domain/src/publishing';
import { createScorm12Runtime } from '../scormRuntime';
import type { Scorm12Api } from '../types';

function createFakeApi() {
  const values = new Map<string, string>([
    ['cmi.core.lesson_status', 'not attempted'],
    ['cmi.core.lesson_location', '12'],
    ['cmi.suspend_data', ''],
    ['cmi.interactions._count', '0'],
  ]);

  const api: Scorm12Api = {
    LMSInitialize: vi.fn(() => 'true'),
    LMSFinish: vi.fn(() => 'true'),
    LMSGetValue: vi.fn((element) => values.get(element) ?? ''),
    LMSSetValue: vi.fn((element, value) => {
      values.set(element, value);
      return 'true';
    }),
    LMSCommit: vi.fn(() => 'true'),
    LMSGetLastError: vi.fn(() => '0'),
    LMSGetErrorString: vi.fn(() => ''),
    LMSGetDiagnostic: vi.fn(() => ''),
  };

  const fakeWindow = {
    API: api,
    parent: null,
    opener: null,
  } as unknown as Window;

  Object.defineProperty(fakeWindow, 'parent', {
    value: fakeWindow,
  });

  return { api, values, fakeWindow };
}

const manifest = {
  completion: { requirePassingScore: true },
  interactions: [],
} as PublishedVideoManifest;

const evaluation = {
  completed: true,
  successStatus: 'passed',
  score: { percent: 84 },
} as CompletionEvaluation;

describe('createScorm12Runtime', () => {
  it('initializes, restores bookmark, reports outcome and finishes', () => {
    const { api, values, fakeWindow } = createFakeApi();

    const runtime = createScorm12Runtime({
      manifest,
      window: fakeWindow,
    });

    const restored = runtime.initialize();
    expect(restored.evidence.currentTime).toBe(12);
    expect(values.get('cmi.core.lesson_status')).toBe('incomplete');

    const evidence = {
      currentTime: 50,
      furthestWatchedTime: 60,
      interactionAttempts: {},
    };

    runtime.reportEvaluation(evidence, evaluation);

    expect(values.get('cmi.core.lesson_location')).toBe('50');
    expect(values.get('cmi.core.score.raw')).toBe('84');
    expect(values.get('cmi.core.lesson_status')).toBe('passed');

    expect(runtime.finish(evidence, evaluation)).toBe(true);
    expect(api.LMSFinish).toHaveBeenCalledWith('');
    expect(values.get('cmi.core.session_time')).toMatch(/^\d{4}:\d{2}:\d{2}\.\d{2}$/);
  });
});
