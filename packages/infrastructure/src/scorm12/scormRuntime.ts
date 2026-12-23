import type { CompletionEvaluation, InteractionAttemptEvidence, LearnerRuntimeEvidence, PublishedInteraction } from '../../../domain/src/publishing';
import { findScorm12Api, readScorm12Error, scormBoolean } from './scormApi';
import { formatScorm12InteractionResult, formatScorm12StudentResponse, mapEvaluationToScorm12LessonStatus, mapInteractionTypeToScorm12 } from './scormMapping';
import { buildScorm12SuspendState, decodeScorm12SuspendData, encodeScorm12SuspendData } from './suspendData';
import { formatScorm12InteractionTime, formatScorm12TimeSpan } from './scormTime';
import type { Scorm12Api, Scorm12RestoredState, Scorm12Runtime, Scorm12RuntimeError, Scorm12RuntimeOptions } from './types';

const DEFAULT_COMMIT_INTERVAL_MS = 15_000;

function parseBookmark(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function normalizeScore(value: number): string {
  const safe = Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : 0;
  return String(Math.round(safe * 100) / 100);
}

export function createScorm12Runtime(
  options: Scorm12RuntimeOptions,
): Scorm12Runtime {
  const runtimeWindow = options.window ?? window;
  const api: Scorm12Api | null = findScorm12Api(runtimeWindow);

  let initialized = false;
  let finished = false;
  let lastError: Scorm12RuntimeError | null = null;
  let lastEvidence: LearnerRuntimeEvidence | undefined;
  let lastEvaluation: CompletionEvaluation | undefined;
  let sessionStartedAt = Date.now();
  let lastCommitAt = 0;
  let reportedInteractionIds = new Set<string>();

  const reportError = (
    operation: string,
    element?: string,
  ): boolean => {
    if (!api) return false;
    const error = readScorm12Error(api, operation, element);
    if (!error) return false;
    lastError = error;
    options.onError?.(error);
    return true;
  };

  const setValue = (element: string, value: string): boolean => {
    if (!api || !initialized || finished) return false;
    const ok = scormBoolean(api.LMSSetValue(element, value));
    if (!ok || reportError('LMSSetValue', element)) return false;
    return true;
  };

  const getValue = (element: string): string => {
    if (!api || !initialized || finished) return '';
    const value = api.LMSGetValue(element) ?? '';
    reportError('LMSGetValue', element);
    return value;
  };

  const commit = (): boolean => {
    if (!api || !initialized || finished) return false;
    const ok = scormBoolean(api.LMSCommit(''));
    if (!ok || reportError('LMSCommit')) return false;
    lastCommitAt = Date.now();
    return true;
  };

  const maybeCommit = () => {
    const interval = Math.max(
      1_000,
      options.commitIntervalMs ?? DEFAULT_COMMIT_INTERVAL_MS,
    );

    if (Date.now() - lastCommitAt >= interval) {
      commit();
    }
  };

  const persistResumeState = (evidence: LearnerRuntimeEvidence) => {
    setValue('cmi.core.lesson_location', String(Math.max(0, evidence.currentTime)));

    const suspend = buildScorm12SuspendState(
      evidence,
      reportedInteractionIds,
    );

    setValue('cmi.suspend_data', encodeScorm12SuspendData(suspend));
  };

  const initialize = (): Scorm12RestoredState => {
    if (!api) {
      return decodeScorm12SuspendData('', 0);
    }

    if (initialized && !finished) {
      const bookmark = parseBookmark(getValue('cmi.core.lesson_location'));
      return decodeScorm12SuspendData(
        getValue('cmi.suspend_data'),
        bookmark,
      );
    }

    const ok = scormBoolean(api.LMSInitialize(''));
    if (!ok || reportError('LMSInitialize')) {
      return decodeScorm12SuspendData('', 0);
    }

    initialized = true;
    finished = false;
    sessionStartedAt = Date.now();
    lastCommitAt = Date.now();

    const bookmark = parseBookmark(getValue('cmi.core.lesson_location'));
    const restored = decodeScorm12SuspendData(
      getValue('cmi.suspend_data'),
      bookmark,
    );

    reportedInteractionIds = restored.reportedInteractionIds;
    lastEvidence = restored.evidence;

    const status = getValue('cmi.core.lesson_status');
    if (!status || status === 'not attempted') {
      setValue('cmi.core.lesson_status', 'incomplete');
      commit();
    }

    return restored;
  };

  const reportProgress = (evidence: LearnerRuntimeEvidence) => {
    if (!initialized || finished) return;
    lastEvidence = evidence;
    persistResumeState(evidence);
    maybeCommit();
  };

  const findPublishedInteraction = (
    id: string,
  ): PublishedInteraction | undefined =>
    options.manifest.interactions.find(
      (interaction) => interaction.id === id,
    );

  const reportInteraction = (attempt: InteractionAttemptEvidence) => {
    if (!initialized || finished) return;
    if (!attempt.completed) return;
    if (reportedInteractionIds.has(attempt.interactionId)) return;

    const interaction = findPublishedInteraction(attempt.interactionId);
    if (!interaction) return;

    const scormType = mapInteractionTypeToScorm12(interaction);
    if (!scormType) {
      reportedInteractionIds.add(attempt.interactionId);
      return;
    }

    const index = Number(getValue('cmi.interactions._count')) || 0;
    const prefix = `cmi.interactions.${index}`;

    const writes = [
      setValue(`${prefix}.id`, interaction.id),
      setValue(`${prefix}.type`, scormType),
      setValue(`${prefix}.student_response`, formatScorm12StudentResponse(interaction, attempt)),
      setValue(`${prefix}.result`, formatScorm12InteractionResult(attempt)),
      setValue(`${prefix}.time`, formatScorm12InteractionTime()),
    ];

    if (writes.every(Boolean)) {
      reportedInteractionIds.add(attempt.interactionId);
      if (lastEvidence) {
        persistResumeState(lastEvidence);
      }
      maybeCommit();
    }
  };

  const reportEvaluation = (
    evidence: LearnerRuntimeEvidence,
    evaluation: CompletionEvaluation,
  ) => {
    if (!initialized || finished) return;

    lastEvidence = evidence;
    lastEvaluation = evaluation;

    persistResumeState(evidence);
    setValue('cmi.core.score.min', '0');
    setValue('cmi.core.score.max', '100');
    setValue('cmi.core.score.raw', normalizeScore(evaluation.score.percent));

    const lessonStatus = mapEvaluationToScorm12LessonStatus(
      options.manifest,
      evaluation,
    );

    setValue('cmi.core.lesson_status', lessonStatus);
    setValue(
      'cmi.core.exit',
      evaluation.completed ? '' : 'suspend',
    );

    maybeCommit();
  };

  const finish = (
    evidence = lastEvidence,
    evaluation = lastEvaluation,
  ): boolean => {
    if (!api || !initialized || finished) return false;

    if (evidence) {
      persistResumeState(evidence);
    }

    if (evidence && evaluation) {
      setValue('cmi.core.score.min', '0');
      setValue('cmi.core.score.max', '100');
      setValue('cmi.core.score.raw', normalizeScore(evaluation.score.percent));
      setValue(
        'cmi.core.lesson_status',
        mapEvaluationToScorm12LessonStatus(options.manifest, evaluation),
      );
      setValue('cmi.core.exit', evaluation.completed ? '' : 'suspend');
    } else {
      setValue('cmi.core.exit', 'suspend');
    }

    const elapsedSeconds = Math.max(0, (Date.now() - sessionStartedAt) / 1000);
    setValue('cmi.core.session_time', formatScorm12TimeSpan(elapsedSeconds));

    commit();

    const ok = scormBoolean(api.LMSFinish(''));
    if (!ok || reportError('LMSFinish')) return false;

    finished = true;
    initialized = false;
    return true;
  };

  return {
    get initialized() {
      return initialized;
    },
    apiFound: Boolean(api),
    initialize,
    reportProgress,
    reportInteraction,
    reportEvaluation,
    commit,
    finish,
    getLastRuntimeError: () => lastError,
  };
}
