import { startLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { takeOpenedLesson } from '../../../../../packages/infrastructure/src/client/lessonOpening';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Bot, CheckCircle2, FileText, Loader2 } from 'lucide-react';
import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import type { InteractionAttemptEvidence, LearnerRuntimeEvidence, PredictionAnalyticsEvent } from '../../../../../packages/domain/src/publishing';
import type { PredictionPauseInteraction } from '../../../../../packages/domain/src/project/types';
import { evaluatePublishedVideoCompletion } from '../../../../../packages/domain/src/publishing';
import { getPublishedDeployment, startDemoSession } from '../../../../../packages/infrastructure/src/client/deploymentService';
import { InteractiveVideoPlayer, type InteractiveVideoPlayerHandle, type InteractiveVideoProgress } from '../creator/components/editor/player/VideoPlayer';
import { useEmbedRuntimeBridge } from '../../../../../packages/runtimes/video/src/embed';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';
import { PublicLessonAccessGate } from './PublicLessonAccessGate';
import { startPublicGuestLesson, upgradePublicGuest, publicGuestKey } from '../../../../../packages/infrastructure/src/client/publicLessonService';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter, type AppRoute } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { CertificationAssessment } from './CertificationAssessment';
import { LessonSessionGate } from './LessonSessionGate';
import { OnDemandAIQAModal } from '../creator/components/editor/OnDemandAIQAModal';
import { safeResourceUrl } from '../../../../../packages/domain/src/project/studyMaterials';
import { formatTime } from '../../../../../packages/domain/src/shared/helpers';
import type { VideoNote } from '../../../../../packages/domain/src/project/types';
import { VLearnLogoMark } from '../../../../../packages/legacy-shared/src/components/brand/Logo';

type LearnerInteractionActivity = {
  answerSeconds?: number;
  submissionId?: string;
  event: 'presented' | 'completed';
  interactionId: string;
  interactionType?: string;
  interactionTimestamp?: number;
  mediaTime: number;
  eventAt: number;
  attemptNumber?: number;
  correct?: boolean;
  score?: number;
  response?: unknown;
};

function emptyEvidence(): LearnerRuntimeEvidence {
  return {
    currentTime: 0,
    furthestWatchedTime: 0,
    activePlaybackSeconds: 0,
    interactionAttempts: {},
  };
}

function normalizeEvidence(
  value: LearnerRuntimeEvidence | null | undefined,
): LearnerRuntimeEvidence {
  if (!value) return emptyEvidence();

  return {
    currentTime: Number.isFinite(value.currentTime)
      ? Math.max(0, value.currentTime)
      : 0,
    furthestWatchedTime: Number.isFinite(value.furthestWatchedTime)
      ? Math.max(0, value.furthestWatchedTime)
      : 0,
    activePlaybackSeconds: Number.isFinite(value.activePlaybackSeconds)
      ? Math.max(0, value.activePlaybackSeconds ?? 0)
      : 0,
    interactionAttempts:
      value.interactionAttempts && typeof value.interactionAttempts === 'object'
        ? value.interactionAttempts
        : {},
    predictionEvents: Array.isArray(value.predictionEvents) ? value.predictionEvents : [],
  };
}

export function PublishedEmbedScreen({
  deploymentId,
  demo = false,
}: {
  deploymentId: string;
  demo?: boolean;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const [openingRetry, setOpeningRetry] = useState(0);
  const openedLesson = useRef<{ key: string; value: PublishedDeployment } | null>(null);
  const [guest, setGuest] = useState(false);
  const [guestId, setGuestId] = useState(() => demo ? null : sessionStorage.getItem(publicGuestKey(deploymentId)));
  const [deployment, setDeployment] = useState<PublishedDeployment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Demo sessions are intentionally short-lived and scoped to one lesson
  // visit. Reusing the previous session ID meant reopening the same demo
  // skipped session creation and deployment loading, leaving the screen empty.
  const [learnerSessionId, setLearnerSessionId] = useState(() => (
    demo
      ? null
      : sessionStorage.getItem(`vlearn_active_learner_session_${deploymentId}`)
  ));

  useEffect(() => {
    if (!demo) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setDeployment(null);
    void startDemoSession(deploymentId).then(({ sessionId, deployment: value }) => {
      if (cancelled) return;
      setLearnerSessionId(sessionId);
      setDeployment(value);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Unable to load this demo lesson.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [demo, deploymentId]);

  useEffect(() => {
    let cancelled = false;

    // The demo effect owns loading until session creation and deployment
    // hydration finish. Clearing it here exposes the empty deployment state
    // for a frame and incorrectly renders "Lesson unavailable".
    if (demo) {
      return () => { cancelled = true; };
    }

    if (!learnerSessionId) {
      setLoading(false);
      return () => { cancelled = true; };
    }

    if (authLoading) {
      setLoading(true);
      return () => { cancelled = true; };
    }
    if (!user) {
      sessionStorage.removeItem(`vlearn_active_learner_session_${deploymentId}`);
      setLearnerSessionId(null);
      setDeployment(null);
      setLoading(false);
      return () => { cancelled = true; };
    }

    setLoading(true);
    setError(null);

    const openingKey = `${user.uid}:${learnerSessionId}:${deploymentId}`;
    if (openedLesson.current?.key !== openingKey) {
      const value = takeOpenedLesson(user.uid, learnerSessionId, deploymentId);
      openedLesson.current = value ? { key: openingKey, value } : null;
    }
    void (openedLesson.current ? Promise.resolve(openedLesson.current.value) : getPublishedDeployment(deploymentId, learnerSessionId))
      .then((value) => {
        if (!cancelled) setDeployment(value);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? reason.message
            : 'Unable to load this published lesson.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [demo, deploymentId, learnerSessionId, authLoading, user?.uid]);

  useEffect(() => {
    if (demo || learnerSessionId || authLoading || (!user && (!guestId || guest))) return;
    let cancelled = false; setLoading(true);
    void (async () => {
      if (user) {
        let member;
        try {
          member = guestId ? await upgradePublicGuest(guestId) : await startLibraryLesson(deploymentId);
        } catch (reason) {
          const status = (reason as { status?: number })?.status;
          if (!guestId || (status !== 401 && status !== 403 && status !== 404)) throw reason;
          member = await startLibraryLesson(deploymentId);
        }
        if (cancelled) return;
        sessionStorage.setItem(`vlearn_active_learner_session_${deploymentId}`, member.sessionId);
        sessionStorage.removeItem(publicGuestKey(deploymentId)); setGuestId(null); setGuest(false); setLearnerSessionId(member.sessionId);
      } else {
        const result = await startPublicGuestLesson(deploymentId);
        if (cancelled) return;
        sessionStorage.setItem(publicGuestKey(deploymentId), result.sessionId);
        setGuestId(result.sessionId); setDeployment(result.deployment); setGuest(true); setLoading(false);
      }
    })().catch(reason => {
      if (cancelled) return;
      if (!user && (reason.status === 401 || reason.status === 403)) {
        sessionStorage.removeItem(publicGuestKey(deploymentId)); setGuestId(null); setGuest(false); setError(null);
      } else setError(reason.message);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [demo, guest, learnerSessionId, guestId, deploymentId, user?.uid, authLoading, openingRetry]);

  if (loading || (!demo && (authLoading || (user && !learnerSessionId && !error)))) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">
        <div className="flex items-center gap-3 text-sm font-semibold text-white/80">
          <Loader2 size={20} className="animate-spin" />
          Loading interactive lesson…
        </div>
      </main>
    );
  }

  if (!learnerSessionId && !guest && !demo && !error) {
    return <PublicLessonAccessGate deploymentId={deploymentId} onMember={setLearnerSessionId} onGuest={(id, value) => { setGuestId(id); setGuest(true); setDeployment(value); }} />;
  }

  if (error || !deployment) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#111] p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-red-400/20 bg-red-950/30 p-5 text-center">
          <AlertTriangle size={28} className="mx-auto text-red-300" />
          <h1 className="mt-3 text-base font-bold">Lesson unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/70">
            {error || 'This published deployment could not be found.'}
          </p>
          <button className="mt-4 rounded-xl border border-white/30 px-4 py-2 text-sm font-bold" onClick={() => { setError(null); setOpeningRetry(value => value + 1); setGuest(false); setGuestId(null); setLearnerSessionId(null); sessionStorage.removeItem(publicGuestKey(deploymentId)); sessionStorage.removeItem(`vlearn_active_learner_session_${deploymentId}`); }}>Try opening the lesson again</button>
        </div>
      </main>
    );
  }

  return <PublishedEmbedRuntime deployment={deployment} learnerSessionId={guest ? guestId : learnerSessionId} demo={demo} guest={guest} />;
}

export function PublishedEmbedRuntime(props: {
  deployment: PublishedDeployment; learnerSessionId: string; demo?: boolean; guest?: boolean; preview?: boolean; onExitPreview?: () => void;
}) {
  if (!props.preview && !props.demo && !props.guest && props.learnerSessionId) {
    return <LessonSessionGate sessionId={props.learnerSessionId}>{(lease, onLost, evidence) => <PublishedLessonRuntime {...props} deployment={evidence ? { ...props.deployment, learnerEvidence: evidence } : props.deployment} lessonLease={lease} onLeaseLost={onLost} />}</LessonSessionGate>;
  }
  return <PublishedLessonRuntime {...props} />;
}

function PublishedLessonRuntime({
  deployment,
  learnerSessionId,
  demo = false,
  guest = false,
  preview = false,
  onExitPreview,
  lessonLease = '',
  onLeaseLost,
}: {
  deployment: PublishedDeployment;
  learnerSessionId: string;
  demo?: boolean;
  guest?: boolean;
  preview?: boolean;
  onExitPreview?: () => void;
  lessonLease?: string;
  onLeaseLost?: () => void;
}) {
  const { navigate } = useRouter();
  const { user, displayName, email, photoURL } = useAuth();
  const resumeKey = !demo && !preview && learnerSessionId && (guest || user?.uid)
    ? JSON.stringify(['vlearn-resume', guest ? 'guest' : user?.uid, deployment.id, learnerSessionId])
    : '';
  const avatarName = displayName || email || 'Your account';
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [photoURL]);
  const playerRef = useRef<InteractiveVideoPlayerHandle>(null);
  useEffect(() => {
    const player = playerRef.current;
    return () => { player?.pause(); };
  }, []);
  const [evidence, setEvidence] = useState<LearnerRuntimeEvidence>(() =>
    normalizeEvidence(deployment.learnerEvidence || emptyEvidence()),
  );
  const submissionEvidence = useRef<LearnerRuntimeEvidence | null>(null);
  const answerStarted = useRef(new Map<string, number>());
  const finalProgressPending = useRef(false);
  const lastProgressCommitRef = useRef(0);
  const lastSessionActivityRef = useRef(0);
  const completionReportedRef = useRef(false);
  const revealedPredictionEventRef = useRef<string | null>(null);
  const [interactionPortalTarget, setInteractionPortalTarget] = useState<HTMLDivElement | null>(null);
  const [assessmentInProgress, setAssessmentInProgress] = useState(false);
  const [progressRevision, setProgressRevision] = useState(0);
  const [assessmentPreparationError, setAssessmentPreparationError] = useState<string | null>(null);
  const [assessmentRetry, setAssessmentRetry] = useState(0);
  const learnerExperience = {
    showSummaries: deployment.projectSnapshot.publishing?.learnerExperience?.showSummaries ?? true,
    showResources: deployment.projectSnapshot.publishing?.learnerExperience?.showResources ?? true,
    showChapters: deployment.projectSnapshot.publishing?.learnerExperience?.showChapters ?? true,
    showCaptions: deployment.projectSnapshot.publishing?.learnerExperience?.showCaptions ?? true,
    showNotes: !guest && (deployment.projectSnapshot.publishing?.learnerExperience?.showNotes ?? true),
    allowNotes: !guest && (deployment.projectSnapshot.publishing?.learnerExperience?.allowNotes ?? true),
    showAskAI: !guest && (deployment.projectSnapshot.publishing?.learnerExperience?.showAskAI ?? Boolean(deployment.projectSnapshot.aiTutorEnabled)),
  };
  const visiblePanels = (['chapters', 'summaries', 'resources', 'captions', 'notes'] as const).filter(panel => ({ chapters: learnerExperience.showChapters, summaries: learnerExperience.showSummaries, resources: learnerExperience.showResources, captions: learnerExperience.showCaptions, notes: learnerExperience.showNotes })[panel]);
  // The published learner-experience setting is the source of truth here.
  // Do not hide Ask AI behind the editor-only AI Help toggle.
  const askAIEnabled = learnerExperience.showAskAI;
  const [activePanel, setActivePanel] = useState<'chapters' | 'summaries' | 'resources' | 'captions' | 'notes'>(visiblePanels[0] || 'chapters');
  const [learnerNotes, setLearnerNotes] = useState<VideoNote[]>(() => deployment.projectSnapshot.notes ?? []);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isAskAIOpen, setIsAskAIOpen] = useState(false);
  useEffect(() => { if (assessmentInProgress) { setIsAskAIOpen(false); playerRef.current?.pause(); } }, [assessmentInProgress]);
  const [isLearnerViewer, setIsLearnerViewer] = useState(false);
  const [lastInteractionScorecard, setLastInteractionScorecard] = useState<{
    title: string;
    correct?: boolean;
    score: number;
    lessonScore: number;
    passingScore: number;
    allInteractionsCompleted: boolean;
    lessonPassed: boolean;
    practice?: boolean;
    pendingReview?: boolean;
  } | null>(null);

  useEffect(() => {
    if (visiblePanels.length && !visiblePanels.includes(activePanel)) setActivePanel(visiblePanels[0]);
  }, [activePanel, visiblePanels.join(',')]);

  useEffect(() => {
    if (demo || guest) {
      setIsLearnerViewer(true);
      return;
    }
    if (preview || !auth.currentUser) {
      setIsLearnerViewer(false);
      return;
    }
    // A verified learner session enables learning for every account role.
    setIsLearnerViewer(Boolean(learnerSessionId));
  }, [demo, guest, preview, learnerSessionId]);

  useEffect(() => {
    if (preview || demo || guest || !learnerExperience.showNotes) return;
    void (async () => {
      try {
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        const response = await fetch(`/api/learner-sessions/${encodeURIComponent(learnerSessionId)}/notes`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const data = await response.json() as { notes?: VideoNote[] };
        setLearnerNotes((current) => [...current, ...(data.notes ?? []).filter((note) => !current.some((item) => item.id === note.id))]);
      } catch (error) {
        console.warn('Learner notes could not be loaded:', error);
      }
    })();
  }, [demo, learnerExperience.showNotes, learnerSessionId, preview]);

  const evaluation = useMemo(
    () => evaluatePublishedVideoCompletion(deployment.manifest, evidence),
    [deployment.manifest, evidence],
  );
  const videoFinished = deployment.manifest.media.duration > 0
    && evidence.currentTime >= deployment.manifest.media.duration - 0.5;
  const assessmentReady = videoFinished && evaluation.requirementsSatisfied;
  const completionReady = deployment.manifest.certification?.enabled && !demo && !guest ? assessmentReady : evaluation.completed;
  useEffect(() => {
    if (!demo && !guest && deployment.manifest.certification?.enabled && !assessmentReady && deployment.manifest.media.duration > 0 && evidence.currentTime >= deployment.manifest.media.duration - 0.5) {
      void playerRef.current?.exitFullscreen();
    }
  }, [demo, guest, assessmentReady, deployment.manifest.certification?.enabled, deployment.manifest.media.duration, evidence.currentTime]);
  const revealedPrediction = useMemo(() => deployment.projectSnapshot.interactions
    .filter((interaction): interaction is PredictionPauseInteraction => interaction.type === 'prediction-pause')
    .filter((interaction) => evidence.interactionAttempts[interaction.id]?.completed)
    .filter((interaction) => {
      const revealMode = interaction.revealMode || (interaction.revealTimestamp !== undefined ? 'at-reveal-timestamp' : 'never');
      if (revealMode === 'immediate-after-resume') return true;
      return revealMode === 'at-reveal-timestamp'
        && typeof interaction.revealTimestamp === 'number'
        && evidence.currentTime >= interaction.revealTimestamp;
    })
    .sort((a, b) => (b.revealTimestamp ?? b.timestamp) - (a.revealTimestamp ?? a.timestamp))[0], [deployment.projectSnapshot.interactions, evidence.currentTime, evidence.interactionAttempts]);

  useEffect(() => {
    if (!revealedPrediction || revealedPrediction.revealTimestamp === undefined) return;
    if (revealedPredictionEventRef.current === revealedPrediction.id) return;
    revealedPredictionEventRef.current = revealedPrediction.id;
    const attempt = evidence.interactionAttempts[revealedPrediction.id];
    setEvidence((previous) => ({
      ...previous,
      predictionEvents: [
        ...(previous.predictionEvents || []),
        {
          event: 'prediction.revealed' as const,
          interactionId: revealedPrediction.id,
          timestamp: Date.now(),
          mediaTime: evidence.currentTime,
          selectedOptionId: attempt?.prediction?.selectedOptionId,
          confidence: attempt?.prediction?.confidence,
          matchedExpectedOutcome: attempt?.prediction?.matchedExpectedOutcome,
          attemptNumber: attempt?.attempts,
        },
      ],
    }));
  }, [evidence.currentTime, evidence.interactionAttempts, revealedPrediction]);

  const handleRestore = useCallback((restored: LearnerRuntimeEvidence) => {
    const normalized = normalizeEvidence(restored);
    setEvidence(normalized);

    playerRef.current?.restoreProgress(
        normalized.currentTime,
        normalized.furthestWatchedTime,
        normalized.interactionAttempts,
    );
  }, []);

  useEffect(() => {
    if (preview || demo) return;
    const saved = normalizeEvidence(deployment.learnerEvidence || emptyEvidence());
    try {
      const local = resumeKey ? JSON.parse(sessionStorage.getItem(resumeKey) || 'null') : null;
      if (local && Number.isFinite(local.currentTime) && Number.isFinite(local.furthestWatchedTime)) {
        saved.furthestWatchedTime = Math.max(saved.furthestWatchedTime, Math.min(deployment.manifest.media.duration, local.furthestWatchedTime));
        saved.currentTime = Math.max(0, Math.min(saved.furthestWatchedTime, local.currentTime));
      }
    } catch { /* Server progress is available when browser storage is disabled. */ }
    handleRestore(saved);
  }, [deployment.learnerEvidence, deployment.manifest.media.duration, demo, preview, resumeKey, handleRestore]);

  const handleCommand = useCallback(
    (command:
      | { command: 'play' }
      | { command: 'pause' }
      | { command: 'seek'; time: number }) => {
      if (command.command === 'play') {
        void playerRef.current?.play();
        return;
      }

      if (command.command === 'pause') {
        playerRef.current?.pause();
        return;
      }

      playerRef.current?.seek(command.time);
    },
    [],
  );

  const reporter = useEmbedRuntimeBridge({
    enabled: isLearnerViewer,
    manifestId: deployment.manifest.manifestId,
    projectId: deployment.manifest.project.id,
    evidence,
    evaluation,
    onRestore: handleRestore,
    onCommand: handleCommand,
  });

  const reportSessionActivity = useCallback(
    async (type: 'progress' | 'interaction' | 'completed', attempt?: InteractionAttemptEvidence, interactionEvent?: LearnerInteractionActivity) => {
      if (preview || !isLearnerViewer) return true;
      if (guest) {
        try {
          const response = await fetch(`/api/public-learner-sessions/${encodeURIComponent(learnerSessionId)}/activity`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ evidence: attempt ? {...evidence, interactionAttempts: {...evidence.interactionAttempts, [attempt.interactionId]: attempt}} : evidence }) });
          if (!response.ok) throw new Error((await response.json()).message || 'Unable to save guest progress.');
          setNoteError(null);
          return true;
        } catch (reason) { setNoteError(reason instanceof Error ? reason.message : 'Unable to save guest progress.'); return false; }
      }
      if (demo) {
        try {
          const response = await fetch(`/api/demo-sessions/${encodeURIComponent(learnerSessionId)}/activity`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, evidence, attempt, interactionEvent }) });
          return response.ok;
        } catch { return false; }
      }
      if (!auth.currentUser) return false;

      try {
        const idToken = await auth.currentUser.getIdToken();
        const payload = JSON.stringify({ type, evidence, attempt, interactionEvent });
        const response = await fetch(`/api/learner-sessions/${encodeURIComponent(learnerSessionId)}/activity`, {
          method: 'POST',
          keepalive: new TextEncoder().encode(payload).length < 60_000,
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
            'X-Lesson-Lease': lessonLease,
          },
          body: payload,
        });
        if (response.status === 409) onLeaseLost?.();
        if (!response.ok) throw new Error(`Learner activity tracking failed (${response.status}).`);
        setProgressRevision(value => value + 1);
        return true;
      } catch (error) {
        // Lock loss pauses the player; other tracking failures remain diagnosable.
        console.warn('Learner activity tracking failed:', error);
        return false;
      }
    },
    [demo, guest, evidence, isLearnerViewer, learnerSessionId, preview, lessonLease, onLeaseLost],
  );

  const handleProgress = useCallback((progress: InteractiveVideoProgress) => {
    // Player ticks may arrive at video-frame frequency. Persist/report at a
    // controlled cadence while still committing immediately when playback stops.
    const now = performance.now();
    if (progress.playing && now - lastProgressCommitRef.current < 400) {
      return;
    }
    const activePlaybackDelta = progress.playing && lastProgressCommitRef.current > 0
      ? Math.min(5, Math.max(0, (now - lastProgressCommitRef.current) / 1000))
      : 0;
    lastProgressCommitRef.current = now;
    if (progress.ended) finalProgressPending.current = true;
    if (resumeKey) {
      try {
        sessionStorage.setItem(resumeKey, JSON.stringify({
          currentTime: progress.currentTime,
          furthestWatchedTime: Math.max(progress.furthestWatchedTime, submissionEvidence.current?.furthestWatchedTime || 0),
        }));
      } catch { /* Regular progress saves still work. */ }
    }

    setEvidence((previous) => ({
      ...previous,
      currentTime: progress.currentTime,
      furthestWatchedTime: Math.max(
        previous.furthestWatchedTime,
        progress.furthestWatchedTime,
      ),
      activePlaybackSeconds: (previous.activePlaybackSeconds || 0) + activePlaybackDelta,
    }));
  }, [resumeKey]);

  const handleInteractionComplete = useCallback(
    (interaction: { id: string; type?: string; timestamp?: number; options?: Array<{ id: string; isExpectedOutcome?: boolean }> }, wasCorrect?: boolean, response?: { reviewStatus?: 'pending'; textAnswer?: string; selectedOptionId?: string; confidence?: 'low' | 'medium' | 'high'; matchedExpectedOutcome?: boolean; mediaTime?: number }, retrying = false) => {
      const completedAt = Date.now();
      const submissionId = crypto.randomUUID();
      const started = answerStarted.current.get(interaction.id);
      const answerSeconds = started === undefined ? undefined : Math.round((performance.now() - started) / 1000);
      answerStarted.current.set(interaction.id, performance.now());
      const attempt = (() => {
        const previous = submissionEvidence.current || evidence;
        const previousAttempt = previous.interactionAttempts[interaction.id];
        const attempt: InteractionAttemptEvidence = {
          interactionId: interaction.id,
          attempts: (previousAttempt?.attempts ?? 0) + 1,
          completed: !retrying || Boolean(previousAttempt?.completed),
          correct: wasCorrect,
          score:
            typeof wasCorrect === 'boolean'
              ? wasCorrect
                ? 1
                : 0
              : response?.reviewStatus === 'pending' ? undefined : previousAttempt?.score ?? 1,
          completedAt,
          prediction: interaction.type === 'prediction-pause' && response?.selectedOptionId
            ? {
                selectedOptionId: response.selectedOptionId,
                confidence: response.confidence,
                matchedExpectedOutcome: response.matchedExpectedOutcome,
                mediaTime: response.mediaTime,
              }
            : undefined,
          ...(response ? { response } : {}),
        };

        const nextEvidence = {
          ...previous,
          interactionAttempts: {
            ...previous.interactionAttempts,
            [interaction.id]: attempt,
          },
        };
        const nextEvaluation = evaluatePublishedVideoCompletion(deployment.manifest, nextEvidence);
        const manifestInteraction = deployment.manifest.interactions.find((item) => item.id === interaction.id);
        if (!retrying) setLastInteractionScorecard({
          title: manifestInteraction?.title || 'Interaction',
          pendingReview: response?.reviewStatus === 'pending',
          practice: Boolean(manifestInteraction?.payload.adaptivePractice?.enabled) || (manifestInteraction?.type === 'code' && !manifestInteraction.rule.graded),
          correct: wasCorrect,
          score: typeof attempt.score === 'number' ? Math.round(attempt.score * 100) : wasCorrect === false ? 0 : 100,
          lessonScore: Math.round(nextEvaluation.score.percent),
          passingScore: nextEvaluation.score.passingPercent,
          allInteractionsCompleted: nextEvaluation.interactions.missingRequiredInteractionIds.length === 0,
          lessonPassed: nextEvaluation.passed,
        });

        const updated = {
          ...nextEvidence,
          predictionEvents: interaction.type === 'prediction-pause' && response?.selectedOptionId
            ? [
                ...(previous.predictionEvents || []),
                {
                  event: 'prediction.selected' as const,
                  interactionId: interaction.id,
                  timestamp: completedAt,
                  mediaTime: response.mediaTime ?? interaction.timestamp ?? 0,
                  selectedOptionId: response.selectedOptionId,
                  confidence: response.confidence,
                  matchedExpectedOutcome: response.matchedExpectedOutcome,
                  attemptNumber: attempt.attempts,
                } satisfies PredictionAnalyticsEvent,
                {
                  event: 'prediction.locked' as const,
                  interactionId: interaction.id,
                  timestamp: completedAt,
                  mediaTime: response.mediaTime ?? interaction.timestamp ?? 0,
                  selectedOptionId: response.selectedOptionId,
                  confidence: response.confidence,
                  matchedExpectedOutcome: response.matchedExpectedOutcome,
                  attemptNumber: attempt.attempts,
                } satisfies PredictionAnalyticsEvent,
              ]
              : previous.predictionEvents,
        };
        submissionEvidence.current = updated;
        setEvidence(updated);
        return attempt;
      })();

      // State updates are synchronous enough for the attempt object itself; the
      // bridge's next state report will carry the aggregate completion evaluation.
      queueMicrotask(() => {
        if (isLearnerViewer) {
          if (!retrying) reporter.reportInteraction(attempt);
          const event: LearnerInteractionActivity = {
            event: 'completed',
            interactionId: interaction.id,
            interactionType: interaction.type,
            interactionTimestamp: interaction.timestamp,
            mediaTime: response?.mediaTime ?? interaction.timestamp ?? evidence.currentTime,
            eventAt: completedAt,
            submissionId,
            answerSeconds,
            attemptNumber: attempt.attempts,
            correct: wasCorrect,
            score: attempt.score,
            response,
          };
          void reportSessionActivity('interaction', attempt, event).then(async saved => {
            if (!saved && !await reportSessionActivity('interaction', attempt, event)) {
              setNoteError('This answer could not be saved. Check your connection before leaving.');
            }
          });
        }
      });
    },
    [evidence, deployment.manifest, isLearnerViewer, reportSessionActivity, reporter],
  );

  const handleInteractionPresented = useCallback((interaction: { id: string; type?: string; timestamp?: number }) => {
    if (!isLearnerViewer) return;
    answerStarted.current.set(interaction.id, performance.now());
    void reportSessionActivity('interaction', undefined, {
      event: 'presented',
      interactionId: interaction.id,
      interactionType: interaction.type,
      interactionTimestamp: interaction.timestamp,
      mediaTime: interaction.timestamp ?? evidence.currentTime,
      eventAt: Date.now(),
    });
  }, [evidence.currentTime, isLearnerViewer, reportSessionActivity]);

  const persistLearnerNote = async (text: string, timestamp: number, tag = 'important') => {
    setNoteError(null);
    if (preview || demo) {
      setLearnerNotes((previous) => [...previous, { id: `demo-note-${Date.now()}`, text: text.trim(), timestamp, tag, createdAt: Date.now() }]);
      return;
    }
    if (preview) {
      setLearnerNotes((current) => [...current, { id: `preview-note-${Date.now().toString(36)}`, timestamp: Math.round(timestamp), text: text.trim(), tag, color: 'yellow', createdAt: Date.now() }]);
      return;
    }
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const response = await fetch(`/api/learner-sessions/${encodeURIComponent(learnerSessionId)}/notes`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Lesson-Lease': lessonLease }, body: JSON.stringify({ text: text.trim(), timestamp }) });
      if (response.status === 409) onLeaseLost?.();
      const data = await response.json().catch(() => ({})) as { note?: VideoNote; message?: string };
      if (!response.ok || !data.note) throw new Error(data.message || 'Unable to save note.');
      setLearnerNotes((current) => [...current, data.note!]);
    } catch (error) {
      setNoteError(error instanceof Error ? error.message : 'Unable to save note.');
      throw error;
    }
  };

  const addLearnerNote = async () => {
    const text = window.prompt('Write a note for this moment');
    if (!text?.trim()) return;
    try {
      await persistLearnerNote(text, evidence.currentTime);
    } catch {
      // persistLearnerNote already exposes the failure in the Notes panel.
    }
  };

  useEffect(() => {
    if (preview || !isLearnerViewer) return;
    if (!auth.currentUser && !guest && !demo) return;

    submissionEvidence.current = evidence;
    const now = Date.now();
    if (!finalProgressPending.current && now - lastSessionActivityRef.current < 15_000) return;
    finalProgressPending.current = false;
    lastSessionActivityRef.current = now;
    void reportSessionActivity('progress');
  }, [evidence, isLearnerViewer, preview, guest, demo, reportSessionActivity]);

  useEffect(() => {
    if (preview || !isLearnerViewer) return;
    if (!completionReady) { completionReportedRef.current = false; return; }
    if (completionReportedRef.current) return;
    completionReportedRef.current = true;
    void (async () => {
      reporter.reportCompleted();
      const persisted = await reportSessionActivity('completed');
      if (!persisted) completionReportedRef.current = false;
      setAssessmentPreparationError(persisted ? null : 'Your latest progress could not be saved. Try saving again.');
    })();
  }, [completionReady, isLearnerViewer, preview, reportSessionActivity, reporter, assessmentRetry]);

  const learnerPanel = visiblePanels.length > 0 ? (
    <aside aria-label="Learner resources" className="min-w-0 overflow-hidden rounded-2xl border border-white/12 bg-[#101917]/90 shadow-[0_18px_45px_rgba(0,0,0,0.18)] backdrop-blur-sm lg:flex lg:max-h-[32rem] lg:flex-col">
      {visiblePanels.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 bg-white/[0.025] p-2 no-scrollbar">
          {([
            ['chapters', 'Chapters', deployment.projectSnapshot.bookmarks.length],
            ['summaries', 'Section summaries', deployment.projectSnapshot.publishing?.studyMaterials?.sectionSummaries?.length ?? 0],
            ['resources', 'Extra resources', deployment.projectSnapshot.publishing?.studyMaterials?.resources?.length ?? 0],
            ['captions', 'Captions', deployment.projectSnapshot.transcript?.length ?? 0],
            ['notes', 'Notes', learnerNotes.length],
          ] as const).filter(([id]) => visiblePanels.includes(id)).map(([id, label, count]) => (
            <button key={id} type="button" onClick={() => setActivePanel(id)} className={`min-h-10 min-w-20 shrink-0 rounded-lg px-3 text-xs font-extrabold transition sm:flex-1 ${activePanel === id ? 'bg-white text-[#111827]' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}>
              {label} <span className="ml-1 text-[10px] opacity-60">{count}</span>
            </button>
          ))}
        </div>
      )}
      {lastInteractionScorecard ? <div className="border-b border-white/10 bg-[#13201d] p-3" role="status" aria-label="Interaction scorecard">
        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-emerald-300">Response saved</p>
        <p className="mt-1 truncate text-sm font-extrabold text-white">{lastInteractionScorecard.title}</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[10px]">
          <span className="rounded-lg bg-white/10 px-2 py-1.5"><strong className="block text-sm text-white">{lastInteractionScorecard.pendingReview ? 'Pending review' : lastInteractionScorecard.practice ? 'Saved' : `${lastInteractionScorecard.score}%`}</strong>{lastInteractionScorecard.practice ? 'practice work' : 'response'}</span>
          <span className="rounded-lg bg-white/10 px-2 py-1.5"><strong className="block text-sm text-white">{lastInteractionScorecard.lessonScore}%</strong>lesson score</span>
          <span className="rounded-lg bg-white/10 px-2 py-1.5"><strong className={`block text-sm ${lastInteractionScorecard.lessonPassed ? 'text-emerald-300' : 'text-amber-300'}`}>{lastInteractionScorecard.lessonPassed ? 'PASS' : 'IN PROGRESS'}</strong>pass grade {lastInteractionScorecard.passingScore}%</span>
        </div>
        <p className="mt-2 text-[11px] text-white/65">{lastInteractionScorecard.lessonPassed ? 'Attentive completion verified: the watch and interaction requirements are satisfied.' : lastInteractionScorecard.allInteractionsCompleted ? 'All interactions answered. Continue watching until the watch requirement and pass grade are satisfied.' : 'Continue the lesson and complete every interaction to earn a final pass.'}</p>
        <div className="mt-3 border-t border-white/10 pt-3">
          <p className="mb-2 text-[10px] font-black uppercase tracking-[0.12em] text-white/45">Interaction scores</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {Object.values(evidence.interactionAttempts).filter((attempt) => attempt.completed).map((attempt) => {
              const scoredInteraction = deployment.manifest.interactions.find((item) => item.id === attempt.interactionId);
              return <div key={attempt.interactionId} className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-2 text-[10px]"><span className="min-w-0 truncate text-white/70">{scoredInteraction?.title || 'Interaction'}</span><strong className="shrink-0 text-emerald-300">{(attempt.response as { reviewStatus?: string } | undefined)?.reviewStatus === 'pending' ? 'Pending review' : `${Math.round((attempt.score ?? (attempt.correct === false ? 0 : 1)) * 100)}%`}</strong></div>;
            })}
          </div>
        </div>
      </div> : null}
      <div className="p-3 lg:min-h-0 lg:max-h-none lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-gutter:stable]">
        {activePanel === 'summaries' && <div className="space-y-3">{deployment.projectSnapshot.publishing?.studyMaterials?.lessonSummary && <article className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4"><h3 className="text-sm font-bold text-emerald-300">Lesson summary</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/75">{deployment.projectSnapshot.publishing.studyMaterials.lessonSummary}</p></article>}{!(deployment.projectSnapshot.publishing?.studyMaterials?.sectionSummaries?.length) && <p className="p-4 text-sm text-white/60">No section summaries available for this lesson.</p>}{[...(deployment.projectSnapshot.publishing?.studyMaterials?.sectionSummaries ?? [])].sort((a, b) => a.startTime - b.startTime).map(section => <article key={section.id} className={`rounded-xl border p-4 ${evidence.currentTime >= section.startTime && evidence.currentTime < section.endTime ? 'border-emerald-400/40 bg-emerald-400/10' : 'border-white/10 bg-black/20'}`}><p className="font-mono text-xs text-emerald-300">{formatTime(section.startTime)} - {formatTime(section.endTime)}</p><h3 className="mt-2 text-sm font-bold">{section.title}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/75">{section.summary}</p><button type="button" onClick={() => playerRef.current?.seek(section.startTime)} className="mt-3 min-h-11 rounded-lg bg-white/10 px-3 text-xs font-bold" aria-label={`Jump to ${section.title}`}>Jump to section</button></article>)}</div>}
        {activePanel === 'resources' && <div className="space-y-3">{!(deployment.projectSnapshot.publishing?.studyMaterials?.resources?.length) && <p className="p-4 text-sm text-white/60">No extra resources available for this lesson.</p>}{[...(deployment.projectSnapshot.publishing?.studyMaterials?.resources ?? [])].sort((a, b) => a.startTime - b.startTime).map(resource => <article key={resource.id} className={`rounded-xl border p-4 ${evidence.currentTime >= resource.startTime && evidence.currentTime < resource.endTime ? 'border-emerald-400/40 bg-emerald-400/10' : 'border-white/10 bg-black/20'}`}><p className="font-mono text-xs text-emerald-300">{formatTime(resource.startTime)} - {formatTime(resource.endTime)}</p><h3 className="mt-2 break-words text-sm font-bold">{resource.title}</h3>{resource.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-white/65">{resource.description}</p>}<div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => playerRef.current?.seek(resource.startTime)} className="min-h-11 rounded-lg bg-white/10 px-3 text-xs font-bold" aria-label={`Jump to ${resource.title}`}>Jump to section</button>{resource.kind === 'link' && safeResourceUrl(resource.url) ? <a href={safeResourceUrl(resource.url)!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-emerald-400/15 px-3 text-xs font-bold text-emerald-300">Open resource <span className="sr-only">{resource.title} (opens in a new tab)</span></a> : <span className="text-xs text-white/50">Resource unavailable</span>}</div></article>)}</div>}
        {activePanel === 'chapters' && learnerExperience.showChapters && (
          <div className="space-y-2">
            {deployment.projectSnapshot.bookmarks.length === 0 ? <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No chapters available for this lesson.</p> : [...deployment.projectSnapshot.bookmarks].sort((a, b) => a.timestamp - b.timestamp).map((bookmark) => <button key={bookmark.id} type="button" onClick={() => playerRef.current?.seek(bookmark.timestamp)} className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:bg-white/10"><span className="min-w-0 truncate text-sm font-bold">{bookmark.label}</span><span className="shrink-0 text-xs font-extrabold text-white/55">{formatTime(bookmark.timestamp)}</span></button>)}
          </div>
        )}
        {activePanel === 'captions' && learnerExperience.showCaptions && (
          <div className="space-y-2">
            {(deployment.projectSnapshot.transcript ?? []).length === 0 ? <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No captions available for this lesson.</p> : deployment.projectSnapshot.transcript?.map((segment, index) => <button key={segment.id ?? `${segment.startTime}-${index}`} type="button" onClick={() => playerRef.current?.seek(segment.startTime)} className={`w-full rounded-xl border p-3 text-left transition ${evidence.currentTime >= segment.startTime && evidence.currentTime <= segment.endTime ? 'border-[#fc7303]/60 bg-[#fc7303]/20' : 'border-white/10 bg-black/20 hover:bg-white/10'}`}><span className="text-xs font-extrabold text-white/50">{formatTime(segment.startTime)} - {formatTime(segment.endTime)}</span><p className="mt-1 text-sm leading-relaxed text-white/85">{segment.text}</p></button>) ?? null}
          </div>
        )}
        {activePanel === 'notes' && learnerExperience.showNotes && (
          <div className="space-y-2">
            {learnerExperience.allowNotes && <button type="button" onClick={() => void addLearnerNote()} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-3 text-xs font-extrabold text-white"><FileText size={14} /> Add note at {formatTime(evidence.currentTime)}</button>}
            {noteError && <p className="rounded-xl border border-red-300/20 bg-red-950/30 p-3 text-xs text-red-200">{noteError}</p>}
            {learnerNotes.length === 0 ? <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No notes yet. Add a note while watching.</p> : [...learnerNotes].sort((a, b) => a.timestamp - b.timestamp).map((note) => <button key={note.id} type="button" onClick={() => playerRef.current?.seek(note.timestamp)} className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:bg-white/10"><span className="text-xs font-extrabold text-white/50">{formatTime(note.timestamp)}</span><p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-white/85">{note.text}</p></button>)}
          </div>
        )}
      </div>
    </aside>
  ) : null;

  return (
    <main className={`min-h-[100dvh] w-full overflow-x-hidden ${assessmentInProgress ? 'bg-[#eef3f0] text-slate-900' : 'bg-[radial-gradient(circle_at_50%_-10%,#20352f_0%,transparent_42rem),linear-gradient(180deg,#0b0f14_0%,#0a1011_100%)] text-white'}`}>
      <div className="mx-auto w-full max-w-[1500px] px-0 py-0 sm:px-5 sm:py-4 lg:px-6 lg:py-5">
        {noteError && <p role="alert" className="bg-red-950 p-3 text-sm text-red-100">{noteError}</p>}
        {guest && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#193b30] p-4 text-sm"><p>You are learning as a guest. Save your progress before leaving this browser.</p><button onClick={() => navigate(`/auth/sign-in?returnTo=${encodeURIComponent(`/embed/${deployment.id}`)}` as AppRoute)} className="rounded-xl bg-white px-4 py-2 font-bold text-[#193b30]">Save progress / Sign in</button></div>}
        <header className="flex flex-col gap-2 px-4 py-3 sm:px-0 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            {user && !guest && !demo && !preview && <button type="button" aria-label={`Open account for ${avatarName}`} title={avatarName} onClick={() => navigate('/app/account')} className="grid size-10 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full bg-emerald-100 text-sm font-bold text-emerald-900">
              {photoURL && !avatarFailed ? <img src={photoURL} alt="" onError={() => setAvatarFailed(true)} className="size-full object-cover" /> : avatarName.trim().charAt(0).toUpperCase()}
            </button>}
            <div className="min-w-0"><p className={`text-xs font-bold uppercase tracking-widest ${assessmentInProgress ? 'text-emerald-700' : 'text-emerald-300'}`}>Your learning journey</p><h1 className="mt-1 text-lg font-bold sm:text-2xl">{deployment.manifest.project.title}</h1><p className={`hidden text-sm sm:block ${assessmentInProgress ? 'text-slate-600' : 'text-white/60'}`}>Watch, practise, and put your understanding to the test.</p></div></div>
          {!assessmentInProgress && <section aria-label="Lesson progress" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/65">
            <strong className="text-emerald-300">{evaluation.completed ? 'Lesson complete' : `${Math.round(evaluation.watch.percent)}% watched`}</strong>
            <span>{evaluation.interactions.requiredCompleted} of {evaluation.interactions.requiredTotal} required checkpoints complete</span>
          </section>}
        </header>
        <div className="grid items-start gap-3 lg:gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className={assessmentInProgress ? "hidden" : "min-w-0"}>
            <InteractiveVideoPlayer
              ref={playerRef}
              project={deployment.projectSnapshot}
              aiDeploymentId={deployment.id}
              preparedAIPreview={demo || guest}
              mode="learner"
              interactionPortalTarget={interactionPortalTarget}
              onProgressChange={handleProgress}
              onInteractionPresented={handleInteractionPresented}
              onInteractionRetry={(interaction, response) => handleInteractionComplete(interaction, false, response, true)}
              onInteractionComplete={handleInteractionComplete}
              onSaveNote={(note) => persistLearnerNote(note.text, note.timestamp, note.tag)}
              onAskAITutor={askAIEnabled ? () => {
                playerRef.current?.pause();
                setIsAskAIOpen(true);
              } : undefined}
              fullscreenOverlay={
                <OnDemandAIQAModal deploymentId={deployment.id} settings={deployment.projectSnapshot.publishing?.aiQA} preparedPreview={demo || guest}
                  inline
                  isOpen={isAskAIOpen}
                  onClose={() => setIsAskAIOpen(false)}
                  onResumeVideo={() => void playerRef.current?.play()}
                  currentTime={evidence.currentTime}
                  videoTitle={deployment.projectSnapshot.title}
                  videoDescription={deployment.projectSnapshot.description}
                  transcript={deployment.projectSnapshot.transcript}
                />
              }
              playerIdentity={(
                <div className="hidden min-w-0 items-center gap-2 whitespace-nowrap sm:flex text-[10px] leading-none text-white/65 sm:text-[11px]">
                  <span className="max-w-[9rem] truncate">By <strong className="text-white/90">{deployment.creatorName || 'VLearn creator'}</strong></span>
                  <a href="https://vlearn.cogverseai.com" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-[#e36300] bg-[#fc7303] px-2 py-1 font-black text-white shadow-[0_0_12px_rgba(252,115,3,0.28)] transition hover:border-[#c95719] hover:bg-[#e36300]"><VLearnLogoMark size={12} /> VLearn Studio</a>
                </div>
              )}
              fullscreenStatusPanel={(
                <div className="mt-0 grid w-full max-w-none min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-white/10 bg-[linear-gradient(90deg,#111820_0%,#13201d_50%,#111820_100%)] px-3 py-2 text-[10px] text-white/65 sm:gap-3 sm:px-5 sm:text-[11px]">
                  <span className="truncate">{deployment.manifest.project.title} · v{deployment.manifest.project.versionLabel}</span>
                  <div className="justify-self-center text-center">{!guest && deployment.manifest.certification?.enabled && <span className="inline-flex items-center justify-center rounded-full border border-emerald-300/35 bg-emerald-400/10 px-2.5 py-1 font-black text-emerald-300">Assessment enabled</span>}</div>
                  <div className="flex shrink-0 items-center justify-self-end gap-2 sm:gap-3"><span>{Math.round(evaluation.watch.percent)}% watched</span><span>{evaluation.score.availablePoints > 0 ? Math.round(evaluation.score.percent) : 0}% score</span>{evaluation.requirementsSatisfied && <span className="font-bold text-emerald-400">Complete</span>}</div>
                </div>
              )}
              playerNotice={undefined /* Assessment status is shown outside the player controls. */ /* deployment.manifest.certification?.enabled ? (
                <span className="hidden max-w-52 shrink-0 truncate items-center rounded-full border border-[#ffb27a] bg-[#fc7303] px-2 py-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(252,115,3,0.3)] sm:flex sm:ml-auto" title="Complete the video to unlock a graded assessment.">
                  🏆 Assessment unlocks on completion
                </span>
              ) : undefined */}
              showCaptionsControl={learnerExperience.showCaptions}
              overlayControls={false}
              autoHideControls
              fitViewport={false}
              className="w-full rounded-none border border-slate-400/50 shadow-none sm:shadow-[0_24px_80px_rgba(0,0,0,0.42)]"
            />
          </div>
          <aside aria-label="Learning journey" className={assessmentInProgress ? "mx-auto w-full max-w-4xl space-y-4 px-3 sm:px-0 lg:col-span-2" : "space-y-4 px-3 sm:px-0"}>
            <div ref={setInteractionPortalTarget} className={assessmentInProgress ? 'hidden' : 'min-w-0 empty:hidden lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto lg:overscroll-contain'} />
            {assessmentPreparationError && <div role="alert" className="rounded-xl border border-amber-300/25 bg-amber-950/20 p-4 text-sm text-amber-100">{assessmentPreparationError}<button type="button" onClick={() => { completionReportedRef.current = false; setAssessmentPreparationError(null); setAssessmentRetry(value => value + 1); }} className="mt-3 block min-h-11 rounded-xl bg-white/10 px-4 font-bold">Retry saving progress</button></div>}
            {!demo && !guest && deployment.manifest.certification?.enabled && <CertificationAssessment deploymentId={deployment.id} lessonLease={lessonLease} onLeaseLost={onLeaseLost} onAttemptChange={setAssessmentInProgress} progressRevision={progressRevision} />}
            {!assessmentInProgress && askAIEnabled && <button type="button" onClick={() => { playerRef.current?.pause(); setIsAskAIOpen(true); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-4 text-sm font-bold"><Bot size={17} />Ask your AI tutor</button>}
          </aside>
          {!assessmentInProgress && learnerPanel && <details className="min-w-0 px-3 pb-4 sm:px-0 lg:col-start-1"><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-white/80">Transcript, notes & study tools</summary><section aria-label="Lesson study tools">{learnerPanel}</section></details>}
        </div>

        <div className="hidden">
          <span className="truncate">
            {deployment.manifest.project.title} · v{deployment.manifest.project.versionLabel}
          </span>

          <div className="justify-self-center text-center">
            {!demo && !guest && deployment.manifest.certification?.enabled && <span className="inline-flex items-center justify-center rounded-full border border-emerald-300/35 bg-emerald-400/10 px-2.5 py-1 font-black text-emerald-300">Assessment enabled</span>}
          </div>

          <div className="flex shrink-0 items-center justify-self-end gap-2 sm:gap-3">
            <span>{Math.round(evaluation.watch.percent)}% watched</span>
            <span>{evaluation.score.availablePoints > 0 ? Math.round(evaluation.score.percent) : 0}% score</span>
            {evaluation.requirementsSatisfied && (
              <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                <CheckCircle2 size={13} />
                Complete
              </span>
            )}
          </div>
        </div>
        {!assessmentInProgress && revealedPrediction && <section className="mt-4 overflow-hidden rounded-2xl border border-violet-300/25 bg-gradient-to-r from-violet-950/65 to-[#14231f] p-5 shadow-[0_16px_40px_rgba(76,29,149,0.24)]"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-violet-200">Prediction revealed</p><h2 className="mt-2 text-lg font-black text-white">What actually happens</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-violet-50/85">{revealedPrediction.revealMessage || 'Now compare your prediction with what happens next.'}</p></section>}
        {demo && evaluation.completed && <section className="mt-4 rounded-2xl border border-emerald-300/25 bg-emerald-950/35 p-5 shadow-[0_16px_40px_rgba(16,185,129,0.12)]"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-300">Demo complete</p><h2 className="mt-1 text-lg font-black">Nice work exploring this lesson.</h2><p className="mt-2 text-sm leading-relaxed text-white/70">Your demo score is kept on this device. Create an account to build and track your own interactive lessons.</p><button type="button" onClick={() => { window.history.pushState({}, '', '/auth/register'); window.dispatchEvent(new PopStateEvent('popstate')); }} className="mt-4 min-h-10 rounded-xl bg-[#fc7303] px-4 text-xs font-black text-white">Create a free account</button></section>}
        {!demo && !guest && deployment.manifest.certification?.enabled && videoFinished && !assessmentReady && <section aria-label="Assessment requirements" className="mt-4 rounded-2xl border border-amber-300/25 bg-amber-950/20 p-5">
          <h2 className="font-bold text-amber-200">Complete these requirements to open your assessment</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-white/80">
            {!evaluation.watch.satisfied && <li>Watch at least {evaluation.watch.requiredPercent}% of the video. You have watched {Math.round(evaluation.watch.percent)}%.</li>}
            {!evaluation.score.satisfied && <li>Earn at least {evaluation.score.passingPercent}% on the lesson questions. Your current score is {Math.round(evaluation.score.percent)}%. Retake the lesson questions to qualify.</li>}
            {!evaluation.interactions.satisfied && <li>Complete the remaining {evaluation.interactions.requiredTotal - evaluation.interactions.requiredCompleted} required interaction(s).</li>}
          </ul>
          <button type="button" onClick={() => { playerRef.current?.seek(0); void playerRef.current?.play(); }} className="mt-4 rounded-xl bg-[#fc7303] px-4 py-2 text-sm font-bold text-white">Retake lesson</button>
        </section>}
      </div>
    </main>
  );
}
