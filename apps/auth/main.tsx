import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getAuth, GoogleAuthProvider, inMemoryPersistence, browserSessionPersistence, getRedirectResult, signInWithRedirect, setPersistence, signInWithPopup, signOut } from 'firebase/auth';
import { firebaseApp } from '@cogverse/firebase';
import { authOrigin, isProduct, products } from '@cogverse/types';
import './style.css';
import { EmailSignIn } from './EmailSignIn';
import { Account } from './Account';

const auth = getAuth(firebaseApp);
const query = new URLSearchParams(location.search);
const product = query.get('product');
const challenge = query.get('challenge');
const redirectMode = isProduct(product) && query.get('mode') === 'redirect';
const validRequest = isProduct(product) && (redirectMode || !!window.opener) && !!challenge && /^[\w-]{43}$/.test(challenge);
type Phase = 'checking' | 'ready' | 'signing-in' | 'complete' | 'error';

class SessionRequired extends Error {}
async function request(payload: Record<string, unknown>) {
  const response = await fetch(authOrigin + '/sso', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (response.status === 401) throw new SessionRequired();
  if (!response.ok) throw new Error((await response.json().catch(()=>null))?.message || 'Sign-in is temporarily unavailable. Please try again.');
  return response.json();
}
async function authorize() {
  if (!validRequest || !isProduct(product)) throw new Error('Open a new sign-in window from your learning app.');
  if (!redirectMode && window.opener.closed) throw new Error('Your learning app was closed. Open it again to continue.');
  const { code } = await request({ action:'authorize', product, challenge });
  if (redirectMode) location.replace(products[product] + '/auth/callback#' + new URLSearchParams({code, ...(query.get('state') ? {state:query.get('state')!} : {})}));
  else window.opener.postMessage({ code }, products[product]);
}
function errorMessage(reason: unknown) {
  const code = (reason as {code?:string})?.code;
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Google sign-in was cancelled. You can try again when ready.';
  if (code === 'auth/popup-blocked') return 'Allow popups for this site, then try Google sign-in again.';
  if (code === 'auth/network-request-failed' || reason instanceof TypeError) return 'Check your internet connection and try again.';
  if (reason instanceof SessionRequired) return 'Your session expired. Continue with Google to sign in again.';
  return reason instanceof Error ? reason.message : 'Sign-in could not finish. Please try again.';
}
function Login() {
  const [phase, setPhase] = useState<Phase>(validRequest ? 'checking' : 'ready');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!validRequest) return;
    let active = true;
    void (async () => {
      if (redirectMode) {
        const result = await getRedirectResult(auth);
        if (result) {
          try { await request({action:'session', idToken:await result.user.getIdToken()}); }
          finally { await signOut(auth); }
        }
      }
      await authorize();
    })().then(() => { if(active) setPhase('complete'); }, reason => {
      if (!active) return;
      setPhase('ready');
      if (!(reason instanceof SessionRequired)) setError(errorMessage(reason));
    });
    return () => { active = false; };
  }, []);
  async function login() {
    setPhase('signing-in'); setError('');
    try {
      await setPersistence(auth,redirectMode ? browserSessionPersistence : inMemoryPersistence);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      if (redirectMode) { await signInWithRedirect(auth, provider); return; }
      const result = await signInWithPopup(auth,provider);
      try { await request({action:'session',idToken:await result.user.getIdToken()}); }
      finally { await signOut(auth); }
      await authorize();
      setPhase('complete');
    } catch(reason) { setError(errorMessage(reason)); setPhase('error'); }
  }
  const busy = phase === 'checking' || phase === 'signing-in';
  return <div className="auth-page">
    <header><a href="https://cogverseai.com" className="auth-brand">CogverseAI</a></header>
    <main className="auth-card">
      <div className="auth-symbol" aria-hidden="true">C</div>
      <p className="auth-eyebrow">Your learning starts here</p>
      <h1>{phase === 'complete' ? 'You’re signed in.' : validRequest ? `Sign in to ${product === 'academy' ? 'Academy' : 'VLearn'}` : 'Welcome to CogverseAI'}</h1>
      {validRequest ? <>
        <p>{phase === 'complete' ? redirectMode ? 'Returning to your learning app…' : 'Return to your learning app. You can close this window.' : 'Continue to ' + (product === 'academy' ? 'Academy' : 'VLearn') + ' with Google or your email address.'}</p>
        {phase !== 'complete' && <button disabled={busy} onClick={() => void login()}>{phase === 'checking' ? 'Checking your session…' : phase === 'signing-in' ? 'Connecting to Google…' : 'Continue with Google'}</button>}
        {phase !== 'complete' && <EmailSignIn busy={busy} request={request} onSuccess={async()=>{await authorize();setPhase('complete');}}/>}
        {redirectMode && isProduct(product) && phase !== 'complete' && <a href={products[product]}>Cancel and return to {product === 'academy' ? 'Academy' : 'VLearn'}</a>}
        <p role="status" aria-live="polite" className="auth-status">{phase === 'complete' ? 'Sign-in complete' : busy ? 'Please wait while we securely connect your account.' : ''}</p>
      </> : <>
        <p>Choose a learning app to continue. Your CogverseAI account works across both products.</p>
        <div className="auth-products"><a href={products.academy}><strong>Academy</strong><span>Courses, Python Lab and Code Workspace ?</span></a><a href={products.vlearn}><strong>VLearn</strong><span>Interactive video learning ?</span></a></div>
        {query.size > 0 && <p className="auth-status">This sign-in link is incomplete. Start again from your learning app.</p>}
      </>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <p className="auth-note">One CogverseAI identity. Separate product memberships and subscriptions. <a href="/account">Account settings</a></p>
    </main>
    <footer><span>CogverseAI</span><a href="https://cogverseai.com">Visit our website ?</a></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(location.pathname === '/account' ? <Account/> : <Login/>);
