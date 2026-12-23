import { NEW_PERSONAL_ACCOUNT_DEFAULTS } from './newAccountPolicy';
import { randomBytes, randomInt } from 'node:crypto';
import { assertAccountActive } from './accountStatus';
import type { Express, Request, Response } from 'express';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { sendEmail, accountVerificationCodeEmail } from './emailTemplates';
import { AccessProtectionError, checkHuman, clientIp, configuredLimit, consumeLimits, digest, protectBurst } from './accessProtection';

export const normalizeEmail = (value: unknown) => String(value || '').trim().toLowerCase();
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const hashCode = (id: string, code: string) => digest(`${id}:${code}:${process.env.ACCOUNT_VERIFICATION_CODE_PEPPER || process.env.RESEND_API_KEY || ''}`);
export async function preparePasswordlessUser(user: any) {
  await assertAccountActive(user.uid);
  // Randomizing an old password removes that credential; users never see or enter it.
  if (user.providerData?.some((provider: any) => provider.providerId === 'password')) {
    await adminAuth.updateUser(user.uid, { providersToUnlink: ['password'], emailVerified: true });
    await adminAuth.revokeRefreshTokens(user.uid);
  } else if (!user.emailVerified) await adminAuth.updateUser(user.uid, { emailVerified: true });
  const { passwordChangeRequired: _legacy, ...claims } = user.customClaims || {};
  if (user.customClaims?.passwordChangeRequired) await adminAuth.setCustomUserClaims(user.uid, claims);
  return claims;
}
function fail(res: Response, error: any) {
  if (error instanceof AccessProtectionError) { res.setHeader('Retry-After', '60'); return res.status(error.status).json({ message: error.message }); }
  console.error('Passwordless authentication failed:', error?.code || error?.message);
  return res.status(503).json({ message: 'Unable to complete sign-in. Please try again.' });
}
export function registerPasswordlessAuthRoutes(app: Express) {
  app.get('/api/auth/passwordless/config', (_req, res) => res.json({ siteKey: process.env.TURNSTILE_SITE_KEY || '', captchaRequired: Boolean(process.env.TURNSTILE_SECRET_KEY), guestCaptchaRequired: Boolean(process.env.TURNSTILE_SECRET_KEY) || process.env.NODE_ENV === 'production' }));
  app.post('/api/auth/passwordless/request', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const email = normalizeEmail(req.body?.email);
      if (!validEmail(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
      protectBurst(`auth-request:${clientIp(req)}`, 10);
      await checkHuman(req, 'sign_in');
      await consumeLimits([{ key: `email:${email}`, max: 5, windowMs: 3600_000 }, { key: `auth-ip:${clientIp(req)}`, max: 20, windowMs: 3600_000 }, { key: 'auth-global', max: configuredLimit('AUTH_EMAIL_HOURLY_LIMIT', 500), windowMs: 3600_000 }]);
      const id = randomBytes(32).toString('base64url');
      const code = String(randomInt(100000, 1_000_000));
      const ref = adminFirestore.collection('passwordlessChallenges').doc(id);
      await ref.set({ email, codeHash: hashCode(id, code), displayName: String(req.body?.displayName || '').trim().slice(0, 120), intent: req.body?.intent === 'register' ? 'register' : 'sign-in', createdAt: Date.now(), expiresAt: new Date(Date.now() + 10 * 60_000), attempts: 0 });
      try { await sendEmail({ ...accountVerificationCodeEmail({ code }), to: email }); }
      catch (error) { await ref.delete(); throw error; }
      return res.status(202).json({ challengeId: id, expiresInSeconds: 600 });
    } catch (error) { return fail(res, error); }
  });
  app.post('/api/auth/passwordless/verify', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      protectBurst(`auth-verify:${clientIp(req)}`, 30);
      const id = String(req.body?.challengeId || '');
      const code = String(req.body?.code || '');
      if (!/^[A-Za-z0-9_-]{43}$/.test(id) || !/^\d{6}$/.test(code)) return res.status(400).json({ message: 'Enter the six-digit code from your email.' });
      const ref = adminFirestore.collection('passwordlessChallenges').doc(id);
      const result = await adminFirestore.runTransaction(async transaction => {
        const record = (await transaction.get(ref)).data();
        if (!record || record.usedAt || record.expiresAt.toMillis() <= Date.now() || record.attempts >= 5) return null;
        if (record.codeHash !== hashCode(id, code)) { transaction.update(ref, { attempts: record.attempts + 1 }); return null; }
        transaction.update(ref, { usedAt: Date.now() }); return record;
      });
      if (!result) return res.status(400).json({ message: 'This code is incorrect, expired, or already used. Request a new code.' });
      let user;
      try { user = await adminAuth.getUserByEmail(result.email); }
      catch (error: any) {
        if (error?.code !== 'auth/user-not-found') throw error;
        try { user = await adminAuth.createUser({ email: result.email, emailVerified: true, ...(result.displayName ? { displayName: result.displayName } : {}) }); }
        catch (creationError: any) { if (creationError?.code !== 'auth/email-already-exists') throw creationError; user = await adminAuth.getUserByEmail(result.email); }
      }
      if (user.disabled) return res.status(403).json({ message: 'Your account is disabled. Contact support.' });
      if (process.env.COGVERSE_PRODUCT === 'academy') {
        // Academy memberships are resolved in its own database, not VLearn claims.
        await assertAccountActive(user.uid);
        if (!user.emailVerified) await adminAuth.updateUser(user.uid, { emailVerified: true });
        return res.json({ customToken: await adminAuth.createCustomToken(user.uid) });
      }
      const claims = await preparePasswordlessUser(user);
      const profileRef = adminFirestore.collection('users').doc(user.uid);
      await adminFirestore.runTransaction(async transaction => {
        const existing = await transaction.get(profileRef);
        if (!existing.exists) transaction.create(profileRef, { uid: user.uid, email: result.email, displayName: user.displayName || result.displayName || result.email.split('@')[0], ...NEW_PERSONAL_ACCOUNT_DEFAULTS, persona: claims.role?.endsWith('_learner') ? 'student' : NEW_PERSONAL_ACCOUNT_DEFAULTS.persona, accountRole: claims.role || NEW_PERSONAL_ACCOUNT_DEFAULTS.accountRole, accountScope: claims.orgId ? 'organization' : claims.role?.startsWith('platform_') ? 'platform' : NEW_PERSONAL_ACCOUNT_DEFAULTS.accountScope, ...(claims.orgId ? { orgId: claims.orgId } : {}), createdAt: new Date().toISOString() });
        else if (existing.data()?.passwordChangeRequired) transaction.update(profileRef, { passwordChangeRequired: false });
      });
      return res.json({ customToken: await adminAuth.createCustomToken(user.uid, claims) });
    } catch (error) { return fail(res, error); }
  });
  // Old clients must not be able to set a password through VLearn.
  app.post('/api/account/first-login-password', (_req, res) => res.status(410).json({ message: 'VLearn uses passwordless sign-in. Request an email code instead.' }));
}
