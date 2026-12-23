import type { RuntimeCommand, RuntimeEvent } from '../../../../contracts/learningRuntime';
import type { ExecutionResult, PythonRuntime, TraceResult } from '../../../python/src/runtime';
import { record } from './registry';

export function pythonCode(value: unknown) {
  if (typeof value !== 'string' || value.length > 50000) throw Error('Invalid Python source.');
  return value;
}

export function pythonDriver(initial: string, engine: PythonRuntime, notify: (event?: RuntimeEvent) => void) {
  let code = initial, busy = false, generation = 0;
  let result: ExecutionResult | TraceResult | undefined;
  const clear = (next: string) => {
    generation++;
    void engine.stop();
    busy = false;
    code = next;
    result = undefined;
  };
  return {
    state: () => ({ code }),
    output: () => ({ code, busy, result, generation }),
    restore(input: unknown) { clear(pythonCode(record(input) ? input.code : undefined)); },
    restrict() { if (busy) clear(code); },
    dispose() { clear(code); },
    async command(command: RuntimeCommand) {
      if (command.type === 'reset') clear(initial);
      if (command.type === 'edit-code' && !busy) {
        code = pythonCode(command.code);
        result = undefined;
      }
      if (command.type !== 'run-code' || busy) return;
      const id = ++generation;
      busy = true;
      result = undefined;
      notify({ type: 'code-started' });
      try {
        const output = await (command.trace ? engine.trace({ code }) : engine.execute({ code }));
        if (id !== generation) return;
        result = output;
        busy = false;
        notify({ type: 'code-completed', ok: output.ok });
      } catch (error) {
        if (id !== generation) return;
        busy = false;
        notify({ type: 'code-completed', ok: false });
        throw error;
      }
    },
  };
}
