import { expect, test, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ app: vi.fn(() => ({})), handle: vi.fn(async (event: any) => ({ statusCode: 200, body: event.path })), serverless: vi.fn() }));
vi.mock('../app', () => ({ createApiApp: mocks.app }));
vi.mock('serverless-http', () => ({ default: mocks.serverless.mockImplementation(() => mocks.handle) }));
vi.mock('@netlify/aws-lambda-compat', () => ({ withLambda: (handler: any) => handler }));
import handler from '../../../../../netlify/functions/api';
test('warm invocations reuse route registration while keeping requests separate', async () => {
  expect(await (handler as any)({ path: '/one' }, {})).toEqual({ statusCode: 200, body: '/one' });
  expect(await (handler as any)({ path: '/two' }, {})).toEqual({ statusCode: 200, body: '/two' });
  expect(mocks.app).toHaveBeenCalledTimes(1);
  expect(mocks.serverless).toHaveBeenCalledTimes(1);
  expect(mocks.handle).toHaveBeenCalledTimes(2);
});
