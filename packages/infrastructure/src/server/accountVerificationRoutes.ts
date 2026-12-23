import { createHash, randomInt } from 'node:crypto';
import type { Express, Response } from 'express';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { accountVerificationCodeEmail, sendEmail } from './emailTemplates';

const COLLECTION = 'accountEmailVerifications';
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_DELAY_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

type VerificationRecord = {
  uid: string;
  email: string;
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
  verifiedAt?: number;
};

function hashCode(code: string): string {
  const pepper = process.env.ACCOUNT_VERIFICATION_CODE_PEPPER || process.env.RESEND_API_KEY || 'vlearn-account-verification';
  return createHash('sha256').update(`${code}:${pepper}`).digest('hex');
}

async function sendCode(req: AuthenticatedRequest, res: Response) {
  const uid = req.user!.uid;
  const authUser = await adminAuth.getUser(uid);
  if (!authUser.email) return res.status(400).json({ error: 'EMAIL_UNAVAILABLE', message: 'This account does not have an email address.' });
  if (authUser.emailVerified) return res.json({ verified: true });

  const now = Date.now();
  const ref = adminFirestore.collection(COLLECTION).doc(uid);
  const existing = (await ref.get()).data() as VerificationRecord | undefined;
  if (existing && now - Number(existing.lastSentAt || 0) < RESEND_DELAY_MS) {
    return res.status(429).json({ error: 'CODE_RECENTLY_SENT', message: 'Please wait a minute before requesting another code.' });
  }

  const code = String(randomInt(100000, 1_000_000));
  const record: VerificationRecord = {
    uid,
    email: authUser.email.trim().toLowerCase(),
    codeHash: hashCode(code),
    createdAt: now,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  };
  await ref.set(record);
  await sendEmail({ ...accountVerificationCodeEmail({ code }), to: record.email });
  return res.status(202).json({ expiresAt: record.expiresAt });
}

export function registerAccountVerificationRoutes(app: Express) {
  app.post('/api/account/email-verification/request', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      return await sendCode(req, res);
    } catch (error: any) {
      console.error('Account verification code request failed:', error);
      return res.status(500).json({ error: 'CODE_SEND_FAILED', message: 'Unable to send a verification code. Please try again.' });
    }
  });

  app.post('/api/account/email-verification/verify', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const code = String(req.body?.code || '').replace(/\s/g, '');
      if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'INVALID_CODE', message: 'Enter the six-digit code from your email.' });

      const ref = adminFirestore.collection(COLLECTION).doc(uid);
      const outcome = await adminFirestore.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(ref);
        const record = snapshot.data() as VerificationRecord | undefined;
        const now = Date.now();
        if (!record || record.uid !== uid || record.verifiedAt || record.expiresAt <= now || record.attempts >= MAX_ATTEMPTS || hashCode(code) !== record.codeHash) {
          if (record && !record.verifiedAt && record.attempts < MAX_ATTEMPTS) transaction.update(ref, { attempts: record.attempts + 1 });
          return false;
        }
        transaction.update(ref, { verifiedAt: now, attempts: record.attempts + 1 });
        return true;
      });
      if (!outcome) return res.status(400).json({ error: 'INVALID_CODE', message: 'That code is invalid or expired. Request a new code and try again.' });

      await adminAuth.updateUser(uid, { emailVerified: true });
      return res.json({ verified: true });
    } catch (error: any) {
      console.error('Account verification code check failed:', error);
      return res.status(500).json({ error: 'CODE_VERIFY_FAILED', message: 'Unable to verify the code. Please try again.' });
    }
  });
}
