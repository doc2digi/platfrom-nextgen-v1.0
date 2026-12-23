import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { BrowserPythonRuntime, type TraceResult } from '../../../../packages/runtimes/python/src/runtime';
import { TraceViewer } from './TraceViewer';
import './python-lab.css';

export function PythonLabScreen() {
  const { isAuthenticated } = useAuth();
  const [code, setCode] = useState('print("Hello, Python!")');
  const [result, setResult] = useState<TraceResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const runtime = useRef<BrowserPythonRuntime | null>(null);
  const onLine = useCallback((line: number) => {
    editor.current?.setSelectionRange(0, 0);
    editor.current?.setAttribute('data-trace-line', String(line));
  }, []);
  const backToCode = useCallback(() => editor.current?.focus(), []);
  useEffect(() => () => { void runtime.current?.stop(); }, []);
  if (!isAuthenticated) return <p className="p-6">Sign in to open the Python workspace.</p>;
  async function run() {
    if (!host.current || busy) return;
    runtime.current ??= new BrowserPythonRuntime(host.current);
    setBusy(true); setResult(undefined); setError('');
    try { setResult(await runtime.current.trace({ code })); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to run Python.'); }
    finally { setBusy(false); }
  }
  const source = code;
  return <main className="pyl-workspace pyl-stack" aria-label="Python workspace">
    <header><p className="pyl-eyebrow">CogverseAI Academy</p><h1>Python workspace</h1><p>Write and run Python. Execution stays in the browser.</p></header>
    <label className="pyl-panel pyl-stack">Python code<textarea ref={editor} aria-label="Python code" rows={14} spellCheck={false} value={code} readOnly={busy}
      onChange={event => { setCode(event.target.value); setResult(undefined); setError(''); }}/></label>
    <div className="pyl-actions"><button type="button" disabled={busy} onClick={() => void run()}>Run and trace</button><button type="button" disabled={!busy} onClick={() => void runtime.current?.stop()}>Stop</button>{busy && <span role="status">Running Python…</span>}</div>
    <div ref={host} hidden />{error && <p role="alert">{error}</p>}
    {result && <>{(result.stdout || result.stderr) && <pre>{result.stdout}{result.stderr}</pre>}<TraceViewer result={result} source={source} onLine={onLine} onBack={backToCode} headingRef={heading} active/></>}
  </main>;
}
