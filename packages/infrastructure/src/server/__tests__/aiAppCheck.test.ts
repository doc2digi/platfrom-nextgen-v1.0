import { afterEach, expect, test, vi } from 'vitest';
const verify = vi.hoisted(() => vi.fn());
vi.mock('firebase-admin/app-check', () => ({ getAppCheck: () => ({ verifyToken: verify }) }));
vi.mock('../aiProtection', () => ({ AIProtectionError: class extends Error { constructor(message: string, public status: number) { super(message); } } }));
import { verifyAIAppCheck } from '../aiAppCheck';
afterEach(() => { vi.unstubAllEnvs(); verify.mockReset(); });
test('enforced App Check rejects missing, invalid, and replayed tokens', async () => {
  vi.stubEnv('AI_REQUIRE_APP_CHECK','true');
  await expect(verifyAIAppCheck({headers:{}} as any)).rejects.toMatchObject({status:403});
  verify.mockRejectedValueOnce(new Error('invalid'));
  await expect(verifyAIAppCheck({headers:{'x-firebase-appcheck':'bad'}} as any)).rejects.toMatchObject({status:403});
  verify.mockResolvedValueOnce({alreadyConsumed:true});
  await expect(verifyAIAppCheck({headers:{'x-firebase-appcheck':'replayed'}} as any)).rejects.toMatchObject({status:403});
  verify.mockResolvedValueOnce({alreadyConsumed:false});
  await expect(verifyAIAppCheck({headers:{'x-firebase-appcheck':'fresh'}} as any)).resolves.toBeUndefined();
  expect(verify).toHaveBeenLastCalledWith('fresh',{consume:true});
});
