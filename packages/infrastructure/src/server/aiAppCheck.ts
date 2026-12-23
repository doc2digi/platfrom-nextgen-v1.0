import type { Request } from 'express';
import { getAppCheck } from 'firebase-admin/app-check';
import { AIProtectionError } from './aiProtection';

export async function verifyAIAppCheck(req: Request) {
  if (process.env.AI_REQUIRE_APP_CHECK !== 'true') return;
  const token = req.headers['x-firebase-appcheck'];
  if (typeof token !== 'string') throw new AIProtectionError('App verification is required. Refresh the page and try again.', 403);
  try {
    const result = await getAppCheck().verifyToken(token, { consume: true });
    if (result.alreadyConsumed) throw new Error('TOKEN_REPLAY');
  } catch { throw new AIProtectionError('App verification failed. Refresh the page and try again.', 403); }
}
