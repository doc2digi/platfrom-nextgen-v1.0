import { useEffect, useState, type Ref } from 'react';
import type { TraceResult } from '../../../../packages/runtimes/python/src/runtime';

function TraceValue({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('items' in value) || !Array.isArray(value.items)) return <code>{JSON.stringify(value)}</code>;
  return <span className="pyl-values" aria-label={String(value.kind)}>{value.items.map((item, index) => (
    <span key={index} className="pyl-value">{value.kind === 'dict' && Array.isArray(item)
      ? <><TraceValue value={item[0]} /> &rarr; <TraceValue value={item[1]} /></>
      : <><small>{index}</small><TraceValue value={item} /></>}</span>
  ))}</span>;
}

export function TraceViewer({ result, source, onLine, onBack, headingRef, active, notes }: {
  result: TraceResult; source: string; onLine: (line: number) => void; onBack: () => void; headingRef: Ref<HTMLHeadingElement>;
  active: boolean; notes?: Record<number, string>;
}) {
  const t = (text: string) => text;
  const [index, setIndex] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState(1);
  const frames = result.frames.filter(frame => frame.lineNumber > 0);
  const frame = frames[index];
  const last = frames.length - 1;
  useEffect(() => { if (frame) onLine(frame.lineNumber); }, [frame, onLine]);
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => {
    if (!playing || index >= last) return;
    const timer = setTimeout(() => {
      setIndex(index + 1);
      if (index + 1 === last) setPlaying(false);
    }, 850 / speed);
    return () => clearTimeout(timer);
  }, [index, last, playing, speed]);
  if (!frame) return <p>{t('No executable lines were traced.')}</p>;
  const seek = (next: number) => { setPlaying(false); setIndex(next); };
  const iteration = frame.event === 'line' ? frames.slice(0, index + 1).filter(step =>
    step.event === 'line' && step.lineNumber === frame.lineNumber && step.functionName === frame.functionName).length : 0;
  const sourceLines = source.split(/\r?\n/);
  const start = Math.max(0, frame.lineNumber - 2);
  const step = `Step ${index + 1} of ${frames.length}`;
  return <section className="pyl-stack" aria-label={t("Execution visualization")}>
    <div className="pyl-actions pyl-trace-heading">
      <h3 ref={headingRef} tabIndex={-1}>{t('Execution trace')}</h3>
      <button type="button" onClick={() => { setPlaying(false); onBack(); }}>{t('Back to code')}</button>
    </div>
    <div className="pyl-actions">
      <button type="button" disabled={index === 0} onClick={() => seek(index - 1)}>{t('Previous step')}</button>
      <button className="pyl-primary" type="button" disabled={index === last} onClick={() => seek(index + 1)}>{t('Next step')}</button>
      <button type="button" disabled={index === 0} onClick={() => seek(0)}>{t('Restart trace')}</button>
    </div>
    <label>{step}<input aria-label={t("Trace timeline")} aria-valuetext={step} type="range" min={0} max={last} value={index} onChange={event => seek(Number(event.target.value))} /></label>
    {result.truncated && <p>{t('The first 220 events are shown.')}</p>}
    <p role="status">{frame.event === 'line' ? t('Before line') : t(frame.event)} {frame.lineNumber || '—'}{iteration > 1 ? ` · visit ${iteration}` : ''}</p>
    {frame.lineNumber > 0 && frame.lineNumber <= sourceLines.length && <pre className="pyl-trace-source" aria-label={t('Source near this step')}>
      {sourceLines.slice(start, frame.lineNumber + 1).map((line, offset) => <span key={start + offset}
        aria-current={start + offset + 1 === frame.lineNumber ? 'step' : undefined}>
        <span aria-hidden="true">{start + offset + 1}</span><code>{line || ' '}</code>
      </span>)}
    </pre>}
    {notes?.[frame.lineNumber] && <p>{t(notes[frame.lineNumber])}</p>}
    <h4>{t('Variable memory')}</h4>
    {Object.keys(frame.variables).length ? <dl className="pyl-memory">{Object.entries(frame.variables).map(([name, value]) =>
      <div key={name} data-changed={frame.changedVariables.includes(name)}><dt>{name}</dt><dd><TraceValue value={value} /></dd></div>)}</dl> : <p>{t('No local variables yet.')}</p>}
    {frame.event === 'return' && <p>{t('Return value')} <code>{JSON.stringify(frame.returnValue)}</code></p>}
    {(frame.exception || index === last && result.error) && <p role="alert">
      {(frame.exception ?? result.error)?.type}  |  {(frame.exception ?? result.error)?.message}
    </p>}
    <h4>{t('Output so far')}</h4><pre>{frame.stdout || t('(no output)')}</pre>
    <details className="pyl-stack"><summary>{t('Playback and call stack')}</summary>
      <div className="pyl-actions">
        <button type="button" disabled={last === 0} onClick={() => { if (index === last) setIndex(0); setPlaying(!playing); }}>{playing ? t('Pause') : t('Play')}</button>
        <button type="button" disabled={index === last} onClick={() => seek(last)}>{t('Last')}</button>
        <label>{t('Speed')} <select value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value={0.5}>0.5x</option><option value={1}>1x</option><option value={2}>2x</option></select></label>
      </div>
      <h4>{t('Call stack')}</h4>
      <ol>{frame.callStack.map((item, i) => <li key={i}><code>{item.functionName}</code>  |  {t('line')} {item.lineNumber}</li>)}</ol>
    </details>
  </section>;
}
