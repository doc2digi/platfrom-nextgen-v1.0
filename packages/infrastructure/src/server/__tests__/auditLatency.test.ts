import { EventEmitter } from 'node:events';
import type { Express } from 'express';
import { beforeEach, expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verify: vi.fn(), write: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../firebaseRuntime', () => ({ adminAuth: { verifyIdToken: mocks.verify }, apiTraceFirestore: { collection: () => ({ doc: () => ({ set: mocks.write }) }) } }));
import { registerAuditMiddleware } from '../auditMiddleware';
let middleware: any;
beforeEach(() => {
  mocks.verify.mockReset(); mocks.write.mockClear();
  registerAuditMiddleware({ use: (handler: any) => { middleware = handler; } } as unknown as Express);
});
const req = () => ({ method: 'GET', path: '/api/platform/lessons', headers: { authorization: 'Bearer token' }, socket: { remoteAddress: '127.0.0.1' } });
const res = () => Object.assign(new EventEmitter(), { statusCode: 200, setHeader: vi.fn() });
test('audit runs after the route and reuses the authorized actor without token verification', async () => {
  const request: any = req(); const response = res(); const next = vi.fn();
  await middleware(request, response, next);
  expect(next).toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
  request.user = { uid: 'admin', email: 'admin@example.com', role: 'platform_admin' };
  response.emit('finish');
  await vi.waitFor(() => expect(mocks.write).toHaveBeenCalled());
  expect(mocks.verify).not.toHaveBeenCalled();
  expect(mocks.write.mock.calls[0][0]).toMatchObject({ path: '/api/platform/lessons', actor: { uid: 'admin' }, statusCode: 200 });
});
test('legacy attribution cannot delay the response even when verification stalls', async () => {
  let release!: (value: any) => void;
  mocks.verify.mockReturnValue(new Promise(resolve => { release = resolve; }));
  const next = vi.fn(); const response = res();
  await middleware(req(), response, next);
  expect(next).toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
  response.emit('finish');
  expect(mocks.verify).toHaveBeenCalledTimes(1);
  expect(mocks.write).not.toHaveBeenCalled();
  release({ uid: 'legacy' });
  await vi.waitFor(() => expect(mocks.write).toHaveBeenCalled());
});
test('invalid fallback tokens never create attributed traces', async () => {
  mocks.verify.mockRejectedValue(new Error('invalid token'));
  const response = res();
  await middleware(req(), response, vi.fn());
  response.emit('finish');
  await Promise.resolve(); await Promise.resolve();
  expect(mocks.write).not.toHaveBeenCalled();
});
