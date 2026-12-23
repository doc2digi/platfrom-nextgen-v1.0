import { assignedInteractionIds as resolveAssignedIds, branchRetryIds, resolveVideoBranch, videoBranchAnswer, type VideoBranchRoute } from '../../../../../../../../packages/domain/src/project/videoBranching';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import type { VideoPlaybackTick } from './useVideoEngine';

export type InteractionTriggerOrigin = 'playback' | 'manual';
export type InteractionSeekReason =
  | 'checkpoint'
  | 'adaptive-correct'
  | 'adaptive-incorrect'
  | 'branch-review'
  | 'branch-return';

export interface InteractionResponse {
  selectedOptionId?: string;
  selectedOptionIds?: string[];
  selectedHotspotIds?: string[];
  assignments?: Record<string,string>;
  orderedItemIds?: string[];
  textAnswer?: string;
  booleanAnswer?: boolean;
  confidence?: 'low' | 'medium' | 'high';
  matchedExpectedOutcome?: boolean;
  mediaTime?: number;
  workspace?: unknown;
}

export interface InteractionCompletionResult {
  /**
   * Supply this for interactions that have a correct/incorrect outcome.
   * It is used to apply adaptiveCorrectSeek / adaptiveIncorrectSeek.
   */
  correct?: boolean;
  response?: InteractionResponse;
}

export interface PresentedInteraction {
  interaction: AnyInteraction;
  origin: InteractionTriggerOrigin;
  presentedAtMediaTime: number;
}

export interface PresentInteractionOptions {
  /**
   * Allows a manually selected timeline marker to be opened even if the
   * interaction was already completed/dismissed earlier in this session.
   */
  force?: boolean;

  /**
   * Defaults to true. A blocking interaction (`pauseVideo: true`) asks the
   * player to pause and snap to the interaction timestamp.
   */
  honorPauseBehavior?: boolean;
}

export interface DismissInteractionOptions {
  /**
   * Defaults to true. Dismissed interactions are skipped by future automatic
   * playback triggers for the rest of this session.
   */
  markDismissed?: boolean;
}

export interface ResumeInteractionOptions {
  /** Defaults to true. */
  markCompleted?: boolean;
}

export interface UseInteractionEngineOptions {
  interactions: AnyInteraction[];

  /**
   * Automatic playback triggering is disabled when false. Authoring/Edit mode
   * should normally pass false; Preview/Learner mode should pass true.
   */
  enabled?: boolean;

  /** Duration used for non-pausing interactions that omit `duration`. */
  defaultTransientDuration?: number;

  /**
   * Called when a blocking interaction needs the media element paused.
   * Connect this to `videoEngine.pause`.
   */
  onPauseRequested?: (interaction: AnyInteraction) => void;

  /**
   * Called when the interaction engine needs the video repositioned. Connect
   * this to `videoEngine.seek`.
   */
  onSeekRequested?: (
    time: number,
    interaction: AnyInteraction,
    reason: InteractionSeekReason,
  ) => void;

  /** Connect this to `videoEngine.play` if Resume should restart playback. */
  onResumeRequested?: (interaction: AnyInteraction | null) => void | Promise<void>;

  onPresented?: (interaction: AnyInteraction, origin: InteractionTriggerOrigin) => void;
  onCompleted?: (interaction: AnyInteraction, result?: InteractionCompletionResult) => void;
  onDismissed?: (interaction: AnyInteraction) => void;
}

export interface InteractionEngine {
  branchStatus: string | null;
  getBranchSeekTime: (requestedTime:number) => number | undefined;
  restoreBranchProgress: (time:number, attempts:Record<string,{completed?:boolean;response?:unknown}>) => void;
  presented: PresentedInteraction | null;
  presentedInteraction: AnyInteraction | null;
  presentedInteractionId: string | null;
  hasBlockingInteraction: boolean;
  /** Earliest unresolved required checkpoint at or before a requested position. */
  getPendingCheckpoint: (time: number) => AnyInteraction | null;

  assignedInteractionIds: ReadonlySet<string>;
  completedInteractionIds: ReadonlySet<string>;
  dismissedInteractionIds: ReadonlySet<string>;
  queuedInteractionIds: readonly string[];

  /**
   * Feed this directly from `useVideoEngine({ onPlaybackTick })`.
   */
  processPlaybackTick: (tick: VideoPlaybackTick) => void;

  /** Open an interaction explicitly, e.g. from a timeline marker/card click. */
  presentInteraction: (
    interactionOrId: AnyInteraction | string,
    options?: PresentInteractionOptions,
  ) => boolean;

  completeInteraction: (
    interactionId?: string,
    result?: InteractionCompletionResult,
  ) => void;

  dismissInteraction: (
    interactionId?: string,
    options?: DismissInteractionOptions,
  ) => void;

  /**
   * Marks the current interaction complete by default, closes it, and asks the
   * player to resume. This maps cleanly to your existing `onResumeVideo` UI.
   */
  resumeInteraction: (options?: ResumeInteractionOptions) => void;

  markCompleted: (interactionId: string) => void;
  markIncomplete: (interactionId: string) => void;

  /** Clears active/pending UI but preserves completion history. */
  clearPresentation: () => void;

  /** Clears active state, queue, completed IDs and dismissed IDs. */
  resetSession: () => void;
  resetInteractionsAfterTime: (
    time: number,
  ) => void;
}

const DEFAULT_TRANSIENT_DURATION_SECONDS = 5;
const CROSSING_EPSILON_SECONDS = 0.0001;

function normalizeDuration(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value;
}

function normalizeTime(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function sortInteractions(interactions: AnyInteraction[]): AnyInteraction[] {
  return [...interactions].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return a.timestamp - b.timestamp;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Runtime interaction/checkpoint engine for the interactive video player.
 *
 * Core rule:
 * Automatic interactions are detected by TIMESTAMP CROSSING, not by checking
 * whether currentTime happens to be "close" to an interaction timestamp.
 *
 * Example:
 *   previousTime = 11.72
 *   currentTime  = 12.34
 *   marker       = 12.00
 *
 * The marker is guaranteed to be detected because:
 *   previousTime < marker <= currentTime
 *
 * The hook deliberately does not own an HTMLVideoElement. It requests pause,
 * seek and resume through callbacks, which keeps media playback and interaction
 * policy separate and makes the engine reusable with another media adapter.
 */
export function useInteractionEngine(
  options: UseInteractionEngineOptions,
): InteractionEngine {
  const {
    interactions,
    enabled = true,
    defaultTransientDuration = DEFAULT_TRANSIENT_DURATION_SECONDS,
  } = options;

  const callbacksRef = useRef(options);
  useEffect(() => {
    callbacksRef.current = options;
  }, [options]);

  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const sortedInteractions = useMemo(
    () => sortInteractions(interactions),
    [interactions],
  );

  const interactionsRef = useRef(sortedInteractions);
  useEffect(() => {
    interactionsRef.current = sortedInteractions;
  }, [sortedInteractions]);

  const interactionMap = useMemo(
    () => new Map(sortedInteractions.map((interaction) => [interaction.id, interaction])),
    [sortedInteractions],
  );

  const interactionMapRef = useRef(interactionMap);
  useEffect(() => {
    interactionMapRef.current = interactionMap;
  }, [interactionMap]);

  const [presented, setPresented] = useState<PresentedInteraction | null>(null);
  const presentedRef = useRef<PresentedInteraction | null>(null);
  const [branchStatus, setBranchStatus] = useState<string | null>(null);
  const answersRef = useRef<Record<string, {completed:boolean;response?:unknown}>>({});
  const [assignedInteractionIds, setAssignedInteractionIds] = useState<Set<string>>(() => resolveAssignedIds(sortedInteractions, {}));

  const branchRef = useRef<{ source: AnyInteraction; route: VideoBranchRoute; phase: 'review' | 'retry'; furthestReviewTime:number; result?: InteractionCompletionResult } | null>(null);


  const [completedInteractionIds, setCompletedInteractionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const completedRef = useRef<Set<string>>(new Set());

  const [dismissedInteractionIds, setDismissedInteractionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const dismissedRef = useRef<Set<string>>(new Set());

  const [queuedInteractionIds, setQueuedInteractionIds] = useState<string[]>([]);
  const queuedRef = useRef<string[]>([]);

  /**
   * End time is expressed in VIDEO MEDIA TIME rather than wall-clock time.
   * Therefore a popup naturally stays visible while the learner manually
   * pauses the video and expires only after the configured amount of playback.
   */
  const transientEndMediaTimeRef = useRef<number | null>(null);

  /** Most recently observed media time, useful for manual presentations. */
  const currentMediaTimeRef = useRef(0);

  const setPresentedValue = useCallback((value: PresentedInteraction | null) => {
    presentedRef.current = value;
    setPresented(value);
  }, []);

  const setQueueValue = useCallback((next: string[]) => {
    queuedRef.current = next;
    setQueuedInteractionIds(next);
  }, []);

  const addCompleted = useCallback((interactionId: string) => {
    if (completedRef.current.has(interactionId)) return;

    const next = new Set(completedRef.current);
    next.add(interactionId);
    completedRef.current = next;
    setCompletedInteractionIds(next);
  }, []);

  const removeCompleted = useCallback((interactionId: string) => {
    if (!completedRef.current.has(interactionId)) return;

    const next = new Set(completedRef.current);
    next.delete(interactionId);
    completedRef.current = next;
    setCompletedInteractionIds(next);
  }, []);

  const addDismissed = useCallback((interactionId: string) => {
    if (dismissedRef.current.has(interactionId)) return;

    const next = new Set(dismissedRef.current);
    next.add(interactionId);
    dismissedRef.current = next;
    setDismissedInteractionIds(next);
  }, []);

  const isAutomaticallyEligible = useCallback(
    (interaction: AnyInteraction) => {
      if (interaction.active === false) return false;
      // Retry questions belong to their authored route, never the main timeline.
      if (branchRetryIds(interactionsRef.current).has(interaction.id)) return false;
      if (branchRef.current) return false;
      if (completedRef.current.has(interaction.id)) return false;
      if (dismissedRef.current.has(interaction.id)) return false;

      if (
        presentedRef.current?.interaction.id === interaction.id
      ) {
        return false;
      }

      return true;
    },
    [],
  );
  const resetInteractionsAfterTime = useCallback(
    (time: number) => {
      const safeTime = normalizeTime(time);
      if (branchRef.current && safeTime <= branchRef.current.source.timestamp) { branchRef.current = null; setBranchStatus(null); }
      for (const id of Object.keys(answersRef.current)) {
        if ((interactionMapRef.current.get(id)?.timestamp ?? Infinity) >= safeTime) delete answersRef.current[id];
      }
      setAssignedInteractionIds(resolveAssignedIds(interactionsRef.current,answersRef.current));

      const completed = new Set(
        [...completedRef.current].filter((id) => {
          const interaction = interactionMapRef.current.get(id);
          return Boolean(
            interaction &&
              interaction.timestamp < safeTime,
          );
        }),
      );

      completedRef.current = completed;
      setCompletedInteractionIds(completed);

      const dismissed = new Set(
        [...dismissedRef.current].filter((id) => {
          const interaction = interactionMapRef.current.get(id);
          return Boolean(
            interaction &&
              interaction.timestamp < safeTime,
          );
        }),
      );

      dismissedRef.current = dismissed;
      setDismissedInteractionIds(dismissed);
    },
    [],
  );
  const startPresentation = useCallback(
    (
      interaction: AnyInteraction,
      origin: InteractionTriggerOrigin,
      mediaTime: number,
      honorPauseBehavior = true,
    ) => {
      const presentation: PresentedInteraction = {
        interaction,
        origin,
        presentedAtMediaTime: normalizeTime(mediaTime),
      };

      setPresentedValue(presentation);

      if (!interaction.pauseVideo) {
        const duration = normalizeDuration(
          interaction.duration,
          Math.max(0.1, defaultTransientDuration),
        );

        // Start from the interaction's marker during automatic playback. This
        // keeps the intended display duration stable even if a video frame is
        // delivered slightly after the exact timestamp.
        const startTime =
          origin === 'playback'
            ? interaction.timestamp
            : normalizeTime(mediaTime);

        transientEndMediaTimeRef.current = startTime + duration;
      } else {
        transientEndMediaTimeRef.current = null;
      }

      if (honorPauseBehavior && interaction.pauseVideo) {
        // Pause before snapping to the exact checkpoint. The subsequent seeked
        // tick is explicitly non-triggering in processPlaybackTick.
        callbacksRef.current.onPauseRequested?.(interaction);
        callbacksRef.current.onSeekRequested?.(
          interaction.timestamp,
          interaction,
          'checkpoint',
        );
      }

      callbacksRef.current.onPresented?.(interaction, origin);
    },
    [defaultTransientDuration, setPresentedValue],
  );

  const removeFromQueue = useCallback(
    (interactionId: string) => {
      if (!queuedRef.current.includes(interactionId)) return;
      setQueueValue(queuedRef.current.filter((id) => id !== interactionId));
    },
    [setQueueValue],
  );
  const presentNextQueued = useCallback(() => {
    if (presentedRef.current) {
      return;
    }

    while (queuedRef.current.length > 0) {
      const [nextId, ...remaining] =
        queuedRef.current;

      // Remove it from the queue BEFORE
      // evaluating/presenting it.
      setQueueValue(remaining);

      const interaction =
        interactionMapRef.current.get(nextId);

      if (!interaction) {
        continue;
      }

      if (
        completedRef.current.has(interaction.id) ||
        dismissedRef.current.has(interaction.id)
      ) {
        continue;
      }

      startPresentation(
        interaction,
        'playback',
        currentMediaTimeRef.current,
        true,
      );

      return;
    }
  }, [
    setQueueValue,
    startPresentation,
  ]);

  const closeCurrentPresentation = useCallback(() => {
    transientEndMediaTimeRef.current = null;
    setPresentedValue(null);
  }, [setPresentedValue]);

  const expireTransientIfNeeded = useCallback(
    (mediaTime: number) => {
      const current = presentedRef.current;
      const endTime = transientEndMediaTimeRef.current;

      if (!current || current.interaction.pauseVideo || endTime === null) {
        return false;
      }

      if (mediaTime + CROSSING_EPSILON_SECONDS < endTime) {
        return false;
      }

      const expired = current.interaction;
      addDismissed(expired.id);
      closeCurrentPresentation();
      callbacksRef.current.onDismissed?.(expired);
      return true;
    },
    [addDismissed, closeCurrentPresentation],
  );

  const queueCrossedInteractions = useCallback(
    (crossed: AnyInteraction[]) => {
      if (crossed.length === 0) return;

      const eligible = crossed.filter(isAutomaticallyEligible);
      if (eligible.length === 0) return;

      const current = presentedRef.current;
      const earliestBlocking = eligible.find((interaction) => interaction.pauseVideo);

      if (earliestBlocking) {
        // A blocking checkpoint owns the timeline. If one tick crosses a popup
        // and a quiz together, showing the popup first would let playback move
        // beyond a checkpoint that is supposed to pause/snap the media.
        //
        // Present only the earliest blocking checkpoint from this crossed range.
        // Later markers will be crossed again naturally after the engine seeks
        // back to this checkpoint and playback resumes.
        if (current && !current.interaction.pauseVideo) {
          const displaced = current.interaction;
          addDismissed(displaced.id);
          closeCurrentPresentation();
          callbacksRef.current.onDismissed?.(displaced);
        }

        setQueueValue([earliestBlocking.id]);
        return;
      }

      const nextQueue = [...queuedRef.current];
      for (const interaction of eligible) {
        if (!nextQueue.includes(interaction.id)) {
          nextQueue.push(interaction.id);
        }
      }

      nextQueue.sort((a, b) => {
        const aInteraction = interactionMapRef.current.get(a);
        const bInteraction = interactionMapRef.current.get(b);
        if (!aInteraction || !bInteraction) return 0;
        if (aInteraction.timestamp !== bInteraction.timestamp) {
          return aInteraction.timestamp - bInteraction.timestamp;
        }
        return a.localeCompare(b);
      });

      setQueueValue(nextQueue);
    },
    [addDismissed, closeCurrentPresentation, isAutomaticallyEligible, setQueueValue],
  );

  const getBranchSeekTime = useCallback((requestedTime:number): number | undefined => {
    const branch = branchRef.current;
    if (!branch) return;
    if (branch.phase === 'retry') return currentMediaTimeRef.current;
    return Math.max(branch.route.startTime!, Math.min(normalizeTime(requestedTime), branch.furthestReviewTime, branch.route.endTime! - 0.05));
  }, []);

  const getPendingCheckpoint = useCallback((time: number): AnyInteraction | null => {
    if (!enabledRef.current) return null;
    const active = presentedRef.current?.interaction;
    if (active?.pauseVideo) return active;
    if (branchRef.current) return null;
    const assigned = resolveAssignedIds(interactionsRef.current, answersRef.current);
    // Authored branch navigation deliberately skips other parts of the timeline.
    const branchFloor = interactionsRef.current.reduce((floor, source) => {
      const answer = answersRef.current[source.id];
      if (!answer?.completed) return floor;
      const route = resolveVideoBranch(source, { response: answer.response });
      return Math.max(floor, route?.action === 'jump' ? route.startTime ?? 0 : route?.action === 'review' ? route.returnTime ?? source.timestamp : 0);
    }, 0);
    return interactionsRef.current.find(item => item.active !== false && item.pauseVideo &&
      item.required !== false && item.timestamp >= branchFloor && assigned.has(item.id) &&
      !completedRef.current.has(item.id) && item.timestamp <= time + CROSSING_EPSILON_SECONDS) ?? null;
  }, []);

  const processPlaybackTick = useCallback(
    (tick: VideoPlaybackTick) => {
      const currentTime = normalizeTime(tick.currentTime);
      const previousTime = normalizeTime(tick.previousTime);
      currentMediaTimeRef.current = currentTime;

      if (enabledRef.current) {
        const active = presentedRef.current?.interaction;
        if (active?.pauseVideo) {
          // Native controls, media keys and imperative play must obey the same lock.
          if (tick.playing) callbacksRef.current.onPauseRequested?.(active);
          const lockTime = branchRef.current?.phase === 'retry' ? presentedRef.current!.presentedAtMediaTime : active.timestamp;
          if (Math.abs(currentTime - lockTime) > 0.15) {
            callbacksRef.current.onSeekRequested?.(lockTime, active, 'checkpoint');
          }
          return;
        }
        const pending = getPendingCheckpoint(currentTime);
        if (pending && (tick.playing || tick.source === 'seeked')) {
          queueCrossedInteractions([pending]);
          presentNextQueued();
          return;
        }
      }

      // Seek completion is a cursor reset, NOT forward playback. This prevents
      // a seek from 5s to 40s from firing every checkpoint in between.
      if (tick.source === 'seeked' || tick.seeking) {
        return;
      }

      if (!enabledRef.current) return;

      const branch = branchRef.current;
      if (branch) {
        if (branch.phase === 'review' && tick.playing) {
          // Native player seeking must not bypass the bounded review or lose its return point.
          if (currentTime < branch.route.startTime! - 0.25 || currentTime > branch.furthestReviewTime + 3) {
            callbacksRef.current.onSeekRequested?.(branch.furthestReviewTime, branch.source, 'branch-review');
            return;
          }
          if (currentTime >= previousTime && currentTime - previousTime <= 3) branch.furthestReviewTime = Math.max(branch.furthestReviewTime,currentTime);
        }
        if (branch.phase === 'review' && tick.playing && currentTime >= (branch.route.endTime ?? Infinity)) {
          callbacksRef.current.onPauseRequested?.(branch.source);
          addCompleted(branch.source.id);
          callbacksRef.current.onCompleted?.(branch.source, branch.result);
          const retry = branch.route.retryInteractionId ? interactionMapRef.current.get(branch.route.retryInteractionId) : undefined;
          if (retry) {
            branch.phase = 'retry';
            setBranchStatus('Review complete. Try this fresh question, then return to your lesson.');
            startPresentation(retry, 'playback', currentTime, false);
          } else {
            branchRef.current = null;
            setBranchStatus(null);
            callbacksRef.current.onSeekRequested?.(branch.route.returnTime!, branch.source, 'branch-return');
            void callbacksRef.current.onResumeRequested?.(branch.source);
          }
        }
        return;
      }

      // A transient overlay expires according to media playback time.
      const expired = expireTransientIfNeeded(currentTime);
      if (expired) {
        presentNextQueued();
      }

      // Automatic checkpoint triggering happens only during genuine forward
      // playback. Reverse movement usually means a programmatic/manual seek.
      if (!tick.playing) return;

      // A checkpoint at 0:00 has no positive timestamp to cross. Treat the
      // first playing tick at the start of the media as its crossing, while
      // eligibility/presentation state prevents it from firing repeatedly.
      const startsAtZero = currentTime <= CROSSING_EPSILON_SECONDS && previousTime <= CROSSING_EPSILON_SECONDS;
      if (!startsAtZero && currentTime <= previousTime + CROSSING_EPSILON_SECONDS) return;

      const crossed = interactionsRef.current.filter((interaction) => {
        if (!isAutomaticallyEligible(interaction)) return false;

        if (startsAtZero) {
          return interaction.timestamp <= CROSSING_EPSILON_SECONDS;
        }

        return (
          interaction.timestamp > previousTime + CROSSING_EPSILON_SECONDS &&
          interaction.timestamp <= currentTime + CROSSING_EPSILON_SECONDS
        );
      });

      if (crossed.length === 0) return;

      queueCrossedInteractions(crossed);
      presentNextQueued();
    },
    [
      startPresentation,
      getPendingCheckpoint,
      addCompleted,
      expireTransientIfNeeded,
      isAutomaticallyEligible,
      presentNextQueued,
      queueCrossedInteractions,
    ],
  );

  const presentInteraction = useCallback(
    (
      interactionOrId: AnyInteraction | string,
      presentOptions: PresentInteractionOptions = {},
    ): boolean => {
      if (branchRef.current) return false;
      const interaction =
        typeof interactionOrId === 'string'
          ? interactionMapRef.current.get(interactionOrId)
          : interactionOrId;

      if (!interaction) return false;
      const pending = getPendingCheckpoint(interaction.timestamp);
      if (pending && pending.id !== interaction.id) return false;

      const { force = true, honorPauseBehavior = true } = presentOptions;

      if (!force) {
        if (completedRef.current.has(interaction.id)) return false;
        if (dismissedRef.current.has(interaction.id)) return false;
      }

      // A manual timeline/card click takes precedence over automatic queueing.
      removeFromQueue(interaction.id);
      closeCurrentPresentation();

      startPresentation(
        interaction,
        'manual',
        currentMediaTimeRef.current,
        honorPauseBehavior,
      );

      return true;
    },
    [closeCurrentPresentation, getPendingCheckpoint, removeFromQueue, startPresentation],
  );

  const restoreBranchProgress = useCallback((time:number, attempts:Record<string,{completed?:boolean;response?:unknown}>) => {
    branchRef.current = null; setBranchStatus(null); closeCurrentPresentation(); setQueueValue([]);
    currentMediaTimeRef.current = normalizeTime(time);
    answersRef.current = Object.fromEntries(Object.entries(attempts).map(([id,attempt]) => [id,{completed:attempt.completed === true,response:attempt.response}]));
    setAssignedInteractionIds(resolveAssignedIds(interactionsRef.current,answersRef.current));
    const completed = new Set(interactionsRef.current.filter(item => attempts[item.id]?.completed).map(item => item.id));
    completedRef.current = completed; setCompletedInteractionIds(completed);
    dismissedRef.current = new Set(); setDismissedInteractionIds(new Set());
    for (const source of interactionsRef.current) {
      if (source.active === false || !source.videoBranching?.enabled) continue;
      const attempt = attempts[source.id];
      const answer = {response:attempt?.response as InteractionResponse};
      const route = attempt?.completed ? resolveVideoBranch(source,answer) : undefined;
      const retry = route?.action === 'review' && route.retryInteractionId ? interactionMapRef.current.get(route.retryInteractionId) : undefined;
      if (retry && retry.active !== false && !attempts[retry.id]?.completed) {
        branchRef.current = {source,route:route!,phase:'retry',furthestReviewTime:route!.endTime!};
        setBranchStatus('Your review is complete. Finish this retry question to return to the lesson.');
        callbacksRef.current.onPauseRequested?.(retry);
        startPresentation(retry,'manual',time,false);
        break;
      }
      // Closing during a review restarts its source question, rather than stranding the learner after it.
      if (source.required !== false && source.timestamp <= time && (!attempt?.completed || !videoBranchAnswer(source,answer))) {
        completedRef.current.delete(source.id); setCompletedInteractionIds(new Set(completedRef.current));
        startPresentation(source,'manual',time,true);
        break;
      }
    }
    if (!presentedRef.current && !branchRef.current) {
      const pending = getPendingCheckpoint(time);
      if (pending) startPresentation(pending, 'manual', time, true);
    }
  }, [closeCurrentPresentation,getPendingCheckpoint,setQueueValue,startPresentation]);

  const completeInteraction = useCallback(
    (
      interactionId?: string,
      result?: InteractionCompletionResult,
    ) => {
      const id = interactionId ?? presentedRef.current?.interaction.id;
      if (!id) return;

      const interaction = interactionMapRef.current.get(id);
      if (!interaction) return;

      if (branchRef.current && (branchRef.current.phase !== 'retry' || branchRef.current.route.retryInteractionId !== id)) return;
      const route = resolveVideoBranch(interaction, result || {});
      answersRef.current[id] = {completed:true,response:result?.response};
      setAssignedInteractionIds(resolveAssignedIds(interactionsRef.current,answersRef.current));
      if (route?.action !== 'review') addCompleted(id);
      removeFromQueue(id);

      if (presentedRef.current?.interaction.id === id) {
        closeCurrentPresentation();
      }

      // A review checkpoint is not complete until its clip has played to the end.
      if (route?.action !== 'review') callbacksRef.current.onCompleted?.(interaction, result);

      const pending = branchRef.current;
      if (pending?.phase === 'retry' && pending.route.retryInteractionId === id) {
        branchRef.current = null;
        setBranchStatus(null);
        setQueueValue([]);
        callbacksRef.current.onSeekRequested?.(pending.route.returnTime!, pending.source, 'branch-return');
        void callbacksRef.current.onResumeRequested?.(pending.source);
        return;
      }
      if (interaction.videoBranching?.enabled) {
        if (route && route.action !== 'continue') {
          setQueueValue([]);
          if (route.action === 'review') {
            branchRef.current = { source:interaction, route, phase:'review', furthestReviewTime:route.startTime!, result };
            setBranchStatus(route.message || 'Review this concept. Your lesson will resume after the review.');
          } else {
            setBranchStatus(null);
          }
          callbacksRef.current.onSeekRequested?.(route.startTime!, interaction, 'branch-review');
          void callbacksRef.current.onResumeRequested?.(interaction);
          return;
        }
        // An unmatched answer means continue; modern routes supersede legacy jumps.
        presentNextQueued();
        if (!presentedRef.current) void callbacksRef.current.onResumeRequested?.(interaction);
        return;
      }

      let adaptiveTarget: number | undefined;
      let adaptiveReason: InteractionSeekReason | undefined;

      if (result?.correct === true && typeof interaction.adaptiveCorrectSeek === 'number') {
        adaptiveTarget = interaction.adaptiveCorrectSeek;
        adaptiveReason = 'adaptive-correct';
      } else if (
        result?.correct === false &&
        typeof interaction.adaptiveIncorrectSeek === 'number'
      ) {
        adaptiveTarget = interaction.adaptiveIncorrectSeek;
        adaptiveReason = 'adaptive-incorrect';
      }

      if (adaptiveTarget !== undefined && adaptiveReason) {
        // A branch changes the media timeline. Pending items crossed on the old
        // timeline should not appear after the branch.
        setQueueValue([]);
        callbacksRef.current.onSeekRequested?.(
          Math.max(0, adaptiveTarget),
          interaction,
          adaptiveReason,
        );
        return;
      }

      presentNextQueued();

      if (
        !presentedRef.current &&
        queuedRef.current.length === 0
      ) {
        void callbacksRef.current.onResumeRequested?.(interaction);
      }
    },
    [
      addCompleted,
      closeCurrentPresentation,
      presentNextQueued,
      removeFromQueue,
      setQueueValue,
    ],
  );

  const dismissInteraction = useCallback(
    (
      interactionId?: string,
      dismissOptions: DismissInteractionOptions = {},
    ) => {
      const id = interactionId ?? presentedRef.current?.interaction.id;
      if (!id) return;

      const interaction = interactionMapRef.current.get(id);
      if (!interaction) return;

      if (branchRef.current?.phase === 'retry') return;
      if (enabledRef.current && interaction.pauseVideo && interaction.required !== false && !completedRef.current.has(id)) return;
      const { markDismissed = true } = dismissOptions;

      if (markDismissed) addDismissed(id);
      removeFromQueue(id);

      if (presentedRef.current?.interaction.id === id) {
        closeCurrentPresentation();
      }

      callbacksRef.current.onDismissed?.(interaction);
      presentNextQueued();
    },
    [addDismissed, closeCurrentPresentation, presentNextQueued, removeFromQueue],
  );

  const resumeInteraction = useCallback(
    (resumeOptions: ResumeInteractionOptions = {}) => {
      if (branchRef.current) return;
      const current = presentedRef.current;
      const interaction = current?.interaction ?? null;
      const { markCompleted: shouldMarkCompleted = true } = resumeOptions;

      if (interaction && shouldMarkCompleted) {
        addCompleted(interaction.id);
        callbacksRef.current.onCompleted?.(interaction);
      }

      if (interaction) {
        removeFromQueue(interaction.id);
      }

      closeCurrentPresentation();
      presentNextQueued();

      if (
        !presentedRef.current &&
        queuedRef.current.length === 0
      ) {
        void callbacksRef.current.onResumeRequested?.(interaction);
      }
    },
    [
      addCompleted,
      closeCurrentPresentation,
      presentNextQueued,
      removeFromQueue,
    ],
  );

  const markCompleted = useCallback(
    (interactionId: string) => {
      if (!interactionMapRef.current.has(interactionId)) return;
      addCompleted(interactionId);
    },
    [addCompleted],
  );

  const markIncomplete = useCallback(
    (interactionId: string) => {
      removeCompleted(interactionId);
    },
    [removeCompleted],
  );

  const clearPresentation = useCallback(() => {
    if (branchRef.current) return;
    const active = presentedRef.current?.interaction;
    if (enabledRef.current && active?.pauseVideo && active.required !== false && !completedRef.current.has(active.id)) return;
    closeCurrentPresentation();
    setQueueValue([]);
  }, [closeCurrentPresentation, setQueueValue]);

  const resetSession = useCallback(() => {
    answersRef.current = {}; setAssignedInteractionIds(resolveAssignedIds(interactionsRef.current, {}));
    branchRef.current = null; setBranchStatus(null);
    closeCurrentPresentation();
    setQueueValue([]);

    completedRef.current = new Set();
    dismissedRef.current = new Set();
    setCompletedInteractionIds(new Set());
    setDismissedInteractionIds(new Set());
    currentMediaTimeRef.current = 0;
  }, [closeCurrentPresentation, setQueueValue]);

  /**
   * If the project mutates while the editor is open, remove stale IDs without
   * throwing away valid learner progress for interactions that still exist.
   */
  useEffect(() => {
    const validIds = new Set(sortedInteractions.map((interaction) => interaction.id));
    if (branchRef.current && !validIds.has(branchRef.current.source.id)) { branchRef.current = null; setBranchStatus(null); }
    setAssignedInteractionIds(resolveAssignedIds(sortedInteractions, answersRef.current));

    if (
      presentedRef.current &&
      !validIds.has(presentedRef.current.interaction.id)
    ) {
      closeCurrentPresentation();
    }

    const cleanedQueue = queuedRef.current.filter((id) => validIds.has(id));
    if (cleanedQueue.length !== queuedRef.current.length) {
      setQueueValue(cleanedQueue);
    }

    const cleanedCompleted = new Set(
      [...completedRef.current].filter((id) => validIds.has(id)),
    );
    if (cleanedCompleted.size !== completedRef.current.size) {
      completedRef.current = cleanedCompleted;
      setCompletedInteractionIds(cleanedCompleted);
    }

    const cleanedDismissed = new Set(
      [...dismissedRef.current].filter((id) => validIds.has(id)),
    );
    if (cleanedDismissed.size !== dismissedRef.current.size) {
      dismissedRef.current = cleanedDismissed;
      setDismissedInteractionIds(cleanedDismissed);
    }
  }, [closeCurrentPresentation, setQueueValue, sortedInteractions]);

  return {
    getPendingCheckpoint,
    branchStatus,
    getBranchSeekTime,
    restoreBranchProgress,
    presented,
    presentedInteraction: presented?.interaction ?? null,
    presentedInteractionId: presented?.interaction.id ?? null,
    hasBlockingInteraction: Boolean(presented?.interaction.pauseVideo),

    assignedInteractionIds,
    completedInteractionIds,
    dismissedInteractionIds,
    queuedInteractionIds,

    processPlaybackTick,
    presentInteraction,
    completeInteraction,
    dismissInteraction,
    resumeInteraction,
    markCompleted,
    markIncomplete,
    clearPresentation,
    resetSession,
    resetInteractionsAfterTime,
  };
}
