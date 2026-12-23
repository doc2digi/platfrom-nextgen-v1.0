export const loadTimingEnabled = () => typeof window !== 'undefined'
  && new URLSearchParams(window.location.search).get('traceLoad') === '1';

export async function traceLoadStage<T>(name: string, work: () => Promise<T>): Promise<T> {
  if (!loadTimingEnabled()) return work();
  const start = performance.now();
  try { return await work(); }
  finally { performance.measure(`load:${name}`, { start, end: performance.now() }); }
}
