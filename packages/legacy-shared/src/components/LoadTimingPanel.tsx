import { useEffect, useState } from 'react';
import { loadTimingEnabled } from '../../../infrastructure/src/client/loadTiming';

type Row = { name: string; start: number; duration: number; detail: string };
const ms = (value: number) => `${Math.round(value)} ms`;

/** Opt-in diagnostics: no headers, tokens, response bodies or query strings. */
export function LoadTimingPanel() {
  const enabled = loadTimingEnabled();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const read = () => {
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const navigation = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      setRows([
        ...navigation.map(entry => ({ name: 'Initial HTML', start: entry.startTime, duration: entry.responseEnd,
          detail: `First byte ${ms(entry.responseStart)}; DOM ready ${ms(entry.domContentLoadedEventEnd)}` })),
        ...resources.filter(entry => new URL(entry.name).origin === location.origin && new URL(entry.name).pathname.startsWith('/api/'))
          .map(entry => ({ name: new URL(entry.name).pathname, start: entry.startTime, duration: entry.duration,
            detail: `First byte ${ms(entry.responseStart - entry.startTime)}; download ${ms(entry.responseEnd - entry.responseStart)}. ${entry.serverTiming?.map(span => `${span.name}: ${ms(span.duration)}`).join('; ') || 'Server breakdown requires the instrumented deployment.'}` })),
        ...performance.getEntriesByType('measure').filter(entry => entry.name.startsWith('load:'))
          .map(entry => ({ name: entry.name.slice(5), start: entry.startTime, duration: entry.duration, detail: 'Client phase; may overlap request rows.' })),
      ].sort((a, b) => a.start - b.start));
    };
    read();
    const timer = window.setInterval(read, 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  if (!enabled) return null;
  return <details open className="fixed bottom-2 right-2 z-[9999] max-h-[55vh] w-[min(95vw,850px)] overflow-auto rounded-xl border border-slate-400 bg-white p-3 text-xs text-slate-950 shadow-xl">
    <summary className="cursor-pointer font-bold">Page load timing (milliseconds)</summary>
    <p className="my-2">Start is measured from navigation. Overlapping phases must not be added. Reload to capture a fresh visit. App total excludes hosting cold start and network travel.</p>
    <table className="w-full text-left"><thead><tr><th>Stage / request</th><th>Start</th><th>Duration</th><th>Breakdown</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index} className="border-t border-slate-200 align-top"><td className="break-all p-1">{row.name}</td><td className="whitespace-nowrap p-1">{ms(row.start)}</td><td className="whitespace-nowrap p-1 font-bold">{ms(row.duration)}</td><td className="p-1">{row.detail}</td></tr>)}</tbody>
    </table>
  </details>;
}
