import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import type { InteractionAttemptEvidence, LearnerRuntimeEvidence } from '../../../../../packages/domain/src/publishing';
import { evaluatePublishedVideoCompletion } from '../../../../../packages/domain/src/publishing';
import type { InteractiveVideoProject } from '../../../../../packages/domain/src/project/types';
import { useEmbedRuntimeBridge } from '../../../../../packages/runtimes/video/src/embed';
import { InteractiveVideoPlayer, type InteractiveVideoPlayerHandle, type InteractiveVideoProgress } from '../creator/components/editor/player/VideoPlayer';

const empty = (): LearnerRuntimeEvidence => ({ currentTime: 0, furthestWatchedTime: 0, activePlaybackSeconds: 0, interactionAttempts: {} });
import { type LmsLaunch } from '../../../../../packages/infrastructure/src/client/lmsLaunch';
export { readLmsLaunch } from '../../../../../packages/infrastructure/src/client/lmsLaunch';

export function LmsPlayerScreen({ deploymentId, launch }: { deploymentId: string; launch: LmsLaunch }) {
  const [deployment, setDeployment] = useState<PublishedDeployment | null>(null);
  const [evidence, setEvidence] = useState<LearnerRuntimeEvidence>(empty);
  const [error, setError] = useState('');
  const [gradeAvailable, setGradeAvailable] = useState(false);
  const headers = useMemo(() => ({ Authorization: `Bearer ${launch.token}`, 'Content-Type': 'application/json' }), [launch.token]);
  useEffect(() => {
    let cancelled = false;
    const endpoint = launch.mode === 'lti' ? '/api/lti/session' : `/api/scorm/deployments/${encodeURIComponent(deploymentId)}/runtime`;
    void fetch(endpoint, { headers }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to launch this LMS lesson.');
      if (data.deployment.id !== deploymentId) throw new Error('The LMS session belongs to a different lesson.');
      if (cancelled) return;
      setDeployment(data.deployment);
      setEvidence(data.evidence || empty());
      setGradeAvailable(Boolean(data.gradeSyncAvailable));
    }).catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Unable to launch this lesson.'); });
    return () => { cancelled = true; };
  }, [deploymentId, headers, launch.mode]);

  if (!deployment) return <main className="flex min-h-screen items-center justify-center bg-[#101816] p-6 text-white"><p role={error ? 'alert' : 'status'}>{error || 'Opening your LMS lesson...'}</p></main>;
  return <LmsLessonRuntime key={`${deploymentId}:${launch.token}`} deployment={deployment} initialEvidence={evidence} launch={launch} gradeAvailable={gradeAvailable} />;
}

function LmsLessonRuntime({ deployment, initialEvidence, launch, gradeAvailable }: { deployment: PublishedDeployment; initialEvidence: LearnerRuntimeEvidence; launch: LmsLaunch; gradeAvailable: boolean }) {
  const [evidence, setEvidence] = useState(initialEvidence);
  const [error, setError] = useState('');
  const [gradeStatus, setGradeStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [restored, setRestored] = useState(launch.mode !== 'scorm');
  const evidenceRef = useRef(evidence);
  evidenceRef.current = evidence;
  const player = useRef<InteractiveVideoPlayerHandle | null>(null);
  const lastProgress = useRef(0);
  const lastGrade = useRef('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${launch.token}`, 'Content-Type': 'application/json' }), [launch.token]);
  const evaluation = useMemo(() => evaluatePublishedVideoCompletion(deployment.manifest, evidence), [deployment, evidence]);
  const restore = useCallback((value: LearnerRuntimeEvidence) => {
    setEvidence(value);
    setRestored(true);
    player.current?.restoreProgress(value.currentTime, value.furthestWatchedTime, value.interactionAttempts);
  }, []);
  const reporter = useEmbedRuntimeBridge({ enabled: launch.mode === 'scorm', reportingEnabled: restored, manifestId: deployment?.manifest.manifestId || '', projectId: deployment?.manifest.project.id || '', evidence, evaluation, onRestore: restore });

  useEffect(() => {
    if (deployment) player.current?.restoreProgress(evidenceRef.current.currentTime, evidenceRef.current.furthestWatchedTime, evidenceRef.current.interactionAttempts);
  }, [deployment]);

  const save = useCallback(async (syncGrade = false) => {
    if (launch.mode !== 'lti' || !deployment) return;
    setSaving(true);
    try {
      const response = await fetch('/api/lti/activity', { method: 'POST', headers, body: JSON.stringify({ evidence: evidenceRef.current, syncGrade }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Unable to save LMS progress.');
      setError('');
      if (syncGrade) setGradeStatus(data.gradeSync === 'sent' ? 'Grade sent to your LMS.' : data.gradeSync === 'failed' ? 'Progress saved. Grade sync failed; retry below.' : data.gradeSync === 'pending' ? 'Progress saved. Grade sync is busy; retry below.' : 'Progress saved. Grade sync is unavailable for this launch.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save LMS progress.'); }
    finally { setSaving(false); }
  }, [deployment, headers, launch.mode]);

  useEffect(() => {
    if (launch.mode !== 'lti' || !deployment) return;
    const timer = window.setInterval(() => { void save(false); }, 15000);
    const flush = () => { void fetch('/api/lti/activity', { method: 'POST', headers, keepalive: true, body: JSON.stringify({ evidence: evidenceRef.current, syncGrade: false }) }).catch(() => {}); };
    const visibility = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    return () => { window.clearInterval(timer); window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', visibility); };
  }, [deployment, headers, launch.mode, save]);

  useEffect(() => {
    if (!evaluation?.completed) return;
    const key = `${evaluation.completed}:${evaluation.score.percent}`;
    if (key === lastGrade.current) return;
    lastGrade.current = key;
    if (launch.mode === 'lti') void save(true);
    else reporter.reportCompleted();
  }, [evaluation, launch.mode, reporter, save]);

  const progress = useCallback((value: InteractiveVideoProgress) => {
    if (!restored) return;
    const now = Date.now();
    const delta = value.playing && lastProgress.current ? Math.min(2, Math.max(0, (now - lastProgress.current) / 1000)) : 0;
    lastProgress.current = now;
    const previous = evidenceRef.current;
    const next = { ...previous, currentTime: value.currentTime, furthestWatchedTime: Math.max(previous.furthestWatchedTime, value.furthestWatchedTime), activePlaybackSeconds: (previous.activePlaybackSeconds || 0) + delta };
    evidenceRef.current = next;
    setEvidence(next);
    if (value.ended) void save(false);
  }, [restored, save]);


  return <main className="min-h-screen bg-[#101816] p-3 text-white sm:p-6">
    <div className="mx-auto max-w-6xl"><h1 className="mb-3 text-xl font-bold">{deployment.manifest.project.title}</h1>
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-950 p-3">{error}</p>}
      {deployment.manifest.certification?.enabled && <p className="mb-3 text-sm text-amber-200">This LMS player tracks lesson checkpoints. Certification assessments require the VLearn learner portal.</p>}
      {!restored && <p role="status" className="mb-3 text-sm">Restoring your LMS progress...</p>}
      <div inert={!restored}><InteractiveVideoPlayer ref={player} project={deployment.projectSnapshot as InteractiveVideoProject} mode="learner" onProgressChange={progress} onInteractionComplete={(interaction, correct, response) => {
        const attempt: InteractionAttemptEvidence = { interactionId: interaction.id, attempts: (evidenceRef.current.interactionAttempts[interaction.id]?.attempts || 0) + 1, completed: true, ...(typeof correct === 'boolean' ? { correct, score: correct ? 1 : 0 } : {}), ...(response ? { response } : {}) };
        setEvidence(previous => ({ ...previous, interactionAttempts: { ...previous.interactionAttempts, [interaction.id]: attempt } }));
        reporter.reportInteraction(attempt);
      }} /></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><p role="status">{Math.round(evaluation.watch.percent)}% watched · {evaluation.interactions.requiredCompleted}/{evaluation.interactions.requiredTotal} required checkpoints · {evaluation.completed ? 'Completed' : 'In progress'}</p>
        {launch.mode === 'lti' && <button disabled={saving} onClick={() => void save(gradeAvailable)} className="rounded-xl bg-[#fc7303] px-4 py-2 font-bold disabled:opacity-50">{saving ? 'Saving…' : gradeAvailable ? 'Save and sync grade' : 'Save progress'}</button>}
      </div>{gradeStatus && <p role="status" className="mt-3 text-sm">{gradeStatus}</p>}
    </div>
  </main>;
}
