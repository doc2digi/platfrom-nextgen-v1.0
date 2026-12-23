import { createHash } from 'node:crypto';
import { adminFirestore } from './firebaseRuntime';

const RATE_LIMITS = 'aiRateLimits';
const CACHE = 'aiResponseCache';
const MAX_CACHE_BYTES = 850_000;

function removeUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefined(item)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, removeUndefined(item)]),
    ) as T;
  }
  return value;
}

export interface SharedCacheEntry<T = any> { data: T; timestamp: number; expiresAt: number }

function documentId(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function consumeSharedRateLimit(key: string, limit: number, windowMs = 60_000): Promise<boolean> {
  const ref = adminFirestore.collection(RATE_LIMITS).doc(documentId(key));
  const now = Date.now();
  return adminFirestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.data() as { count?: number; resetAt?: number } | undefined;
    if (!current || Number(current.resetAt || 0) <= now) {
      transaction.set(ref, { count: 1, resetAt: now + windowMs, updatedAt: now });
      return true;
    }
    if (Number(current.count || 0) >= limit) return false;
    transaction.update(ref, { count: Number(current.count || 0) + 1, updatedAt: now });
    return true;
  });
}

export async function getSharedCache<T>(key: string): Promise<SharedCacheEntry<T> | null> {
  const snapshot = await adminFirestore.collection(CACHE).doc(documentId(key)).get();
  if (!snapshot.exists) return null;
  const entry = snapshot.data() as SharedCacheEntry<T>;
  if (!entry.expiresAt || entry.expiresAt <= Date.now()) return null;
  return entry;
}

export async function setSharedCache<T>(key: string, data: T, ttlMs: number): Promise<void> {
  const safeData = removeUndefined(data);
  const serialized = JSON.stringify(safeData);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_CACHE_BYTES) return;
  const now = Date.now();
  await adminFirestore.collection(CACHE).doc(documentId(key)).set({ data: safeData, timestamp: now, expiresAt: now + ttlMs, updatedAt: now });
}
