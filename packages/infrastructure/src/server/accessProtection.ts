import { createHash } from "node:crypto";
import type { Request } from "express";
import { adminFirestore } from "./firebaseRuntime";

export class AccessProtectionError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function configuredLimit(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000
    ? value
    : fallback;
}
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const burst = new Map<string, { count: number; until: number }>();
export function clientIp(req: Request) {
  return String(req.ip || req.socket?.remoteAddress || "unknown");
}
export function protectBurst(key: string, max = 30, windowMs = 60_000) {
  const now = Date.now();
  if (burst.size > 10_000) {
    for (const [id, value] of burst) if (value.until <= now) burst.delete(id);
  }
  const value = burst.get(key);
  if (value && value.until > now) {
    if (++value.count > max)
      throw new AccessProtectionError(
        429,
        "Too many requests. Please wait a minute and try again.",
      );
  } else {
    if (burst.size >= 20_000)
      throw new AccessProtectionError(429, "Please try again in a minute.");
    burst.set(key, { count: 1, until: now + windowMs });
  }
}
export async function consumeLimits(
  limits: { key: string; max: number; windowMs: number }[],
  transaction?: FirebaseFirestore.Transaction,
) {
  const now = Date.now();
  const entries = limits.map((limit) => ({
    ...limit,
    ref: adminFirestore
      .collection("publicAccessLimits")
      .doc(digest(`${limit.key}:${Math.floor(now / limit.windowMs)}`)),
  }));
  const consume = async (transaction: FirebaseFirestore.Transaction) => {
    const snapshots = await Promise.all(
      entries.map((entry) => transaction.get(entry.ref)),
    );
    if (
      snapshots.some(
        (snapshot, index) =>
          Number(snapshot.data()?.count || 0) >= entries[index].max,
      )
    )
      throw new AccessProtectionError(
        429,
        "The access limit has been reached. Please try later or sign in to continue.",
      );
    entries.forEach((entry, index) =>
      transaction.set(
        entry.ref,
        {
          count: Number(snapshots[index].data()?.count || 0) + 1,
          expiresAt: new Date(now + entry.windowMs * 2),
        },
        { merge: true },
      ),
    );
  };
  if (transaction) await consume(transaction);
  else await adminFirestore.runTransaction(consume);
}
export async function checkHuman(req: Request, action: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (action === "free_lesson" && process.env.NODE_ENV === "production")
      throw new AccessProtectionError(
        503,
        "Guest learning is temporarily unavailable. Sign in to continue.",
      );
    return;
  }

  const token = String(req.body?.humanToken || "");
  if (!token || token.length > 2048)
    throw new AccessProtectionError(
      403,
      "Complete the security check to continue.",
    );
  const response = await fetch(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    {
      method: "POST",
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: clientIp(req),
      }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  const result = (await response.json()) as {
    success?: boolean;
    action?: string;
    hostname?: string;
  };
  const allowedHost = process.env.TURNSTILE_HOSTNAME;
  if (
    !result.success ||
    result.action !== action ||
    (allowedHost && result.hostname !== allowedHost)
  )
    throw new AccessProtectionError(
      403,
      "The security check expired. Please try again.",
    );
}
