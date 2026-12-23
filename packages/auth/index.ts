import { authOrigin, products, type Product } from '../types';
export async function brokerRequest(payload: Record<string, unknown>) {
  const response = await fetch(authOrigin + '/sso', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(result?.message || (response.status === 401 ? 'Sign in to your CogverseAI account.' : 'Your sign-in service could not be reached. Please try again.')), { status: response.status });
  if (!result) throw new Error('The sign-in service returned an invalid response.');
  return result;
}
function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
async function proofKey() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    ),
  );
  return { verifier, challenge };
}
export async function resumeProductSession(
  product: Product,
): Promise<string | null> {
  if (location.origin !== products[product]) return null;
  const { verifier, challenge } = await proofKey();
  const response = await fetch(authOrigin + '/sso', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'resume', product, challenge }),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Unable to resume your session.');
  const { code } = await response.json();
  return (await brokerRequest({ action: 'exchange', code, verifier })).token;
}
export async function productSignIn(product: Product): Promise<string> {
  if (location.origin !== products[product])
    throw new Error('Invalid product origin.');
  const popup = window.open(
    'about:blank',
    '_blank',
    'popup,width=510,height=680',
  );
  if (!popup) throw new Error('Allow the sign-in popup and try again.');
  let proof;
  try { proof = await proofKey(); } catch (error) { popup.close(); throw error; }
  const { verifier, challenge } = proof;
  const code = await new Promise<string>((resolve, reject) => {
    const finish = () => {
      clearInterval(poll);
      window.removeEventListener('message', receive);
      popup.close();
    };
    const receive = (e: MessageEvent) => {
      if (
        e.origin === authOrigin &&
        e.source === popup &&
        typeof e.data?.code === 'string'
      ) {
        finish();
        resolve(e.data.code);
      }
    };
    const deadline = Date.now() + 300000;
    const poll = setInterval(() => {
      if (popup.closed || Date.now() > deadline) {
        finish();
        reject(new Error('Sign-in window closed or expired.'));
      }
    }, 500);
    window.addEventListener('message', receive);
    popup.location.href =
      authOrigin + '/?' + new URLSearchParams({ product, challenge });
  });
  return (await brokerRequest({ action: 'exchange', code, verifier })).token;
}

const academyRedirectKey = 'cogverse.academy.redirect';
export function academyReturnPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/dashboard';
  const url = new URL(value, products.academy);
  if (url.origin !== products.academy || (url.pathname.startsWith('/auth/') && url.pathname !== '/auth/invitation')) return '/dashboard';
  return url.pathname + url.search + url.hash;
}
export async function beginAcademyRedirect(returnTo: string) {
  if (location.origin !== products.academy) throw new Error('Invalid product origin.');
  const { verifier, challenge } = await proofKey();
  sessionStorage.setItem(academyRedirectKey, JSON.stringify({verifier, returnTo: academyReturnPath(returnTo), created: Date.now()}));
  location.assign(authOrigin + '/?' + new URLSearchParams({product:'academy', challenge, mode:'redirect'}));
}
export async function finishAcademyRedirect(): Promise<{token:string; returnTo:string}> {
  const code = new URLSearchParams(location.hash.slice(1)).get('code');
  const raw = sessionStorage.getItem(academyRedirectKey);
  sessionStorage.removeItem(academyRedirectKey);
  history.replaceState(null, '', '/auth/sign-in');
  if (!raw || !code || !/^[\w-]{43}$/.test(code)) throw new Error('Invalid sign-in response.');
  const pending = JSON.parse(raw);
  if (Date.now() - pending.created > 15 * 60 * 1000 || !/^[\w-]{43}$/.test(pending.verifier)) throw new Error('Sign-in expired.');
  const {token} = await brokerRequest({action:'exchange', code, verifier:pending.verifier});
  return {token, returnTo:academyReturnPath(pending.returnTo)};
}

// New integrations use the same full-page flow for either product.
export async function beginProductRedirect(product: Product, returnTo = '/') {
  if (location.origin !== products[product]) throw new Error('Invalid product origin.');
  const target = new URL(returnTo, products[product]);
  if (target.origin !== products[product] || target.pathname === '/auth/callback') throw new Error('Invalid return path.');
  const {verifier, challenge} = await proofKey();
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem(`cogverse.redirect.${product}`, JSON.stringify({verifier,state,returnTo:target.pathname+target.search+target.hash,created:Date.now()}));
  location.assign(authOrigin+'/?'+new URLSearchParams({product,challenge,state,mode:'redirect'}));
}
export async function finishProductRedirect(product: Product): Promise<{token:string;returnTo:string}> {
  if(location.origin !== products[product] || location.pathname !== '/auth/callback') throw new Error('Invalid callback.');
  const params = new URLSearchParams(location.hash.slice(1));
  const key = `cogverse.redirect.${product}`;
  const raw = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  history.replaceState(null,'',location.pathname);
  const pending = raw ? JSON.parse(raw) : null;
  const code = params.get('code');
  if(!pending || !code || !/^[\w-]{43}$/.test(code) || !/^[\w-]{43}$/.test(pending.verifier) || !/^[\w-]{43}$/.test(pending.state) || pending.state !== params.get('state') || !Number.isFinite(pending.created) || Date.now()-pending.created>900000) throw new Error('Sign-in expired. Please start again.');
  const target = new URL(pending.returnTo,products[product]);
  if(target.origin !== products[product] || target.pathname === '/auth/callback') throw new Error('Invalid return path.');
  const {token} = await brokerRequest({action:'exchange',code,verifier:pending.verifier});
  return {token,returnTo:target.pathname+target.search+target.hash};
}
