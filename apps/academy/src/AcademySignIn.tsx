import { useState, type FormEvent } from 'react';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '../../../packages/infrastructure/src/client/firebase';
import { beginAcademyRedirect, academyReturnPath } from '@cogverse/auth-client';
import { HumanCheck } from './HumanCheck';

export function AcademySignIn({ error: initialError = '' }: { error?: string }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const destination = academyReturnPath(new URLSearchParams(location.search).get('returnTo'));
  async function google() {
    setBusy(true); setError('');
    try { await beginAcademyRedirect(destination); }
    catch { setError('We couldn’t open secure sign-in. Please try again.'); setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError('');
    try {
      const response = await fetch(`/api/auth/passwordless/${challenge ? 'verify' : 'request'}`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(challenge ? {challengeId:challenge, code} : {email, intent:'sign-in', humanToken}) });
      const data = await response.json();
      if (!response.ok) throw new Error('Unable to verify sign-in. Check your details or request a new code.');
      if (!challenge) setChallenge(data.challengeId);
      else { await signInWithCustomToken(auth, data.customToken); localStorage.removeItem('cogverse.sso.uid'); localStorage.removeItem('cogverse:signed-out:academy'); location.replace(destination); }
    } catch { setError('We couldn’t complete email sign-in. Check your details and try again.'); }
    finally { setBusy(false); if (!challenge) {setHumanToken(null); setVersion(v => v + 1);} }
  }
  return <main className="academy-catalog academy-profile-setup academy-sign-in"><p className="academy-eyebrow">COGVERSEAI ACADEMY</p><h1>Welcome to Academy</h1><p>Sign in or create an account to continue learning or teaching.</p>
    {!challenge && <><button className="academy-button" disabled={busy} onClick={() => void google()}>Continue with Google</button><p>Or continue with your email</p></>}
    <form onSubmit={submit}>{!challenge ? <><label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label><HumanCheck key={version} action="sign_in" onToken={setHumanToken}/></> : <><p role="status">Enter the six-digit code sent to {email}.</p><label>Sign-in code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g,''))}/></label></>}
    <button className="academy-button" disabled={busy || (challenge ? code.length !== 6 : humanToken === null)}>{busy ? 'Please wait…' : challenge ? 'Verify and continue' : 'Email me a sign-in code'}</button></form>
    {challenge && <button className="academy-secondary" disabled={busy} onClick={() => {setChallenge('');setCode('');setHumanToken(null);setVersion(v=>v+1);}}>Change email or request a new code</button>}
    {error && <p role="alert">{error}</p>}<a className="academy-secondary" href="/">Back to Academy</a></main>;
}
