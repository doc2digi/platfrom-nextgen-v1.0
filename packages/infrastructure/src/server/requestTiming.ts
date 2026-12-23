import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestHandler } from 'express';

type Span = { name: string; duration: number };
const context = new AsyncLocalStorage<Span[]>();

export async function timeStage<T>(name: string, work: () => Promise<T>): Promise<T> {
  const spans = context.getStore();
  if (!spans) return work();
  const start = performance.now();
  try { return await work(); }
  finally { spans.push({ name, duration: performance.now() - start }); }
}

/** Numeric timings only. Nested/parallel spans overlap; do not sum them. */
export const requestTiming: RequestHandler = (_req, res, next) => {
  const start = performance.now();
  const spans: Span[] = [];
  const writeHead = res.writeHead;
  res.writeHead = function (...args: Parameters<typeof writeHead>) {
    const values = [...spans, { name: 'app_total', duration: performance.now() - start }];
    res.setHeader('Server-Timing', values.map(span => `${span.name};dur=${span.duration.toFixed(1)}`).join(', '));
    return writeHead.apply(this, args);
  } as typeof writeHead;
  context.run(spans, next);
};
