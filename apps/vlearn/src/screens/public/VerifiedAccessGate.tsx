import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Loader2, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';

interface VerifiedAccessGateProps {
  deploymentId: string;
  lessonTitle: string;
  onVerified: (sessionId: string, verifiedDeploymentId: string) => void;
  inviteToken?: string;
}

interface VerificationResponse {
  customToken: string;
  sessionId: string;
  deploymentId: string;
}

interface LessonMetadata {
  title: string;
  author: string;
  duration: number;
}

function formatDuration(seconds: number): string {
  if (!seconds) return 'Self-paced';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
}

async function readResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const body = await response.text();
  let data: { message?: string; error?: string } | T | null = null;

  try {
    data = body ? JSON.parse(body) as { message?: string; error?: string } | T : null;
  } catch {
    // A proxy or serverless function can return HTML/plain text for failures.
  }

  if (!response.ok) {
    const errorData = data as { message?: string; error?: string } | null;
    throw new Error(
      errorData?.message
        || errorData?.error
        || (response.status === 404
          ? 'Secure access is not available for this lesson. Ask the course owner to publish the latest version.'
          : `${fallbackMessage} (status ${response.status}).`),
    );
  }

  if (!data) throw new Error(`${fallbackMessage} The server returned an empty response.`);
  return data as T;
}

export function VerifiedAccessGate({ deploymentId, lessonTitle, onVerified, inviteToken }: VerifiedAccessGateProps) {
  const [metadata, setMetadata] = useState<LessonMetadata>({ title: lessonTitle, author: 'VLearn creator', duration: 0 });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'verifying'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const endpoint = inviteToken
      ? `/api/invites/${encodeURIComponent(inviteToken)}/metadata`
      : `/api/deployments/${encodeURIComponent(deploymentId)}/access/metadata`;
    let cancelled = false;
    void fetch(endpoint, { headers: { Accept: 'application/json' } })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<LessonMetadata>;
      })
      .then((value) => { if (!cancelled && value?.title) setMetadata(value); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [deploymentId, inviteToken, lessonTitle]);

  const completeVerification = async (data: VerificationResponse) => {
    if (!data.sessionId) throw new Error('The verified lesson session could not be created. Please reopen the invitation link.');
    await signInWithCustomToken(auth, data.customToken);
    sessionStorage.setItem(`vlearn_active_learner_session_${data.deploymentId}`, data.sessionId);
    onVerified(data.sessionId, data.deploymentId);
  };

  const sendAccessEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setStatus('sending');
    setError(null);
    try {
      const response = await fetch(inviteToken ? `/api/invites/${encodeURIComponent(inviteToken)}/access/request` : `/api/deployments/${encodeURIComponent(deploymentId)}/access/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inviteToken ? {} : { email }),
      });
      const data = await readResponse<{ challengeId: string; email?: string }>(
        response,
        'Unable to send your verification email.',
      );
      setChallengeId(data.challengeId);
      if (data.email) setEmail(data.email);
      setCode('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to send your verification email.');
    } finally {
      setStatus('idle');
    }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!challengeId) return;
    setStatus('verifying');
    setError(null);
    try {
      const response = await fetch(inviteToken ? `/api/invites/${encodeURIComponent(inviteToken)}/access/verify-code` : `/api/deployments/${encodeURIComponent(deploymentId)}/access/verify-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId, code }),
      });
      const verified = await readResponse<VerificationResponse & { verified?: boolean; challengeId?: string }>(response, 'Unable to verify this code.');
      if (inviteToken) {
        const redeem = await fetch(`/api/invites/${encodeURIComponent(inviteToken)}/redeem`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: verified.challengeId || challengeId }) });
        const redeemed = await readResponse<VerificationResponse>(redeem, 'Unable to open this invited lesson.');
        await completeVerification(redeemed);
      } else {
        await completeVerification(verified);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to verify this code.');
    } finally {
      setStatus('idle');
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#16211f] p-4 text-white sm:p-6">
      <section className="w-full max-w-md rounded-3xl border border-white/10 bg-[#20322e] p-6 shadow-2xl sm:p-8">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e9f5f1] text-[#197d70]"><ShieldCheck size={23} /></span>
        <p className="mt-5 text-xs font-black uppercase tracking-[0.14em] text-[#82cabb]">Verified learning access</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight">Save your learning record.</h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">Verify your email to start this lesson. No password or VLearn account setup is required.</p>

        <div className="mt-5 rounded-2xl border border-white/10 bg-black/15 p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#82cabb]">Lesson details</p>
          <h1 className="mt-2 text-lg font-black leading-snug text-white">{metadata.title}</h1>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-white/60">
            <span className="inline-flex items-center gap-1.5"><UserRound size={14} className="text-[#82cabb]" /> {metadata.author}</span>
            <span className="inline-flex items-center gap-1.5"><Clock3 size={14} className="text-[#82cabb]" /> {formatDuration(metadata.duration)}</span>
          </div>
        </div>

        {!challengeId ? (
          <form className="mt-6 space-y-3" onSubmit={sendAccessEmail}>
            {inviteToken ? <p className="rounded-xl border border-[#78c6b7]/30 bg-[#1a4039] p-3 text-xs leading-relaxed text-[#c1e5dc]">We’ll send a verification code to the email address that received this invitation.</p> : <><label className="block text-xs font-bold text-white/80" htmlFor="learner-email">Email address</label><div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/15 px-3 focus-within:border-[#78c6b7]"><Mail size={16} className="text-[#82cabb]" /><input id="learner-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" /></div></>}
            <button type="submit" disabled={status !== 'idle'} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#fd6e27] text-sm font-extrabold text-white transition hover:bg-[#df5b1a] disabled:opacity-60">
              {status === 'sending' ? <Loader2 size={17} className="animate-spin" /> : <Mail size={17} />} Email me a verification code
            </button>
          </form>
        ) : (
          <form className="mt-6 space-y-3" onSubmit={verifyCode}>
            <div className="rounded-xl border border-[#78c6b7]/30 bg-[#1a4039] p-3 text-xs leading-relaxed text-[#c1e5dc]"><CheckCircle2 size={15} className="mr-1 inline" /> We emailed a six-digit code to {email}. Enter it below to start learning.</div>
            <label className="block text-xs font-bold text-white/80" htmlFor="learner-code">Verification code</label>
            <input id="learner-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} placeholder="000000" className="h-12 w-full rounded-xl border border-white/15 bg-black/15 px-3 text-center font-mono text-xl tracking-[0.35em] outline-none placeholder:tracking-[0.35em] placeholder:text-white/25 focus:border-[#78c6b7]" />
            <button type="submit" disabled={status !== 'idle' || code.length !== 6} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#fd6e27] text-sm font-extrabold text-white transition hover:bg-[#df5b1a] disabled:opacity-60">
              {status === 'verifying' ? <Loader2 size={17} className="animate-spin" /> : <ShieldCheck size={17} />} Verify and start
            </button>
            {!inviteToken && <button type="button" disabled={status !== 'idle'} onClick={() => setChallengeId(null)} className="w-full text-xs font-bold text-[#a8d8ce] hover:text-white">Use a different email</button>}
          </form>
        )}
        {error && <p className="mt-4 rounded-xl border border-red-300/20 bg-red-950/30 p-3 text-xs font-medium text-red-200">{error}</p>}
        <p className="mt-5 text-[11px] leading-relaxed text-white/40">We use your verified email to save your progress and provide a completion record.</p>
      </section>
    </main>
  );
}
