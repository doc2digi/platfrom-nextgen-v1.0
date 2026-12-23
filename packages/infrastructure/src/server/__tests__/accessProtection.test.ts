import { afterEach, expect, test, vi } from 'vitest';
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {} }));
import { checkHuman, configuredLimit } from '../accessProtection';
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
test('production guest creation fails closed without CAPTCHA configuration', async () => {
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('TURNSTILE_SECRET_KEY', '');
  await expect(checkHuman({ body: {} } as any, 'free_lesson')).rejects.toThrow('temporarily unavailable');
});
test('CAPTCHA tokens must match the action and configured hostname', async () => {
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test-secret'); vi.stubEnv('TURNSTILE_HOSTNAME', 'vlearn.example.com');
  const fetchMock = vi.fn().mockResolvedValue({ json: async () => ({ success: true, action: 'sign_in', hostname: 'vlearn.example.com' }) });
  vi.stubGlobal('fetch', fetchMock);
  await expect(checkHuman({ body: { humanToken: 'token' }, ip: '127.0.0.1' } as any, 'free_lesson')).rejects.toThrow('security check');
  fetchMock.mockResolvedValue({ json: async () => ({ success: true, action: 'free_lesson', hostname: 'attacker.example.com' }) });
  await expect(checkHuman({ body: { humanToken: 'token' }, ip: '127.0.0.1' } as any, 'free_lesson')).rejects.toThrow('security check');
  fetchMock.mockResolvedValue({ json: async () => ({ success: true, action: 'free_lesson', hostname: 'vlearn.example.com' }) });
  await expect(checkHuman({ body: { humanToken: 'token' }, ip: '127.0.0.1' } as any, 'free_lesson')).resolves.toBeUndefined();
});
test('invalid limit settings cannot disable quotas', () => {
  for (const value of ['0', '-1', 'NaN', 'Infinity']) { vi.stubEnv('TEST_ACCESS_LIMIT', value); expect(configuredLimit('TEST_ACCESS_LIMIT', 20)).toBe(20); }
  vi.stubEnv('TEST_ACCESS_LIMIT', '30'); expect(configuredLimit('TEST_ACCESS_LIMIT', 20)).toBe(30);
});
