import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { Mail, ArrowLeft, BookOpen, LoaderCircle } from 'lucide-react';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter, type AppRoute } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { AuthHeroPanel } from './components/AuthHeroPanel';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { HumanCheck } from './components/HumanCheck';
export function PasswordlessAuthScreen({ register = false, product = "vlearn", onHome, hero }: { register?: boolean; product?: "academy" | "vlearn"; onHome?: () => void; hero?: ReactNode }) {
  const academy = product === "academy";
  const brand = academy ? "CogverseAI Academy" : "VLearn";
  const home = onHome || (() => navigate("/"));
  const { signInWithGoogle, error: authError } = useAuth();
  const { navigate } = useRouter();
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [humanToken, setHumanToken] = useState<string | null>(null); const [checkVersion, setCheckVersion] = useState(0); const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    if (academy) return;
    const query = new URLSearchParams(window.location.search); const invite = query.get('lessonInvite'); const organization = query.get('organizationInvite'); const returnTo = query.get('returnTo');
    if (organization) sessionStorage.setItem('vlearn.organizationInviteToken', organization);
    if (returnTo && /^\/embed\/[A-Za-z0-9_-]+$/.test(returnTo)) sessionStorage.setItem('vlearn.authReturn', returnTo);
    if (invite && /^[A-Za-z0-9_-]+$/.test(invite)) navigate(`/invite/${invite}` as AppRoute, { replace: true });
  }, [navigate, academy]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const response = await fetch(`/api/auth/passwordless/${challenge ? 'verify' : 'request'}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(challenge ? { challengeId: challenge, code } : { email, displayName: name, intent: register ? 'register' : 'sign-in', humanToken }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.message || 'Unable to sign in.');
      if (!challenge) { setChallenge(data.challengeId); setCode(''); }
      else { await signInWithCustomToken(auth, data.customToken); }
    } catch (reason) { setError(reason instanceof Error && !reason.message.startsWith('Firebase:') ? reason.message : 'Unable to sign in. Please try again.'); }
    finally { setBusy(false); if (!challenge) { setHumanToken(null); setCheckVersion(value => value + 1); } }
  };
  const google = async () => {
    if (register && !agreed) { setError('Please agree to the terms before creating an account.'); return; }
    setBusy(true); setError(''); try { await signInWithGoogle(register ? 'educator' : undefined); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Google sign-in failed.'); } finally { setBusy(false); }
  };
  return <div className={`auth-screen${academy ? " auth-screen--academy" : ""}`} data-testid={register ? 'register-screen' : 'sign-in-screen'}>
    <header className="auth-screen__header"><button className="auth-screen__brand" onClick={home} aria-label={`${brand} Home`}>{academy ? <span className="academy-auth-mark"><BookOpen size={21} aria-hidden="true"/></span> : <VLearnLogo size={28} />}<span className="auth-screen__brand-title">{academy ? brand : "VLearn Studio"}</span></button><button className="auth-screen__back-btn" onClick={home}><ArrowLeft size={14} /> Home</button></header>
    <main className="auth-screen__container"><div className="auth-screen__layout">{hero || <AuthHeroPanel product={product} mode={register ? 'register' : 'sign-in'} />}<section className="auth-screen__card">
      <div className={academy ? "auth-screen__intro" : "contents"}>{academy && <p className="academy-auth-eyebrow">YOUR NEXT CHAPTER STARTS HERE</p>}<h1 className="auth-screen__title">{academy ? (challenge ? "Check your inbox" : register ? "Join Academy" : "Welcome back") : register ? `Create your ${brand} account` : `Welcome back to ${brand}`}</h1><p className="auth-screen__subtitle">Sign in with Google or a one-time email code. No password needed.</p></div>
      <p className="auth-screen__hint mt-2 text-sm text-white/70">New here? Either sign-in method lets you create an account and choose how to use {brand}.</p>
      {register && !challenge && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> <span>I agree to the <a href={academy ? "https://cogverseai.com/terms-of-service/" : "/terms"} className="underline">Terms</a> and <a href={academy ? "https://cogverseai.com/privacy-policy/" : "/privacy"} className="underline">Privacy Policy</a>.</span></label>}
      {!challenge && <><button className="auth-screen__social-btn" disabled={busy || (register && !agreed)} onClick={() => void google()}>{academy && <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.81-1.76-5.6-4.12H3.05v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 13.92a6 6 0 0 1 0-3.84V7.49H3.05a10 10 0 0 0 0 9.02l3.35-2.59Z"/><path fill="#EA4335" d="M12 5.96c1.47 0 2.79.51 3.83 1.51l2.87-2.88A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.95 5.49l3.35 2.59C7.19 7.72 9.4 5.96 12 5.96Z"/></svg>}Continue with Google</button><div className="auth-screen__divider"><span className="auth-screen__divider-text">Or use your email</span></div></>}
      <form className="auth-screen__form" onSubmit={submit}>
        {!challenge ? <>{register && <div className="auth-screen__field"><label className="auth-screen__label" htmlFor="auth-name">Your name</label><input id="auth-name" className="auth-screen__input" required maxLength={120} autoComplete="name" value={name} onChange={event => setName(event.target.value)} /></div>}<div className="auth-screen__field"><label className="auth-screen__label" htmlFor="auth-email">Email address</label><input id="auth-email" placeholder="name@domain.com" className="auth-screen__input" type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></div><HumanCheck key={checkVersion} action="sign_in" onToken={setHumanToken} /></> : <><p role="status" className="text-sm leading-6">We sent a six-digit sign-in code to <strong>{email}</strong>. It expires in 10 minutes.</p><label className="auth-screen__label" htmlFor="auth-code">Sign-in code</label><input id="auth-code" autoFocus className="auth-screen__input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} /></>}
        {(error || authError) && <p role="alert" className="auth-screen__error">{error || authError}</p>}
        <button className="auth-screen__submit-btn" disabled={busy || (!challenge && (humanToken === null || (register && !agreed))) || (Boolean(challenge) && code.length !== 6)}>{busy ? (academy ? <><LoaderCircle className="academy-loading-icon" size={17} aria-hidden="true"/> Please wait...</> : 'Please wait...') : challenge ? 'Verify and continue' : <><Mail size={16} /> Email me a sign-in code</>}</button>
        {challenge && <button type="button" className="text-sm font-semibold text-[#93d8c4]" disabled={busy} onClick={() => { setChallenge(''); setCode(''); setError(''); setHumanToken(null); setCheckVersion(value => value + 1); }}>Send a new code or change email</button>}
      </form>
      <p className="auth-screen__switch text-sm text-white/70">{register ? 'Already have an account?' : `New to ${brand}?`} <button className="font-bold text-[#93d8c4]" onClick={() => navigate(register ? '/auth/sign-in' : '/auth/register')}>{register ? 'Sign in' : 'Create an account'}</button></p>
    </section></div></main>
    {academy && <footer className="academy-auth-footer"><span>Learn. Practice. Create.</span><nav aria-label="Sign-in footer"><a href="https://cogverseai.com/privacy-policy/">Privacy</a><a href="https://cogverseai.com/terms-of-service/">Terms</a><a href="mailto:contact@cogverseai.com">Need help?</a></nav></footer>}
  </div>;
}
