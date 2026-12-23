import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import { handoffLesson } from '../../../../../packages/infrastructure/src/client/lessonOpening';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { Mail, ShieldCheck, Loader2 } from 'lucide-react';
import { useRouter, type AppRoute } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { auth, logoutUser } from '../../../../../packages/infrastructure/src/client/firebase';

interface InviteDetails { title: string; author: string; duration: number; email: string; status?: string; signedInMatches?: boolean }
interface AccessResult { customToken?: string; sessionId: string; deploymentId: string; deployment?: PublishedDeployment }
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Unable to open this invitation. Please try again.');
  return data as T;
}

export function InviteRedeemScreen({ token }: { token: string }) {
  const { navigate } = useRouter();
  const { user, isLoading, refreshAccountProfile } = useAuth();
  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [retry, setRetry] = useState(0);
  const autoOpened = useRef<string | null>(null);
  const base = `/api/invites/${encodeURIComponent(token)}`;
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null);
    // Remove the sign-in secret from browser history and outgoing referrers.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    void (async () => {
      const current = auth.currentUser;
      return request<InviteDetails>(`${base}/metadata`, { headers: current ? { Authorization: `Bearer ${await current.getIdToken()}` } : {} });
    })().then(value => { if (!cancelled) setDetails(value); }).catch(reason => { if (!cancelled) setError(reason.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [base, retry, user?.uid]);

  const openLesson = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const current = auth.currentUser;
      const data = await request<AccessResult>(`${base}/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(current ? { Authorization: `Bearer ${await current.getIdToken()}` } : {}) }, body: JSON.stringify({ challengeId, code }) });
      if (data.customToken) await signInWithCustomToken(auth, data.customToken);
      if (data.deployment && auth.currentUser) handoffLesson(auth.currentUser.uid, data.sessionId, data.deploymentId, data.deployment);
      sessionStorage.setItem(`vlearn_active_learner_session_${data.deploymentId}`, data.sessionId);
      sessionStorage.setItem('vlearn.lessonInviteReturn', `/embed/${data.deploymentId}`);
      await refreshAccountProfile(false);
      navigate(`/embed/${data.deploymentId}` as AppRoute, { replace: true });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to open this lesson.'); }
    finally { setBusy(false); }
  };
  const sendCode = async () => {
    setBusy(true); setError(null);
    try { const result = await request<{ challengeId: string }>(`${base}/access/request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); setChallengeId(result.challengeId); setCode(''); setSent(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to send a verification code.'); }
    finally { setBusy(false); }
  };
  const switchAccount = async () => {
    setBusy(true); setError(null);
    try { await logoutUser(); setSent(false); }
    catch { setError('Unable to sign out. Please try again.'); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (loading || isLoading || !user || !details?.signedInMatches || details.status === 'redeemed' || autoOpened.current === token) return;
    autoOpened.current = token;
    void openLesson();
  }, [loading, isLoading, user, details, token]);

  return <main className="flex min-h-screen items-center justify-center bg-[#f4f6f2] p-4 text-[#17231f] sm:p-8">
    <section aria-busy={loading || busy} className="w-full max-w-lg rounded-3xl border border-[#dbe4dc] bg-white p-6 shadow-xl sm:p-9">
      <p className="text-sm font-extrabold tracking-widest text-[#277060]">VLEARN</p>
      <ShieldCheck className="mt-6 text-[#277060]" size={32} />
      <h1 className="mt-4 text-2xl font-extrabold">{details?.status === 'redeemed' ? 'Invitation already accepted' : 'Your invited lesson'}</h1>
      {details?.status === 'redeemed' && <p className="mt-3 text-sm leading-6">Your lesson access is saved to your account. Sign in with the invited email to resume your progress. Opening this lesson does not create another enrollment.</p>}
      {loading || isLoading ? <p role="status" className="mt-5 flex items-center gap-2"><Loader2 size={18} className="animate-spin" /> Loading your invitation...</p> : details ? <>
        <div className="mt-5 rounded-2xl border border-[#dbe4dc] bg-[#f4f8f5] p-4"><h2 className="text-lg font-bold">{details.title}</h2><p className="mt-2 text-sm text-[#52645b]">Invited by {details.author}{details.duration > 0 ? ` / ${Math.max(1, Math.ceil(details.duration / 60))} min` : ' / Self-paced'}</p></div>
        {user ? <form onSubmit={openLesson} className="mt-5"><p className="text-sm leading-6 text-[#52645b]">Signed in as <strong>{user.email}</strong>. This invitation was sent to {details.email}. Your existing role and workspace stay the same.</p><button disabled={busy} className="mt-5 w-full rounded-xl bg-[#236c59] px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Opening lesson...' : details.status === 'redeemed' ? 'Open lesson' : 'Start or continue lesson'}</button><button type="button" disabled={busy} onClick={() => void switchAccount()} className="mt-3 w-full rounded-xl border border-[#b6c9be] px-4 py-3 text-sm font-semibold">Use another account</button></form> : <>
          <p className="mt-5 text-sm leading-6 text-[#52645b]">Verify the email that received this invitation ({details.email}). We will save your learning progress to your VLearn account. No password is needed.</p>
          {sent && <form onSubmit={openLesson} className="mt-5"><label htmlFor="invited-code" className="block text-sm font-bold">Six-digit verification code</label><input id="invited-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" className="mt-2 h-12 w-full rounded-xl border border-[#9eb8a9] px-3 outline-none focus:border-[#236c59] focus:ring-2 focus:ring-[#236c59]/20" /><button disabled={busy || code.length !== 6} className="mt-4 w-full rounded-xl bg-[#236c59] px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Verifying...' : details.status === 'redeemed' ? 'Verify email and open lesson' : 'Verify email and start learning'}</button></form>}
          <button type="button" disabled={busy} onClick={() => void sendCode()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#b6c9be] px-4 py-3 text-sm font-semibold disabled:opacity-50"><Mail size={17} />{busy ? 'Please wait...' : sent ? 'Send a new code' : 'Send verification code'}</button>
          {sent && <p role="status" className="mt-4 rounded-xl bg-[#e8f4ec] p-3 text-sm leading-6">Check your inbox at {details.email}. Your code expires 15 minutes after request. This does not limit your lesson time. A new code replaces the previous one.</p>}
        </>}
      </> : <button onClick={() => setRetry(value => value + 1)} className="mt-5 rounded-xl border border-[#b6c9be] px-4 py-3 font-semibold">Try again</button>}
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <p className="mt-6 text-xs leading-5 text-[#64766c]">Lesson invitations grant access to this lesson. Organization membership and creator permissions are managed separately.</p>
    </section>
  </main>;
}
