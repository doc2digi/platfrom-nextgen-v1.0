import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { CODE_LANGUAGES, CODE_LABELS, CODE_MAIN_FILES, codingFiles, validateCodingFilename, createCodingWorkspace, type CodeLanguage, type CodingWorkspaceDocument } from '../../../../packages/domain/src/coding/types';
import { Code2, FileCode2, Play, Plus, Square, Terminal, Trash2 } from 'lucide-react';
import './coding-workspace.css';
import { executionFrame, webPreview } from '../../../../packages/runtimes/python/src/sandbox/sandbox';
import { prepareJavaScriptModules } from '../../../../packages/runtimes/python/src/sandbox/javascriptModules';
import { nodeProjectFiles, syncNodeProject } from './nodeProject';
type PythonExample = { input: string[]; output: string };
const MonacoCodeEditor = lazy(() => import('./MonacoCodeEditor').then(module => ({ default: module.MonacoCodeEditor })));
export interface CodingWorkspaceProps { onRunResult?: (result: { ok: boolean; logs: string[] }) => void; value?: CodingWorkspaceDocument; defaultValue?: CodingWorkspaceDocument; onChange?: (value: CodingWorkspaceDocument) => void; enabledLanguages?: readonly CodeLanguage[]; compact?: boolean; immersive?: boolean; pythonExamples?: PythonExample[]; }
export function CodingWorkspace({ value, defaultValue, onChange, enabledLanguages = CODE_LANGUAGES, compact = false, immersive = false, onRunResult, pythonExamples }: CodingWorkspaceProps) {
  const resultCallback = useRef(onRunResult); resultCallback.current = onRunResult;
  const streamedLogs = useRef<string[]>([]);
  const [internal, setInternal] = useState(() => defaultValue || createCodingWorkspace());
  const document = value || internal; const languages = enabledLanguages.length ? enabledLanguages : CODE_LANGUAGES;
  const language = languages.includes(document.language) ? document.language : languages[0];
  const inputId = useId();
  const [mobilePane, setMobilePane] = useState<'editor' | 'output'>('editor');
  const [activeFiles, setActiveFiles] = useState<Partial<Record<CodeLanguage, string>>>({});
  const [addingFile, setAddingFile] = useState(false), [newFile, setNewFile] = useState(''), [fileError, setFileError] = useState('');
  const languageFiles = codingFiles(document, language);
  const fileName = activeFiles[language] && Object.hasOwn(languageFiles, activeFiles[language]!) ? activeFiles[language]! : CODE_MAIN_FILES[language];
  const changeFile = (source: string) => commit(fileName === CODE_MAIN_FILES[language]
    ? { ...document, files: { ...document.files, [language]: source } }
    : { ...document, additionalFiles: { ...document.additionalFiles, [language]: { ...document.additionalFiles?.[language], [fileName]: source } } });
  const addFile = () => {
    const name = newFile.trim(); const error = validateCodingFilename(name, language);
    if (error) { setFileError(error); return; }
    if (Object.hasOwn(languageFiles, name)) { setFileError('A file with this name already exists.'); return; }
    if (Object.keys(languageFiles).length >= 20) { setFileError('Use up to 20 files per language.'); return; }
    commit({ ...document, additionalFiles: { ...document.additionalFiles, [language]: { ...document.additionalFiles?.[language], [name]: '' } } });
    setActiveFiles(current => ({ ...current, [language]: name })); setAddingFile(false); setNewFile(''); setFileError('');
  };
  const consoleLog = useRef<HTMLPreElement>(null);
  const frame = useRef<HTMLIFrameElement>(null), nodeHost = useRef<HTMLDivElement>(null);
  const nodeVM = useRef<import('@stackblitz/sdk').VM | null>(null);
  const active = useRef<{ nonce: string; timer: number; inputId?: number } | null>(null), revision = useRef(0);
  const pythonNonce = useRef<string | null>(null);
  const checks = useRef<{ examples: PythonExample[]; index: number; passed: number; code: string; files: Record<string, string> } | null>(null);
  const [inputRequest, setInputRequest] = useState<{ id: number; prompt: string } | null>(null);
  const [consoleInput, setConsoleInput] = useState('');
  const [running, setRunning] = useState(false), [output, setOutput] = useState<string[]>([]), [preview, setPreview] = useState(''), [execution, setExecution] = useState('');
  const stop = (keepIdlePython = false) => {
    revision.current++;
    if (!keepIdlePython || active.current || !pythonNonce.current) {
      pythonNonce.current = null;
      setExecution('');
    }
    nodeVM.current = null;
    checks.current = null;
    if (active.current) clearTimeout(active.current.timer);
    active.current = null;
    setInputRequest(null); setConsoleInput(''); setPreview('');
    nodeHost.current?.replaceChildren(); setRunning(false);
  };
  const commit = (next: CodingWorkspaceDocument) => { stop(next.language === 'python'); setOutput([]); if (value === undefined) setInternal(next); onChange?.(next); };
  useEffect(() => { stop(language === 'python'); setOutput([]); }, [document, language]);
  const timeout = (nonce: string, ms: number) => window.setTimeout(() => {
    if (active.current?.nonce !== nonce) return;
    stop(); setOutput(lines => [...lines, 'Execution timed out. Shorten the program and run again.']);
  }, ms);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !active.current || event.data?.nonce !== active.current.nonce) return;
      const data = event.data;
      if (data.type === 'input-request' && Number.isInteger(data.id) && typeof data.prompt === 'string' && !active.current.inputId) {
        clearTimeout(active.current.timer); active.current.inputId = data.id;
        setMobilePane('output');
        setInputRequest({ id: data.id, prompt: data.prompt.slice(0,2000) }); setConsoleInput(''); return;
      }
      if (!Array.isArray(data.logs)) return;
      const lines = data.logs.slice(0,200).map((line: unknown) => String(line).slice(0,2000));
      if (data.type === 'output') {
        streamedLogs.current = [...streamedLogs.current, ...lines].slice(-200);
        if (!checks.current) setOutput(current => [...current, ...lines].slice(-200));
        return;
      }
      const check = checks.current;
      if (check && data.type === 'done') {
        const exampleNumber = check.index + 1;
        const example = check.examples[check.index];
        const actual = streamedLogs.current.join('\n').trimEnd();
        const passed = Boolean(data.ok) && actual === example.output.trimEnd();
        if (passed) check.passed++;
        setOutput(current => [...current, `Example ${exampleNumber} · ${passed ? 'Passed' : 'Needs work'}`,
          ...(passed ? [] : data.ok ? [`Expected: ${example.output}`, `Got: ${actual || '(no output)'}`] : lines)]);
        check.index++;
        if (check.index < check.examples.length) {
          const { nonce, timer } = active.current;
          clearTimeout(timer);
          active.current.timer = timeout(nonce, 60000);
          streamedLogs.current = [];
          frame.current?.contentWindow?.postMessage({ nonce, type: 'run', code: check.code, files: check.files, input: check.examples[check.index].input }, '*');
          return;
        }
        setOutput(current => [...current, `${check.passed}/${check.examples.length} examples passed.`]);
      }
      checks.current = null;
      clearTimeout(active.current.timer); active.current = null; setInputRequest(null); setRunning(false);
      if (!pythonNonce.current || data.type === 'runtime-error') {
        pythonNonce.current = null;
        setExecution('');
      }
      resultCallback.current?.({ ok: Boolean(data.ok), logs: [...(data.type === 'done' ? streamedLogs.current : []), ...lines] });
      if (!check || data.type !== 'done') setOutput(current => [...(data.type === 'done' ? current : []), ...lines, ...(data.ok ? ['Run completed.'] : [])].slice(-200));
    };
    window.addEventListener('message', receive);
    return () => { revision.current++; if (active.current) clearTimeout(active.current.timer); active.current = null; window.removeEventListener('message', receive); };
  }, []);
  useEffect(() => { if (consoleLog.current) consoleLog.current.scrollTop = consoleLog.current.scrollHeight; }, [output, inputRequest]);
  const run = async (examples?: PythonExample[]) => {
    if (immersive) setMobilePane('output');
    stop(language === 'python'); streamedLogs.current = []; setOutput([]); const version = revision.current;
    const runtimeLanguages: CodeLanguage[] = language === 'html' || language === 'css' ? ['html', 'css', 'javascript'] : [language];
    for (const item of runtimeLanguages) {
      const files = codingFiles(document, item);
      if (Object.keys(files).length > 20 || Object.values(files).some(source => typeof source !== 'string' || source.length > 50000) || Object.values(files).reduce((sum, source) => sum + source.length, 0) > 250000) { setOutput(['Use up to 20 files per language, 50,000 characters per file and 250,000 characters per language.']); return; }
      for (const name of Object.keys(files)) { const error = validateCodingFilename(name, item); if (error) { setOutput([error]); return; } }
    }
    if (language === 'html' || language === 'css') {
      try { const modules = await prepareJavaScriptModules(codingFiles(document, 'javascript')); if (version !== revision.current) return; setPreview(webPreview(document, modules)); setOutput(['Web preview combines your HTML, CSS and JavaScript files.']); }
      catch (error) { if (version === revision.current) setOutput([error instanceof Error ? error.message : String(error)]); }
      return;
    }
    setRunning(true);
    if (language === 'nodejs') {
      try { const sdk = await import('@stackblitz/sdk'); if (version !== revision.current || !nodeHost.current) return;
        const target = window.document.createElement('div'); nodeHost.current.replaceChildren(target);
        const files = nodeProjectFiles(document);
        const vm = await sdk.default.embedProject(target, { title: 'VLearn Node.js practice', description: 'Learner coding workspace', template: 'node', files }, { height: 450, openFile: fileName, terminalHeight: 35, startScript: 'start' });
        if (version === revision.current) { nodeVM.current = vm; setOutput(['Node.js runs below. If you edit there, use Sync Node edits before submitting.']); }
      } catch (error) { if (version === revision.current) setOutput([`Node runtime unavailable: ${error instanceof Error ? error.message : String(error)}`]); }
      finally { if (version === revision.current) setRunning(false); }
      return;
    }
    let modules;
    try { if (language === 'javascript') { const graph = await prepareJavaScriptModules(languageFiles); if (graph['main.js'].module) modules = graph; } }
    catch (error) { if (version === revision.current) { setOutput([error instanceof Error ? error.message : String(error)]); setRunning(false); } return; }
    if (version !== revision.current) return;
    const warmPython = language === 'python' && frame.current?.contentWindow && pythonNonce.current;
    const nonce = warmPython || crypto.randomUUID();
    active.current = { nonce, timer: timeout(nonce, language === 'python' ? 60000 : 5000) };
    const input = examples?.[0]?.input;
    if (input && examples) checks.current = { examples, index: 0, passed: 0, code: document.files.python, files: languageFiles };
    if (warmPython) {
      frame.current?.contentWindow?.postMessage({ nonce, type: 'run', code: document.files.python, files: languageFiles, ...(input ? { input } : {}) }, '*');
      return;
    }
    if (language === 'python') pythonNonce.current = nonce;
    setExecution(executionFrame(language, document.files[language], nonce, { files: language === 'python' ? languageFiles : undefined, modules, input }));
  };
  const isWeb = language === 'html' || language === 'css';
  const outputTitle = isWeb ? 'Preview' : 'Output';
  const selectLanguage = (item: CodeLanguage) => {
    if (item === language) return;
    setAddingFile(false);
    setMobilePane('editor');
    commit({ ...document, language: item });
  };
  const deleteFile = () => {
    const files = { ...document.additionalFiles?.[language] };
    delete files[fileName];
    commit({ ...document, additionalFiles: { ...document.additionalFiles, [language]: files } });
    setActiveFiles(current => ({ ...current, [language]: CODE_MAIN_FILES[language] }));
  };
  return <section aria-label="Coding Workspace" className={immersive ? 'coding-studio' : 'min-w-0 rounded-2xl border border-slate-200 bg-[#f4f7f5] p-3 text-slate-800 sm:p-4'}>
    <header className={immersive ? 'coding-studio__toolbar' : 'flex flex-wrap items-center justify-between gap-2'}>
      {immersive ? (
        <label className="coding-studio__language">
          <Code2 size={18} aria-hidden="true" />
          <span className="sr-only">Coding language</span>
          <select value={language} onChange={event => selectLanguage(event.target.value as CodeLanguage)}>
            {languages.map(item => <option key={item} value={item}>{CODE_LABELS[item]}</option>)}
          </select>
        </label>
      ) : <div><h2 className="text-lg font-black">Coding Workspace</h2><p className="text-xs text-slate-500">Write. Run. Explore.</p></div>}
      <div className="coding-studio__actions">
      {language === 'python' && Boolean(pythonExamples?.length) && <button type="button" disabled={running} className="coding-studio__check" onClick={() => void run(pythonExamples)}>Check examples</button>}
      <button type="button" onClick={() => running ? stop() : void run()} className={immersive ? 'coding-studio__run' : 'min-h-10 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white'}>
        {immersive && (running ? <Square size={15} aria-hidden="true" /> : <Play size={15} fill="currentColor" aria-hidden="true" />)}
        {running ? 'Stop' : language === 'nodejs' ? 'Run on StackBlitz' : immersive ? isWeb ? 'Run preview' : 'Run code' : 'Run'}
      </button>
      </div>
    </header>
    {!immersive && <div className="my-3 flex gap-2 overflow-x-auto" role="tablist" aria-label="Coding languages">{languages.map(item => <button key={item} type="button" role="tab" aria-selected={language === item} onClick={() => selectLanguage(item)} className={`min-h-10 shrink-0 rounded-lg border px-3 text-xs font-bold ${item === language ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-200 bg-white'}`}>{CODE_LABELS[item]}</button>)}</div>}
    {immersive && <div className="coding-studio__panes" role="group" aria-label="Workspace view">
      <button type="button" aria-pressed={mobilePane === 'editor'} onClick={() => setMobilePane('editor')}><FileCode2 size={16} />Editor</button>
      <button type="button" aria-pressed={mobilePane === 'output'} onClick={() => setMobilePane('output')}><Terminal size={16} />{outputTitle}</button>
    </div>}
    <div className={immersive ? 'coding-studio__grid' : `grid gap-3 ${compact ? '' : 'lg:grid-cols-2'}`} data-pane={mobilePane}>
      <div className={immersive ? 'coding-studio__editor' : 'min-w-0'}>
        <div className={immersive ? 'coding-studio__files' : 'mb-2 flex items-center gap-2'}>
          <div role="tablist" aria-label="Code files" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {Object.keys(languageFiles).map(name => <button type="button" role="tab" aria-selected={name === fileName} key={name} onClick={() => setActiveFiles(current => ({ ...current, [language]: name }))} className={immersive ? 'coding-studio__file' : `shrink-0 rounded-t-lg border px-3 py-2 text-xs ${name === fileName ? 'border-emerald-700 bg-white font-bold' : 'border-slate-200 bg-slate-100'}`}>{name}</button>)}
          </div>
          <button type="button" aria-label="Add file" title="Add file" onClick={() => { setAddingFile(true); setFileError(''); setNewFile(''); }} className={immersive ? 'coding-studio__icon' : 'min-h-10 min-w-10 rounded-lg border bg-white text-xl'}>{immersive ? <Plus size={18} /> : '+'}</button>
          {fileName !== CODE_MAIN_FILES[language] && <button type="button" aria-label={`Delete ${fileName}`} title="Delete file" onClick={deleteFile} className={immersive ? 'coding-studio__icon' : 'rounded-lg border bg-white px-2 py-2 text-xs'}>{immersive ? <Trash2 size={16} /> : 'Delete file'}</button>}
        </div>
    {addingFile && <form className={`mb-3 flex flex-wrap items-center gap-2 ${immersive ? "coding-studio__add-file" : ""}`} onSubmit={event => { event.preventDefault(); addFile(); }}><label className="text-sm">New file name<input autoFocus aria-label="New file name" value={newFile} onChange={event => setNewFile(event.target.value)} placeholder={language === 'python' ? 'helpers.py' : language === 'css' ? 'theme.css' : language === 'html' ? 'about.html' : 'helpers.js'} className="ml-2 rounded-lg border bg-white px-2 py-2 text-slate-900" /></label><button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white">Create file</button><button type="button" onClick={() => setAddingFile(false)} className="px-2 py-2 text-sm">Cancel</button>{fileError && <p role="alert" className="basis-full text-sm text-red-700">{fileError}</p>}</form>}
        <div className={immersive ? 'coding-studio__editor-body' : 'overflow-hidden rounded-xl border border-slate-300 bg-white'}>
          <Suspense fallback={<p className="p-4 text-sm" role="status">Loading code editor...</p>}>
            <MonacoCodeEditor immersive={immersive} language={language} fileName={fileName} modelPath={`file:///vlearn/${encodeURIComponent(inputId)}/${language}/${fileName}`} value={languageFiles[fileName]} onChange={changeFile} />
          </Suspense>
        </div>
      </div>
      <div className={immersive ? 'coding-studio__output' : 'rounded-xl border border-slate-300 bg-white p-3'}>
        {immersive ? <header className="coding-studio__output-header"><Terminal size={16} aria-hidden="true" /><span>{outputTitle}</span><span className="coding-studio__run-state" role="status">{inputRequest ? 'Waiting for input' : running ? 'Running' : ''}</span></header> :
          <h3 className="text-xs font-bold text-slate-500">Output / Preview</h3>}
        <pre ref={consoleLog} aria-live="polite" className={immersive ? "coding-studio__console" : "mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs"}>{output.length ? output.join('\n') : running ? 'Starting runtime...' : 'Run your code to see the result.'}</pre>{inputRequest && <form className={immersive ? "coding-studio__input" : "mt-3 border-t border-slate-200 pt-3"} onSubmit={event => { event.preventDefault(); const current = active.current; if (!current || current.inputId !== inputRequest.id) return; frame.current?.contentWindow?.postMessage({ nonce: current.nonce, type: 'input', id: inputRequest.id, value: consoleInput }, '*'); setOutput(lines => [...lines, `${inputRequest.prompt}${consoleInput}`].slice(-200)); current.inputId = undefined; current.timer = window.setTimeout(() => { if (active.current !== current) return; stop(); setOutput(lines => [...lines, 'Execution timed out. Shorten the program and run again.']); }, 60000); setInputRequest(null); setConsoleInput(''); }}><label className={`block whitespace-pre-wrap font-mono text-sm ${immersive ? "text-slate-100" : "text-slate-800"}`} htmlFor={inputId}>{inputRequest.prompt || 'Enter input:'}</label><div className="mt-2 flex gap-2"><span aria-hidden="true" className="py-2 text-emerald-700">?</span><input id={inputId} aria-label="Console input" autoFocus autoComplete="off" value={consoleInput} maxLength={20000} onChange={event => setConsoleInput(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-2 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none" /><button type="submit" className="rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white">Enter</button></div><p className={`mt-1 text-xs ${immersive ? "text-slate-300" : "text-slate-500"}`}>Waiting for your response. Press Enter to continue.</p></form>}{preview && <iframe title="Web preview" sandbox="allow-scripts" srcDoc={preview} className={immersive ? "coding-studio__preview" : "mt-3 h-64 w-full border border-slate-200"} />}
      </div>
    </div>
    <p className={immersive ? 'coding-studio__entry' : 'mt-2 text-xs text-slate-500'}>
      Entry file <code>{isWeb ? 'index.html' : CODE_MAIN_FILES[language]}</code>
      {isWeb ? ' ? The preview loads local CSS and scripts by file name.' : ' ? Run starts here and follows its imports.'}
    </p>
    {execution && <iframe ref={frame} title="Isolated code runtime" sandbox="allow-scripts" srcDoc={execution} className="hidden" />}
    {language === 'nodejs' && <button disabled={!nodeVM.current} type="button" className="mt-3 min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold" onClick={async () => { const vm = nodeVM.current; const version = revision.current; if (!vm) return; try { const files = await vm.getFsSnapshot(); if (version === revision.current) commit(syncNodeProject(document, files)); } catch { setOutput(['Unable to sync Node edits. Copy them to the code editor above.']); } }}>Sync Node edits</button>}
    <div ref={nodeHost} className={immersive ? "coding-studio__node" : "mt-3"} />
    {immersive ? language === 'python' ? <p className="coding-studio__note">Python downloads its runtime on the first run.</p> : language === 'nodejs' ? <p className="coding-studio__note">Running Node.js sends the project files to StackBlitz.</p> : null :
      <p className="mt-3 text-xs text-slate-500">Python downloads its runtime on first run. Node.js opens a hosted runtime and sends the Node project files to StackBlitz.{!onChange && ' Practice stays in memory until you leave.'}</p>}
  </section>;
}
