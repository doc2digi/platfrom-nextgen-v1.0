import { AssessmentRunner } from './AssessmentRunner';
import { type LearnerAssessmentQuestion, type AssessmentResponse } from './AssessmentQuestionInput';
import { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Clock3, Loader2, LockKeyhole } from 'lucide-react';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';
import { EarnedCertificate } from './CertificateDocument';

type Question = LearnerAssessmentQuestion;
type Eligibility = { eligible: boolean; requirements: { watchTime: { complete: boolean; watchedSeconds: number; requiredSeconds: number; percent?: number; requiredPercent?: number }; checkpoints: { complete: boolean; completed: number; required: number }; score?: { complete: boolean; required: boolean; percent: number; requiredPercent: number } } };
type Result = { score: number; passed: boolean; certificateId?: string | null; pointsEarned?: number; pointsPossible?: number; bloomBreakdown?: Record<string, { earned: number; possible: number; percent: number }> };
const label = (level = 'understand') => `${level[0].toUpperCase()}${level.slice(1)}`;
const time = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;
async function request(url: string, body?: unknown, method = 'POST', lease = '') { const token = await auth.currentUser?.getIdToken(); const response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Lesson-Lease': lease }, ...(body ? { body: JSON.stringify(body) } : {}) }); const data = await response.json(); if (!response.ok) throw new Error(data.error === 'CERTIFICATION_NOT_ENABLED' ? 'Only learners can view this assessment. Please log in with a learner profile.' : data.error || 'Request failed'); return data; }

export function CertificationAssessment({ deploymentId, lessonLease = '', onLeaseLost, onAttemptChange, progressRevision = 0 }: { deploymentId: string; lessonLease?: string; onLeaseLost?: () => void; progressRevision?: number; onAttemptChange?: (active: boolean) => void }) {
  const { userProfile } = useAuth();
  const [needsName, setNeedsName] = useState(false);
  const requestEpoch = useRef(0);
  const mutationPending = useRef(false);
  const [hydratedAttemptId, setHydratedAttemptId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'failed'>('saved');
  const [saveRetry, setSaveRetry] = useState(0);
  const [focusLossCount, setFocusLossCount] = useState(0);
  const draftRevision = useRef(0);
  const autoSubmitted = useRef<string | null>(null);

  const [attempt, setAttempt] = useState<{ attemptId: string; expiresAt: number; questions: Question[]; draftResponses?: Record<string, AssessmentResponse>; draftRevision?: number; focusLossCount?: number } | null>(null); const [responses, setResponses] = useState<Record<string, AssessmentResponse>>({}); const [result, setResult] = useState<Result | null>(null); const [eligibility, setEligibility] = useState<Eligibility | null>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [now, setNow] = useState(Date.now()); const [loading, setLoading] = useState(true); const [canRetake, setCanRetake] = useState(false); const [availableAt, setAvailableAt] = useState(0); const [retry, setRetry] = useState(0);
  useEffect(() => { let cancelled = false; const load = () => { if (mutationPending.current) return; const epoch = requestEpoch.current; return void request(`/api/certification/${encodeURIComponent(deploymentId)}/status`, undefined, 'GET').then(data => { if (!cancelled && epoch === requestEpoch.current) { setError(null); setAttempt(data.attempt || null); setResult(data.attempt ? null : data.result); setEligibility(data.eligibility || null); setCanRetake(data.canRetake); setAvailableAt(data.availableAt); } }).catch(reason => { if (!cancelled && epoch === requestEpoch.current) { setEligibility(null); setError(reason.message || 'Unable to load assessment.'); } }).finally(() => !cancelled && setLoading(false)); }; setLoading(true); load(); const id = window.setInterval(load, 10_000); return () => { cancelled = true; window.clearInterval(id); }; }, [deploymentId, retry, progressRevision]);
  useEffect(() => { onAttemptChange?.(Boolean(attempt)); }, [attempt, onAttemptChange]);
  useEffect(() => { if (!attempt && !(availableAt > now)) return; const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id); }, [attempt, availableAt]);
  useEffect(() => {
    if (!attempt || hydratedAttemptId === attempt.attemptId) return;
    setResponses(attempt.draftResponses || {}); draftRevision.current = attempt.draftRevision || 0;
    setFocusLossCount(attempt.focusLossCount || 0); setSaveStatus('saved'); setHydratedAttemptId(attempt.attemptId); setNow(Date.now());
  }, [attempt, hydratedAttemptId]);
  useEffect(() => {
    if (!attempt || hydratedAttemptId !== attempt.attemptId || Date.now() >= attempt.expiresAt || busy) return;
    let cancelled = false;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      const revision = ++draftRevision.current;
      void request(`/api/certification/attempts/${encodeURIComponent(attempt.attemptId)}/draft`, { responses, revision, focusLossCount }, 'PUT', lessonLease).then(() => { if (!cancelled) setSaveStatus('saved'); }).catch(reason => { if (!cancelled) { setSaveStatus('failed'); if (reason.message === 'LESSON_OPEN_ELSEWHERE') onLeaseLost?.(); } });
    }, Math.min(500, Math.max(0, attempt.expiresAt - Date.now() - 250)));
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [attempt?.attemptId, hydratedAttemptId, responses, focusLossCount, saveRetry, lessonLease, busy]);
  const start = async () => { if (!confirmedFullName(userProfile)) { setNeedsName(true); return; } requestEpoch.current += 1; mutationPending.current = true; setBusy(true); setError(null); try { setAttempt(await request(`/api/certification/${encodeURIComponent(deploymentId)}/start`, undefined, 'POST', lessonLease)); setResult(null); setResponses({}); } catch (e) { if (e instanceof Error && e.message === 'LESSON_OPEN_ELSEWHERE') onLeaseLost?.(); setError(e instanceof Error ? e.message : 'Unable to start assessment.'); setRetry(value => value + 1); } finally { mutationPending.current = false; setBusy(false); } };
  const submit = async () => { if (!attempt || mutationPending.current) return; requestEpoch.current += 1; mutationPending.current = true; setBusy(true); setError(null); try { setResult(await request(`/api/certification/attempts/${encodeURIComponent(attempt.attemptId)}/submit`, { responses: Object.fromEntries(attempt.questions.map(question => [question.id, responses[question.id] ?? ''])) }, 'POST', lessonLease)); setAttempt(null); setRetry(value => value + 1); } catch (e) { if (e instanceof Error && e.message === 'LESSON_OPEN_ELSEWHERE') onLeaseLost?.(); setError(e instanceof Error ? e.message : 'Unable to submit assessment.'); } finally { mutationPending.current = false; setBusy(false); } };
  useEffect(() => {
    if (!attempt || busy || now < attempt.expiresAt || autoSubmitted.current === attempt.attemptId) return;
    autoSubmitted.current = attempt.attemptId;
    void submit();
  }, [attempt, now, busy]);
  if (loading && !eligibility && !attempt && !result) return <p role="status" className="rounded-2xl border border-white/10 bg-[#141c1a] p-5 text-sm text-white/70">Loading assessment…</p>;
  if (error && !eligibility && !attempt && !result) return <section className="rounded-2xl border border-white/10 bg-[#141c1a] p-5"><p role="alert">{error}</p><button type="button" className="mt-3 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#09251d]" onClick={() => setRetry(value => value + 1)}>Try again</button></section>;
  if (result) return <section className={`rounded-2xl border p-5 ${result.passed ? 'border-emerald-400/30 bg-emerald-950/30' : 'border-amber-400/30 bg-amber-950/20'}`}><Award className={result.passed ? 'text-emerald-300' : 'text-amber-300'} /><h2 className="mt-3 text-lg font-black">{result.passed ? 'Assessment passed' : 'Assessment result'}</h2><p className="mt-1 text-sm text-white/75">Overall score: {result.score}% · {result.pointsPossible !== undefined ? `${result.pointsEarned ?? 0}/${result.pointsPossible} points` : 'Score recorded'} · {result.passed ? 'Pass' : 'Not passed'}</p>{Object.keys(result.bloomBreakdown || {}).length > 0 && <div className="mt-4 rounded-xl bg-black/20 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-white/50">Bloom performance</p>{Object.entries(result.bloomBreakdown || {}).map(([level, value]) => <div key={level} className="mt-3"><p className="flex justify-between text-sm"><span>{label(level)}</span><strong>{value.percent}%</strong></p><progress aria-label={`${label(level)} performance`} value={value.percent} max={100} className="mt-1 h-1.5 w-full accent-emerald-400" /></div>)}</div>}{result.certificateId && <EarnedCertificate certificateId={result.certificateId} />}{canRetake && <button disabled={busy || availableAt > now} onClick={() => void start()} className="mt-4 rounded-xl bg-emerald-500 px-4 py-3 text-xs font-bold text-[#09251d] disabled:opacity-60">Retake assessment</button>}</section>;
  if ((needsName || attempt) && !confirmedFullName(userProfile)) return <AccountDetailsForm requireFullName />;
  if (!attempt) {
    const locked = !eligibility?.eligible;
    const requirements = eligibility?.requirements;
    return <section aria-label="Final assessment" className="rounded-2xl border border-white/10 bg-[#141c1a] p-5">
      <p className={`flex items-center gap-2 text-xs font-bold uppercase tracking-widest ${locked ? 'text-amber-300' : 'text-emerald-300'}`}>{locked ? <LockKeyhole size={14} /> : <CheckCircle2 size={14} />}{locked ? 'Locked assessment' : 'Unlocked assessment'}</p>
      <h2 className="mt-3 text-lg font-bold">Your final assessment</h2>
      <p className="mt-2 text-sm leading-relaxed text-white/60">{locked ? 'Watch the lesson and complete your checkpoints. Your assessment unlocks when your saved progress qualifies.' : 'You have met the lesson requirements. Take a moment, then show what you learned.'}</p>
      {requirements ? <div className="mt-4 space-y-3">
        <Requirement complete={requirements.watchTime.complete} title="Required watch-time" detail={`${time(requirements.watchTime.watchedSeconds)} / ${time(requirements.watchTime.requiredSeconds)}${requirements.watchTime.complete ? ' complete' : ''}`} value={requirements.watchTime.watchedSeconds} target={requirements.watchTime.requiredSeconds} />
        {requirements.watchTime.requiredPercent !== undefined && <p className="text-xs text-white/50">Watch at least {requirements.watchTime.requiredPercent}% and reach the end. Verified coverage: {Math.round(requirements.watchTime.percent ?? 0)}%.</p>}
        <Requirement complete={requirements.checkpoints.complete} title="Required checkpoints" detail={`${requirements.checkpoints.completed} / ${requirements.checkpoints.required} complete`} value={requirements.checkpoints.completed} target={requirements.checkpoints.required} />
        {requirements.score?.required && <Requirement complete={requirements.score.complete} title="Checkpoint pass mark" detail={`${Math.round(requirements.score.percent)}% / ${requirements.score.requiredPercent}%${requirements.score.complete ? ' complete' : ''}`} value={requirements.score.percent} target={requirements.score.requiredPercent} />}
      </div> : <p className="mt-4 text-sm text-amber-200">Waiting for verified lesson progress.</p>}
      <p className="mt-4 text-xs text-white/45">Verified from your saved lesson progress. Updates automatically.</p>
      {!locked && <p className="mt-2 text-xs text-white/60">Answers save automatically. The timer continues if you leave; submitting ends this attempt.</p>}
      <button type="button" onClick={() => void start()} disabled={locked || busy} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold text-[#09251d] transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-white/40">{busy ? <Loader2 size={15} className="animate-spin" /> : locked ? <LockKeyhole size={15} /> : <Award size={15} />}Start assessment</button>
      {error && <p role="alert" className="mt-3 text-xs font-bold text-rose-300">{error}</p>}
    </section>;
  }
  const seconds = Math.max(0, Math.ceil((attempt.expiresAt - now) / 1000));
  return <div><AssessmentRunner key={attempt.attemptId} questions={attempt.questions} responses={responses} onChange={(id, response) => setResponses(current => ({ ...current, [id]: response }))} seconds={seconds} busy={busy} onSubmit={() => void submit()} saveStatus={saveStatus} onRetrySave={() => setSaveRetry(value => value + 1)} focusLossCount={focusLossCount} onFocusLoss={() => setFocusLossCount(count => count + 1)} />{error && <p role="alert" className="mt-3 rounded-xl bg-rose-950/40 p-3 text-sm text-rose-200">{error}</p>}</div>;
}


function Requirement({ complete, title, detail, value, target }: { complete: boolean; title: string; detail: string; value: number; target: number }) {
  return <div className="rounded-xl border border-white/5 bg-black/20 p-3"><div className="flex items-start gap-2">{complete ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-300" /> : <Clock3 size={16} className="mt-0.5 shrink-0 text-white/40" />}<p className={`text-sm ${complete ? 'text-emerald-300' : 'text-white/80'}`}>{title}: {detail}</p></div><progress aria-label={title} value={complete ? 100 : target > 0 ? Math.min(100, value / target * 100) : 0} max={100} className="mt-2 h-1.5 w-full accent-emerald-400" /></div>;
}
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { AccountDetailsForm } from '../../../../../packages/legacy-shared/src/components/AccountDetailsForm';
import { confirmedFullName } from '../../../../../packages/domain/src/auth/profileDetails';
