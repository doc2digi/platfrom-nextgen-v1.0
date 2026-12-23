import { emailAction } from './email';
import { createHash, randomBytes } from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { authOrigin, products, isProduct } from '../../packages/types';
import { createAccountStore } from '../accounts/store';
import firebaseConfig from '../../firebase-applet-config.json';

class InvalidGrant extends Error {}
const invalidIdentityCodes = new Set([
  'auth/argument-error',
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-session-cookie',
  'auth/session-cookie-expired',
  'auth/session-cookie-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
]);
const cookieName = '__Host-cogverse';
const lifetime = 24 * 60 * 60 * 1000;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('base64url');
const cookie = (value: string, seconds: number) =>
  `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;

export default async function broker(request: Request) {
  const origin = request.headers.get('Origin') || '';
  const product = Object.entries(products).find(
    ([, url]) => url === origin,
  )?.[0];
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  const reply = (status: number, data: object = {}) =>
    Response.json(data, { status, headers });
  if (!product && origin !== authOrigin) return reply(403);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Credentials', 'true');
  headers.set('Access-Control-Allow-Headers', 'Content-Type');
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers });
  if (
    request.method !== 'POST' ||
    !request.headers.get('Content-Type')?.startsWith('application/json')
  )
    return reply(403);
  let body: Record<string, any>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return reply(400, { message: 'Send a JSON object containing an SSO action.' });
    body = parsed;
  } catch {
    return reply(400, { message: 'The sign-in request contains invalid JSON.' });
  }
  try {
    let credential;
    if (!getApps().length) {
      try {
        credential = JSON.parse(process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON || '');
        if (credential?.type !== 'service_account' ||
            credential.project_id !== firebaseConfig.projectId ||
            !credential.client_email || !credential.private_key) throw new Error();
      } catch {
        return reply(503, { message: 'Sign-in is unavailable because the authentication server credential is missing or invalid.', code: 'AUTH_SERVER_CONFIGURATION' });
      }
    }
    const app =
      getApps()[0] ??
      initializeApp({
        credential: cert(credential),
      });
    const auth = getAuth(app);
    const db = getFirestore(app);
    const accounts = () => createAccountStore(db, product => getFirestore(app, product === 'academy' ? 'academy' : (firebaseConfig as Record<string, any>).firestoreDatabaseId || '(default)'));
    const session = request.headers
      .get('Cookie')
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1);
    if (body.action === 'email-request' || body.action === 'email-verify') {
      if (origin !== authOrigin) return reply(403);
      const result = await emailAction(db, auth, body, request);
      if (result.sessionCookie) { headers.set('Set-Cookie', cookie(result.sessionCookie, lifetime / 1000)); return reply(200); }
      return reply(202, {challengeId:result.challengeId});
    }
    if (body.action === 'logout') {
      if (origin !== authOrigin) return reply(403, { message: 'Use account settings to sign out of all products.' });
      headers.set('Set-Cookie', cookie('', 0));
      const principals = new Set<string>();
      if (session) {
        const identity = await auth
          .verifySessionCookie(session, true)
          .catch((error: { code?: string }) => {
            if (invalidIdentityCodes.has(error.code || '')) return null;
            throw error;
          });
        if (identity) principals.add(identity.uid);
      }
      await Promise.all(
        [...principals].map((uid) => auth.revokeRefreshTokens(uid)),
      );
      return reply(200);
    }
    if (['profile', 'update-profile', 'billing', 'billing-contact'].includes(body.action)) {
      if (origin !== authOrigin || !session) return reply(401);
      const identity = await auth.verifySessionCookie(session, true);
      const user = await auth.getUser(identity.uid);
      if (user.disabled || !user.emailVerified) return reply(401);
      const principal = { uid: user.uid, email: user.email, name: user.displayName, picture: user.photoURL };
      if (body.action === 'profile') return reply(200, { profile: await accounts().profile(principal) });
      if (body.action === 'update-profile') return reply(200, { profile: await accounts().update(principal, body.profile || {}) });
      if (body.action === 'billing-contact') return reply(200, { contact: await accounts().billingContact(principal, body.contact || {}) });
      return reply(200, { products: await accounts().billing(principal), contact: await accounts().billingContact(principal) });
    }
    if (body.action === 'session' && origin === authOrigin) {
      const id = await auth.verifyIdToken(body.idToken, true);
      if (
        !id.email_verified ||
        id.firebase.sign_in_provider !== 'google.com' ||
        Date.now() / 1000 - id.auth_time > 300
      )
        return reply(401);
      const value = await auth.createSessionCookie(body.idToken, {
        expiresIn: lifetime,
      });
      headers.set('Set-Cookie', cookie(value, lifetime / 1000));
      return reply(200);
    }
    if (body.action === 'status' && product) {
      if (!session) return reply(401);
      const identity = await auth.verifySessionCookie(session, true);
      return reply(200, { uid: identity.uid });
    }
    const canIssue =
      (body.action === 'authorize' && origin === authOrigin) ||
      (body.action === 'resume' && product && product === body.product);
    if (
      canIssue &&
      isProduct(body.product) &&
      typeof body.challenge === 'string' &&
      /^[\w-]{43}$/.test(body.challenge)
    ) {
      if (!session) return reply(401);
      const { uid, auth_time } = await auth.verifySessionCookie(session, true);
      const code = randomBytes(32).toString('base64url');
      await db
        .collection('ssoGrants')
        .doc(hash(code))
        .create({
          uid,
          authTime: auth_time,
          product: body.product,
          challenge: body.challenge,
          expiresAt: Timestamp.fromMillis(Date.now() + 60000),
        });
      return reply(200, { code });
    }
    if (
      body.action === 'exchange' &&
      product &&
      typeof body.code === 'string' &&
      /^[\w-]{43}$/.test(body.code) &&
      typeof body.verifier === 'string' &&
      /^[\w-]{43}$/.test(body.verifier)
    ) {
      const ref = db.collection('ssoGrants').doc(hash(body.code));
      const grant = await db.runTransaction(async (tx) => {
        const data = (await tx.get(ref)).data();
        if (
          !data ||
          data.product !== product ||
          data.challenge !== hash(body.verifier) ||
          data.expiresAt.toMillis() <= Date.now()
        )
          throw new InvalidGrant();
        tx.delete(ref);
        return data;
      });
      const user = await auth.getUser(grant.uid);
      if (
        user.disabled ||
        (user.tokensValidAfterTime &&
          Date.parse(user.tokensValidAfterTime) > grant.authTime * 1000)
      )
        return reply(401);
      return reply(200, { token: await auth.createCustomToken(grant.uid) });
    }
    return reply(400, { message: 'The sign-in action or its parameters are invalid. Start again from your learning app.' });
  } catch (error) {
    if ([400,403,429].includes((error as {status?:number}).status || 0)) return reply((error as {status:number}).status, {message:(error as Error).message});
    if (
      error instanceof InvalidGrant ||
      invalidIdentityCodes.has((error as { code?: string }).code || '')
    )
      return reply(401);
    return reply(503, { message: 'The authentication service is temporarily unavailable. Please try again.' });
  }
}
export const config = { path: '/sso' };
