// @vitest-environment node
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import broker from './broker';
import { authOrigin, products } from '../../packages/types';
const state = vi.hoisted(() => ({
  grants: new Map<string, any>(),
  revoke: vi.fn(),
  verifyId: vi.fn(),
  createSession: vi.fn(),
  initialized: true,
}));
vi.mock('firebase-admin/app', () => ({ getApps: () => state.initialized ? [{}] : [], cert: vi.fn(), initializeApp: vi.fn() }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: state.verifyId,
    createSessionCookie: state.createSession,
    verifySessionCookie: async (value: string) => {
      if (value !== 'session') throw Error();
      return { uid: 'learner', auth_time: 100 };
    },
    getUser: async () => ({ disabled: false }),
    createCustomToken: async () => 'custom-token',
    revokeRefreshTokens: state.revoke,
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  Timestamp: { fromMillis: (n: number) => ({ toMillis: () => n }) },
  getFirestore: () => ({
    collection: () => ({
      doc: (id: string) => ({
        id,
        create: async (data: unknown) => state.grants.set(id, data),
      }),
    }),
    runTransaction: async (fn: Function) =>
      fn({
        get: async (ref: { id: string }) => ({
          data: () => state.grants.get(ref.id),
        }),
        delete: (ref: { id: string }) => state.grants.delete(ref.id),
      }),
  }),
}));
function call(
  origin: string,
  body: object,
  cookie = '__Host-cogverse=session',
) {
  return broker(
    new Request(authOrigin + '/sso', {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}
const verifier = 'a'.repeat(43);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const authorize = { action: 'authorize', product: 'academy', challenge };
describe('SSO authorization grants', () => {
  it('reports missing or malformed server credentials as service errors, never request errors', async () => {
    state.initialized = false;
    const previous = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
    try {
      for (const value of [undefined, 'not-json', '{}']) {
        if (value === undefined) delete process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
        else process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON = value;
        const response = await call(authOrigin, authorize, '');
        expect(response.status).toBe(503);
        expect(await response.json()).toMatchObject({ code: 'AUTH_SERVER_CONFIGURATION' });
      }
    } finally {
      state.initialized = true;
      if (previous === undefined) delete process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
      else process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON = previous;
    }
  });
  it('rejects malformed and non-object client JSON as request errors', async () => {
    for (const body of ['{', 'null', '[]']) {
      const response = await broker(new Request(authOrigin + '/sso', {
        method: 'POST', headers: { origin: authOrigin, 'Content-Type': 'application/json' }, body,
      }));
      expect(response.status).toBe(400);
      expect(await response.json()).toHaveProperty('message');
    }
  });
  it('creates a host-only session after a recent verified Google sign-in', async () => {
    state.verifyId.mockResolvedValue({
      email_verified: true,
      firebase: { sign_in_provider: 'google.com' },
      auth_time: Math.floor(Date.now() / 1000),
    });
    state.createSession.mockResolvedValue('newsession');
    const response = await call(authOrigin, {
      action: 'session',
      idToken: 'id-token',
    });
    expect(state.verifyId).toHaveBeenCalledWith('id-token', true);
    expect(response.headers.get('set-cookie')).toContain(
      '__Host-cogverse=newsession; Path=/; Secure; HttpOnly; SameSite=Strict',
    );
    state.verifyId.mockResolvedValue({
      email_verified: true,
      firebase: { sign_in_provider: 'google.com' },
      auth_time: 1,
    });
    expect(
      (await call(authOrigin, { action: 'session', idToken: 'old' })).status,
    ).toBe(401);
  });
  it('requires a verified session, exact origin and allowlisted destination', async () => {
    expect((await call(authOrigin, authorize, '')).status).toBe(401);
    expect((await call('https://unlisted.example', authorize)).status).toBe(
      403,
    );
    expect(
      (await call(authOrigin, { ...authorize, product: 'unlisted' })).status,
    ).toBe(400);
  });
  it('binds exchange to the initiating client and consumes the grant', async () => {
    const { code } = await (await call(authOrigin, authorize)).json();
    const exchange = { action: 'exchange', code, verifier };
    expect((await call(products.vlearn, exchange)).status).toBe(401);
    expect(
      (await call(products.academy, { ...exchange, verifier: 'b'.repeat(43) }))
        .status,
    ).toBe(401);
    expect(await (await call(products.academy, exchange)).json()).toEqual({
      token: 'custom-token',
    });
    expect((await call(products.academy, exchange)).status).toBe(401);
  });
  it('resumes only the calling product using its session cookie', async () => {
    const resume = { ...authorize, action: 'resume' };
    expect((await call(products.academy, resume)).status).toBe(200);
    expect((await call(products.vlearn, resume)).status).toBe(400);
    expect((await call(products.academy, resume, '')).status).toBe(401);
  });
  it('rejects expired grants', async () => {
    const { code } = await (await call(authOrigin, authorize)).json();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 61000);
      expect(
        (await call(products.academy, { action: 'exchange', code, verifier }))
          .status,
      ).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
  it('clears the host cookie and revokes Firebase refresh tokens', async () => {
    const response = await call(authOrigin, { action: 'logout' });
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(state.revoke).toHaveBeenCalledWith('learner');
  });
  it('does not let one product change central settings or sign out another product', async () => {
    expect((await call(products.academy, { action: 'logout' })).status).toBe(403);
    expect((await call(products.vlearn, { action: 'profile' })).status).toBe(401);
    expect((await call(authOrigin, { action: 'profile' }, '')).status).toBe(401);
  });
});
