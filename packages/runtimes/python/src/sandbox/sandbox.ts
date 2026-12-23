import type { CodingWorkspaceDocument } from '../../../../domain/src/coding/types';
import { codingFiles } from '../../../../domain/src/coding/types';
import { pythonTraceProgram } from './pythonTrace';
import { moduleLoader, resolveLocalFile, type JavaScriptModules } from './javascriptModules';
const safeJSON = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
export function webPreview(document: CodingWorkspaceDocument, modules?: JavaScriptModules): string {
  const { files } = document;
  const all = { ...codingFiles(document, 'html'), ...codingFiles(document, 'css'), ...codingFiles(document, 'javascript') };
  const used = new Set<string>();
  const css = (name: string, visiting = new Set<string>()): string => {
    if (visiting.has(name)) throw new Error(`Circular CSS import: ${name}`);
    const next = new Set(visiting).add(name);
    return all[name].replace(/@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?\s*;/gi, (_match, path) => css(resolveLocalFile(name, path, all), next));
  };
  const script = (name: string) => {
    used.add(name);
    return modules?.[name]?.module ? `<script type="module">await import(moduleURL(${safeJSON(name)}));</script>` : `<script>${all[name].replace(/<\/script/gi, '<\\/script')}</script>`;
  };
  let html = files.html.replace(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi, (tag, path) => {
    if (!/\brel\s*=\s*["']stylesheet["']/i.test(tag) || /^(?:[a-z]+:|\/\/)/i.test(path)) return tag;
    const name = resolveLocalFile('index.html', path, all); used.add(name);
    return `<style>${css(name).replace(/<\/style/gi, '<\\/style')}</style>`;
  });
  html = html.replace(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script\s*>/gi, (tag, path) => /^(?:[a-z]+:|\/\/)/i.test(path) ? tag : script(resolveLocalFile('index.html', path, all)));
  const moduleBootstrap = modules ? `<script>const modules=${safeJSON(modules)};${moduleLoader}</script>` : '';
  // Code is intentionally executable only inside an opaque-origin sandbox iframe.
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">${moduleBootstrap}${used.has('styles.css') ? '' : `<style>${css('styles.css').replace(/<\/style/gi, '<\\/style')}</style>`}${html}${used.has('main.js') ? '' : script('main.js')}`;
}
export function executionFrame(language: 'python' | 'javascript', code: string, nonce: string, options?: { files?: Record<string, string>; modules?: JavaScriptModules; input?: string[]; lesson?: { trace: boolean } }): string {
  const worker = language === 'python' ? `
importScripts('https://cdn.jsdelivr.net/pyodide/v0.29.3/full/pyodide.js');
let pending = null, nextId = 0, runtime = null, running = false, suppliedInput = null;
self.onmessage = async ({data}) => {
  if (data.type === 'input') { if (pending && data.id === pending.id) { const resolve = pending.resolve; pending = null; resolve(String(data.value)); } return; }
  if (data.type !== 'run' || running) return;
  running = true;
  suppliedInput = Array.isArray(data.input) ? [...data.input] : null;
  let globals;
  let printed = 0;
  const write = text => { if (printed++ < 200) postMessage({type:'output',logs:[String(text).slice(0,2000)]}); else if (printed === 201) postMessage({type:'output',logs:['Output limit reached. Further output is hidden.']}); };
  try {
    const firstRun = !runtime;
    const python = runtime ||= await loadPyodide({indexURL:'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/',enableRunUntilComplete:true});
    python.setStdout({batched:write}); python.setStderr({batched:write});
    if (data.lesson) {
      const lessonScope = python.runPython('dict()');
      try {
        python.runPython(${safeJSON(pythonTraceProgram)}, { globals: lessonScope });
        const runLesson = lessonScope.get('run_lesson');
        const input = python.toPy(data.input || []);
        try { postMessage({ type: 'lesson-result', result: JSON.parse(runLesson(data.code, input, Boolean(data.lesson.trace))) }); }
        finally { runLesson.destroy(); input.destroy(); }
      } finally { lessonScope.destroy(); }
      return;
    }
    python.runPython(\`import os, sys, shutil, importlib
os.chdir('/')
for _name, _module in tuple(sys.modules.items()):
    if str(getattr(_module, '__file__', '')).startswith('/workspace/'):
        del sys.modules[_name]
if os.path.isdir('/workspace'):
    shutil.rmtree('/workspace')
sys.path[:] = ['/workspace'] + [path for path in sys.path if path != '/workspace']
\`);
    python.FS.mkdirTree('/workspace');
    if (data.files) {
      for (const [name, source] of Object.entries(data.files)) { const path='/workspace/'+name; python.FS.mkdirTree(path.slice(0,path.lastIndexOf('/'))); python.FS.writeFile(path,source); }
    }
    if (firstRun) python.registerJsModule('_vlearn_console', { read: prompt => {
      if (suppliedInput) {
        if (!suppliedInput.length) throw new Error('The program requested more input than this example provides.');
        return Promise.resolve(suppliedInput.shift());
      }
      if (typeof WebAssembly.Suspending !== 'function' || typeof WebAssembly.promising !== 'function') throw new Error('Interactive Python input needs a browser with WebAssembly stack switching. Please use an up-to-date Chrome or Edge.');
      return new Promise(resolve => { const id = ++nextId; pending = {id,resolve}; postMessage({type:'input-request',id,prompt:String(prompt).slice(0,2000)}); });
    }});
    python.runPython(\`import builtins
from pyodide.ffi import run_sync
from _vlearn_console import read as _console_read
def _console_input(prompt=''):
    return str(run_sync(_console_read(str(prompt))))
builtins.input = _console_input
\`);
    python.runPython("os.chdir('/workspace')");
    globals = python.runPython("dict(__name__='__main__', __file__='/workspace/main.py')");
    await python.loadPackagesFromImports(data.code, {messageCallback: () => {}, errorCallback: () => {}});
    python.runPython("sys.path_importer_cache.pop('/workspace', None); importlib.invalidate_caches()");
    const result = await python.runPythonAsync(data.code, {globals});
    if (result != null) {
      if (!suppliedInput) write(result);
      result.destroy?.();
    }
    postMessage({type:'done',ok:true,logs:[]});
  } catch(error) { postMessage({type:runtime ? 'done' : 'runtime-error',ok:false,logs:[String(error).slice(0,2000)]}); }
  finally { globals?.destroy(); pending = null; suppliedInput = null; running = false; }
};` : `
self.onmessage = async ({data: code}) => {
 const logs=[]; const write=(...values)=>{if(logs.length<200)logs.push(values.map(String).join(' ').slice(0,2000));};
 try {
  if (code && typeof code === 'object' && code.modules) {
    const modules=code.modules; ${moduleLoader}
    self.console={log:write,warn:write,error:write}; await import(moduleURL('main.js'));
  } else await new Function('console', 'return (async () => {\\n'+code+'\\n})()')({log:write,warn:write,error:write});
  postMessage({ok:true,logs});
 }
 catch(error){postMessage({ok:false,logs:[...logs,String(error).slice(0,2000)]});}
};`;
  const bootstrap = `const worker = new Worker(URL.createObjectURL(new Blob([${safeJSON(worker)}],{type:'application/javascript'})));
window.addEventListener('message', event => {
  if (event.source !== parent || event.data?.nonce !== ${safeJSON(nonce)}) return;
  if (event.data.type === 'input') worker.postMessage({type:'input',id:event.data.id,value:event.data.value});
  ${language === 'python' ? "if (event.data.type === 'run') worker.postMessage({type:'run',code:event.data.code,files:event.data.files,input:event.data.input,lesson:event.data.lesson});" : ''}
});
worker.onmessage = ({data}) => parent.postMessage({nonce:${safeJSON(nonce)},...data},'*');
worker.onerror = e => parent.postMessage({nonce:${safeJSON(nonce)},type:'runtime-error',ok:false,logs:['Runtime could not load: '+e.message]},'*');
worker.postMessage(${safeJSON(language === 'python' ? { type: 'run', code, files: options?.files, input: options?.input, lesson: options?.lesson } : options?.modules ? { modules: options.modules } : code)});`;
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net; base-uri 'none'; form-action 'none'"><script>${bootstrap}</script>`;
}
