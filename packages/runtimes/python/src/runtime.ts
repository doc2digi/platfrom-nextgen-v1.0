import { executionFrame } from './sandbox/sandbox';

export interface ExecutionRequest { code: string; input?: string[] }
export interface ExecutionResult { ok: boolean; stdout: string; stderr: string; error: { type: string; message: string } | null }
export interface ExecutionFrame {
  step: number; lineNumber: number; event: 'line' | 'call' | 'return' | 'exception'; functionName: string;
  variables: Record<string, unknown>; callStack: { functionName: string; lineNumber: number }[];
  stdout: string; changedVariables: string[]; exception?: { type: string; message: string }; returnValue?: unknown;
}
export interface TraceResult extends ExecutionResult { frames: ExecutionFrame[]; truncated: boolean }
export interface PythonRuntime {
  initialize(): Promise<void>;
  execute(request: ExecutionRequest): Promise<ExecutionResult>;
  trace(request: ExecutionRequest): Promise<TraceResult>;
  stop(): Promise<void>;
  reset(): Promise<void>;
}

export class BrowserPythonRuntime implements PythonRuntime {
  private iframe?: HTMLIFrameElement;
  private nonce?: string;
  private cancel?: (reason: Error) => void;

  constructor(private host: HTMLElement) {}
  get running() { return Boolean(this.cancel); }

  async initialize() { if (!this.iframe) await this.execute({ code: '' }); }
  execute(request: ExecutionRequest) { return this.run(request, false); }
  trace(request: ExecutionRequest) { return this.run(request, true); }
  async stop() {
    this.cancel?.(new Error('Execution stopped.'));
    this.iframe?.remove();
    this.iframe = undefined;
    this.nonce = undefined;
  }
  reset() { return this.stop(); }

  private run({ code, input = [] }: ExecutionRequest, trace: boolean): Promise<TraceResult> {
    if (this.cancel) return Promise.reject(new Error('A program is already running.'));
    if (code.length > 50000 || input.length > 40 || input.some(line => line.length > 1000)) {
      return Promise.reject(new Error('Keep programs below 50,000 characters and inputs below 40 short lines.'));
    }
    const warm = Boolean(this.iframe);
    const iframe = this.iframe ?? document.createElement('iframe');
    const nonce = this.nonce ?? crypto.randomUUID();
    this.iframe = iframe;
    this.nonce = nonce;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        this.cancel = undefined;
      };
      const receive = (event: MessageEvent) => {
        if (event.source !== iframe.contentWindow || event.data?.nonce !== nonce) return;
        if (event.data.type === 'lesson-result' && typeof event.data.result?.stdout === 'string' && Array.isArray(event.data.result?.frames)) {
          cleanup(); resolve(event.data.result);
        } else if (event.data.type === 'runtime-error' || event.data.type === 'done') {
          cleanup(); void this.stop(); reject(new Error('Python could not run. Try again.'));
        }
      };
      const timer = window.setTimeout(() => {
        cleanup(); void this.stop(); reject(new Error('Python timed out. Check for a loop that never ends.'));
      }, warm ? 6000 : 45000);
      this.cancel = reason => { cleanup(); reject(reason); };
      window.addEventListener('message', receive);
      if (warm) iframe.contentWindow?.postMessage({ nonce, type: 'run', code, input, lesson: { trace } }, '*');
      else {
        iframe.hidden = true;
        iframe.title = 'Isolated Python lesson runtime';
        iframe.setAttribute('sandbox', 'allow-scripts');
        iframe.srcdoc = executionFrame('python', code, nonce, { input, lesson: { trace } });
        this.host.append(iframe);
      }
    });
  }
}
