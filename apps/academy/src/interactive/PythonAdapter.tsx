import {useState,useRef,useEffect,useCallback} from 'react';
import {BrowserPythonRuntime,type TraceResult} from '../../../../packages/runtimes/python/src/runtime';
import {TraceViewer} from '../python-lab/TraceViewer';
import type {Value} from './engine';
import '../python-lab/python-lab.css';
export default function PythonAdapter({props}:{type:string;props:Record<string,Value>}){return <PythonCode starter={String(props.starter??'print("Hello")')}/>}
function PythonCode({ starter }: { starter: string }) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const traceHeading = useRef<HTMLHeadingElement>(null);
  const runtime = useRef<BrowserPythonRuntime | null>(null);
  const [code, setCode] = useState(starter);
  const [run, setRun] = useState<{ source: string; result: TraceResult }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { void runtime.current?.stop(); }, []);
  useEffect(() => { if (run) traceHeading.current?.focus(); }, [run]);
  const onLine = useCallback(() => {}, []);
  const backToCode = useCallback(() => editor.current?.focus(), []);

  async function runPython() {
    if (!host.current || busy) return;
    runtime.current ??= new BrowserPythonRuntime(host.current);
    setRun(undefined);
    setBusy(true);
    setError('');
    try { setRun({ source: code, result: await runtime.current.trace({ code }) }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to run Python.'); }
    finally { setBusy(false); }
  }
  const hasSteps = run?.result.frames.some(frame => frame.lineNumber > 0);
  return <div>
    <label>Python code<textarea ref={editor} rows={8} spellCheck={false} value={code} readOnly={busy}
      onChange={event => { setCode(event.target.value); setRun(undefined); setError(''); }}/></label>
    <button type="button" disabled={busy} onClick={() => void runPython()}>Run and trace</button>{' '}
    <button type="button" disabled={!busy} onClick={() => void runtime.current?.stop()}>Stop</button>
    {busy && <p role="status">Running Python…</p>}
    <div ref={host}/>
    {error && <p role="alert">{error}</p>}
    {run && <>
      {(run.result.stdout || run.result.stderr) && <pre>{run.result.stdout}{run.result.stderr}</pre>}
      {hasSteps ? <TraceViewer result={run.result} source={run.source} onLine={onLine} onBack={backToCode}
        headingRef={traceHeading} active/> : run.result.error ?
        <p role="alert">{run.result.error.type} · {run.result.error.message}</p> : <p>No executable lines were traced.</p>}
    </>}
  </div>;
}
