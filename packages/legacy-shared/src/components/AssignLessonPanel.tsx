import { useEffect, useState } from 'react';
import { assignLesson, listLessonAssignments, lookupAssignmentLearner, type AssignmentLearner, type LessonAssignment } from '../../../infrastructure/src/client/lessonAssignmentService';

export function AssignLessonPanel({ deploymentId }: { deploymentId: string }) {
  const [learner, setLearner] = useState<AssignmentLearner | null>(null);
  const [email, setEmail] = useState('');
  const [assignments, setAssignments] = useState<LessonAssignment[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true); setLearner(null); setEmail(''); setError(''); setMessage(''); setAssignments([]);
    listLessonAssignments(deploymentId).then(result => { if (active) setAssignments(result.assignments); }).catch(reason => { if (active) setError(reason.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [deploymentId]);
  const submit = async (recipient: string, learnerUid?: string) => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await assignLesson(deploymentId, recipient, learnerUid);
      setMessage(result.message); setEmail(''); setLearner(null);
      setAssignments((await listLessonAssignments(deploymentId)).assignments);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to assign lesson.'); }
    finally { setBusy(false); }
  };
  const lookup = async () => {
    setBusy(true); setLearner(null); setError(''); setMessage('');
    try { setLearner(await lookupAssignmentLearner(deploymentId, email.trim())); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to find learner.'); }
    finally { setBusy(false); }
  };
  return <section className="rounded-2xl border border-emerald-200 bg-white p-4 text-sm text-[#17231f]">
    <h3 className="font-extrabold">Assign to existing learner</h3>
    <p className="mt-1 text-xs text-[#69746e]">Find and review one existing learner before assigning. Organization lessons require a learner in the same organization; individual lessons require an individual learner. The lesson appears on their dashboard immediately. They receive a notification email and sign in with their existing account.</p>
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void lookup(); }}>
      <label className="flex-1 text-xs">Learner email<input aria-label="Learner email" type="email" required value={email} onChange={event => { setEmail(event.target.value); setLearner(null); }} disabled={busy} className="mt-1 block w-full rounded-lg border p-2" placeholder="learner@example.com" /></label>
      <button type="submit" disabled={busy || loading} className="self-end rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{busy ? 'Checking...' : 'Find learner'}</button>
    </form>
    {learner && <div className="mt-3 rounded-xl border bg-[#f4faf7] p-3">
      <h4 className="font-bold">Review learner</h4>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs"><dt>Name</dt><dd>{learner.name || 'Name not provided'}</dd><dt>Email</dt><dd>{learner.email}</dd><dt>Account</dt><dd>{learner.scope === 'organization' ? 'Organization learner' : 'Individual learner'}</dd><dt>Organization</dt><dd>{learner.organizationName || 'Individual account'}{learner.organizationId ? ` (${learner.organizationId})` : ''}</dd><dt>Status</dt><dd>{learner.status}</dd><dt>User ID</dt><dd className="break-all font-mono">{learner.uid}</dd></dl>
      <button type="button" disabled={busy} onClick={() => void submit(learner.email, learner.uid)} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{busy ? 'Assigning...' : 'Assign lesson'}</button>
    </div>}
    {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    {message && <p role="status" className="mt-2 text-xs text-emerald-800">{message}</p>}
    {loading ? <p className="mt-3 text-xs">Loading assignments...</p> : <ul className="mt-3 space-y-2">{assignments.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs"><span>{item.learnerEmail} - {item.notificationStatus === 'sent' ? 'Email sent' : item.notificationStatus === 'failed' ? 'Assigned - Email failed' : 'Assigned - Email pending'}</span>{item.notificationStatus !== 'sent' && <button type="button" disabled={busy} onClick={() => void submit(item.learnerEmail)} className="font-bold text-emerald-800">Retry notification</button>}</li>)}</ul>}
  </section>;
}
