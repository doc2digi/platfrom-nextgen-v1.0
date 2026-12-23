import { Component, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import type { LearningAsset, LearningMode, RuntimeEvent, RuntimeSnapshot } from '../../../../contracts/learningRuntime';
import { record, type RuntimeRegistry, type RuntimeSession } from './registry';

export type RuntimeView = ComponentType<{ runtime: RuntimeSession }>;

class ViewBoundary extends Component<{ children: ReactNode; report: (error: Error) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.report(error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function RuntimeHost({ asset, registry, mode, onEvent, inspector, chrome = 'default', previewSeek }: {
  asset: LearningAsset;
  registry: RuntimeRegistry<RuntimeView>;
  mode: LearningMode;
  onEvent?: (event: RuntimeEvent) => void;
  chrome?: 'default' | 'embedded';
  /** Author-only requested chapter position; never bypasses mode restrictions. */
  previewSeek?: number;
  inspector?: (runtime: RuntimeSession, state: unknown) => ReactNode;
}) {
  const [mounted, setMounted] = useState<{
    asset: LearningAsset; runtime: RuntimeSession; view: RuntimeView;
  }>();
  const [error, setError] = useState('');
  const [, redraw] = useState(0);
  const [saved, setSaved] = useState<RuntimeSnapshot>();
  const callback = useRef(onEvent);
  const currentMode = useRef(mode);
  const heading = useId();
  callback.current = onEvent;
  currentMode.current = mode;

  useEffect(() => {
    setError('');
    setSaved(undefined);
    let active = true;
    try {
      const instance = registry.create(asset, currentMode.current, event => {
        if (event) callback.current?.(event);
        if (active) redraw(value => value + 1);
      });
      setMounted({ asset, ...instance });
      void instance.runtime.start();
      return () => { active = false; instance.runtime.dispose(); };
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setError(message);
      callback.current?.({ type: 'runtime-error', message });
    }
  }, [asset, registry]);
  useEffect(() => { mounted?.runtime.setMode(mode); }, [mounted, mode]);

  const instance = mounted?.asset === asset ? mounted : undefined;
  const runtime = instance?.runtime;
  useEffect(() => {
    if (mode === 'preview' && previewSeek !== undefined && runtime?.allows('seek')) void runtime.dispatch({type:'seek',seconds:previewSeek});
  }, [runtime, runtime?.status, mode, previewSeek]);
  const state = runtime?.status === 'ready' ? runtime.capture().state : undefined;
  const position = record(state) && typeof state.position === 'number' ? state.position : 0;
  const duration = record(state) && typeof state.duration === 'number' ? state.duration : undefined;
  const View = instance?.view;
  const restricted = mode === 'follow-host' ||
    (mode === 'review' && !runtime?.capabilities.includes('play'));
  return <section aria-labelledby={heading}>
    <h2 id={heading} className={chrome === 'embedded' ? 'sr-only' : undefined}>{asset.title}</h2>
    {chrome === 'default' && <p>{asset.description}</p>}
    {!error && (!runtime || runtime.status === 'loading') && <p role="status">Loading runtime…</p>}
    {(error || runtime?.error) && <p role="alert">{error || runtime?.error}</p>}
    {runtime && View && runtime.status !== 'error' && <ViewBoundary key={JSON.stringify([asset.assetId, asset.revision, asset.schemaVersion])}
      report={reason => runtime.notify({ type: 'runtime-error', message: reason.message })}>
      <div inert={restricted}><View runtime={runtime}/></div>
    </ViewBoundary>}
    {chrome === 'default' && runtime?.status === 'ready' && <div aria-label="Runtime controls" style={{display:'flex', flexWrap:'wrap', alignItems:'center', gap:8}}>
      {runtime.allows('play') && <button onClick={() => void runtime.dispatch({ type: 'play' })}>Play</button>}
      {runtime.allows('pause') && <button onClick={() => void runtime.dispatch({ type: 'pause' })}>Pause</button>}
      {runtime.allows('seek') && <form onSubmit={event => {
        event.preventDefault();
        void runtime.dispatch({ type:'seek', seconds:Number(new FormData(event.currentTarget).get('seconds')) });
      }}>
        <label>Seek (seconds) <input name="seconds" type="number" min={0} max={duration} step="any" required
          defaultValue={0} style={{width:'6em'}}/></label> <button>Seek</button>
      </form>}
      {runtime.capabilities.includes('seek') && <span>{position.toFixed(1)} s{duration === undefined ? '' : ` / ${duration} s`}</span>}
      {runtime.allows('speed') && <label>Speed <select value={record(state) ? Number(state.speed) : 1}
        onChange={event => void runtime.dispatch({ type:'speed', speed:Number(event.target.value) })}>
        {[0.5, 1, 1.5, 2].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
      </select></label>}
      {runtime.allows('reset') && <button onClick={() => void runtime.dispatch({ type:'reset' })}>Reset</button>}
      {runtime.capabilities.includes('restore') && <button onClick={() => setSaved(runtime.capture())}>Capture state</button>}
      {runtime.allows('restore') && <button disabled={!saved} onClick={() => saved && runtime.restore(saved)}>Restore state</button>}
    </div>}
    {runtime && inspector?.(runtime, state)}
  </section>;
}
