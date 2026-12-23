import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { adminFirestore } from './firebaseRuntime';

export type PaymentMode = 'test' | 'live';
type StoredMode = { keyId?: string; keySecret?: string; webhookSecret?: string; creatorPlanId?: string; academyPlanId?: string };
const ref = () => adminFirestore.collection('platformPaymentSettings').doc('razorpay');

function encryptionKey(): Buffer {
  const raw = String(process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY || '').trim();
  const key = /^[a-f\d]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('PAYMENT_ENCRYPTION_KEY_NOT_CONFIGURED');
  return key;
}

function encryptionReady(): boolean { try { encryptionKey(); return true; } catch { return false; } }

function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${body.toString('base64')}`;
}

function decrypt(value: string): string {
  const [version, iv, tag, body] = value.split(':');
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('INVALID_PAYMENT_CREDENTIAL');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
}

export async function paymentSettingsSummary() {
  const data = (await ref().get()).data() || {};
  const summarize = (mode: PaymentMode) => {
    const value = (data[mode] || {}) as StoredMode;
    return { keyId: value.keyId || '', keySecretConfigured: Boolean(value.keySecret), webhookConfigured: Boolean(value.webhookSecret), creatorPlanId: value.creatorPlanId || '', academyPlanId: value.academyPlanId || '' };
  };
  return { test: summarize('test'), live: summarize('live'), liveEnabled: data.liveEnabled === true, encryptionReady: encryptionReady(), updatedAt: data.updatedAt || null };
}

export async function savePaymentSettings(mode: PaymentMode, input: Record<string, unknown>, actor: { uid: string; email?: string }) {
  const keyId = String(input.keyId || '').trim();
  const keySecret = String(input.keySecret || '').trim();
  const webhookSecret = String(input.webhookSecret || '').trim();
  const prefix = mode === 'test' ? 'rzp_test_' : 'rzp_live_';
  if (keyId && (!keyId.startsWith(prefix) || keyId.length > 100)) throw new Error('INVALID_RAZORPAY_KEY_ID');
  if (keySecret && (keySecret.length < 8 || keySecret.length > 200)) throw new Error('INVALID_RAZORPAY_KEY_SECRET');
  if (webhookSecret && webhookSecret.length > 200) throw new Error('INVALID_RAZORPAY_WEBHOOK_SECRET');
  if (!keyId && (keySecret || webhookSecret)) throw new Error('RAZORPAY_KEY_ID_REQUIRED');
  const plans = ['creatorPlanId', 'academyPlanId'] as const;
  const update: StoredMode = {};
  if (keyId) update.keyId = keyId;
  if (keySecret) update.keySecret = encrypt(keySecret);
  if (webhookSecret) update.webhookSecret = encrypt(webhookSecret);
  for (const field of plans) {
    if (input[field] !== undefined) {
      const value = String(input[field] || '').trim();
      if (value && !/^plan_[A-Za-z0-9_]{4,100}$/.test(value)) throw new Error('INVALID_RAZORPAY_PLAN_ID');
      update[field] = value;
    }
  }
  if (input.liveEnabled !== undefined) {
    if (mode !== 'live') throw new Error('INVALID_PAYMENT_MODE');
  }
  if (!Object.keys(update).length && input.liveEnabled === undefined) throw new Error('NO_PAYMENT_SETTINGS_CHANGES');
  await adminFirestore.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref());
    const current = snapshot.data() || {};
    if (keyId && current[mode]?.keyId && keyId !== current[mode].keyId && !keySecret) throw new Error('NEW_KEY_SECRET_REQUIRED');
    const next: Record<string, any> = { ...current, [mode]: { ...(current[mode] || {}), ...update }, ...(input.liveEnabled !== undefined ? { liveEnabled: input.liveEnabled === true } : {}), updatedAt: Date.now(), updatedBy: { uid: actor.uid, email: actor.email || '' } };
    if (next.liveEnabled && (!next.live?.keyId || !next.live?.keySecret)) throw new Error('LIVE_CREDENTIALS_REQUIRED');
    tx.set(ref(), next);
  });
  return paymentSettingsSummary();
}

export async function paymentConfig(mode: PaymentMode) {
  const data = (await ref().get()).data() || {};
  const stored = (data[mode] || {}) as StoredMode;
  const useStored = mode === 'test' || data.liveEnabled === true;
  const keyId = useStored ? String(stored.keyId || '') : String(process.env.RAZORPAY_KEY_ID || '');
  const keySecret = useStored && stored.keySecret ? decrypt(stored.keySecret) : mode === 'live' && !useStored ? String(process.env.RAZORPAY_KEY_SECRET || '') : '';
  const webhookSecret = useStored && stored.webhookSecret ? decrypt(stored.webhookSecret) : mode === 'live' && !useStored ? String(process.env.RAZORPAY_WEBHOOK_SECRET || '') : '';
  const creatorPlanId = useStored ? String(stored.creatorPlanId || '') : String(process.env.RAZORPAY_CREATOR_PLAN_ID || '');
  const academyPlanId = useStored ? String(stored.academyPlanId || '') : String(process.env.RAZORPAY_ACADEMY_PLAN_ID || '');
  return { keyId: keyId.trim(), keySecret: keySecret.trim(), webhookSecret: webhookSecret.trim(), creatorPlanId: creatorPlanId.trim(), academyPlanId: academyPlanId.trim() };
}
