import { afterEach, expect, test, vi } from 'vitest';
import { traceLoadStage } from '../loadTiming';

afterEach(() => { vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

test('normal visits do not record diagnostics', async () => {
  const measure = vi.spyOn(performance, 'measure');
  expect(await traceLoadStage('token', async () => 'result')).toBe('result');
  expect(measure).not.toHaveBeenCalled();
});

test('opt-in tracing records successful and failed phases without changing results', async () => {
  window.history.replaceState(null, '', '/admin/platform/lessons?traceLoad=1');
  const measure = vi.spyOn(performance, 'measure');
  expect(await traceLoadStage('token', async () => 'result')).toBe('result');
  await expect(traceLoadStage('request', async () => { throw new Error('failed'); })).rejects.toThrow('failed');
  expect(measure).toHaveBeenCalledWith('load:token', expect.objectContaining({ start: expect.any(Number), end: expect.any(Number) }));
  expect(measure).toHaveBeenCalledWith('load:request', expect.objectContaining({ start: expect.any(Number), end: expect.any(Number) }));
});
