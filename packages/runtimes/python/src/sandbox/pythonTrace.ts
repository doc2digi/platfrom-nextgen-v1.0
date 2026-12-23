export const pythonTraceProgram = String.raw`
import builtins, json, math, sys
from itertools import islice

class Output:
    def __init__(self):
        self.text = ''
    def write(self, text):
        self.text += text[:max(0, 8000-len(self.text))]
        return len(text)
    def flush(self):
        pass

def snapshot(value, depth=0):
    kind = type(value)
    if value is None or kind is bool:
        return value
    if kind is int:
        return value if value.bit_length() < 53 else '[large integer]'
    if kind is float:
        return value if math.isfinite(value) else str(value)
    if kind is str:
        return value[:160]
    if depth < 2 and kind in (list, tuple, set):
        return {'kind': kind.__name__, 'items': [snapshot(x, depth+1) for x in islice(value, 8)]}
    if depth < 2 and kind is dict:
        return {'kind': 'dict', 'items': [[snapshot(k, depth+1), snapshot(v, depth+1)] for k,v in islice(value.items(), 8)]}
    return '[' + kind.__name__[:60] + ']'

def run_lesson(source, inputs, capture):
    filename = '<python-lesson>'
    scope = {'__name__': '__main__'}
    lines = iter(inputs)
    def read(prompt=''):
        try:
            return next(lines)
        except StopIteration:
            raise EOFError('This run has no more input.')
    scope['__builtins__'] = dict(vars(builtins), input=read)
    out, err = Output(), Output()
    frames, previous = [], {}
    truncated = False
    def trace(frame, event, arg):
        nonlocal truncated
        if frame.f_code.co_filename != filename:
            return None
        if len(frames) >= 220:
            truncated = True
            previous.clear()
            sys.settrace(None)
            return None
        variables = {k: snapshot(v) for k,v in islice(((k,v) for k,v in frame.f_locals.items() if not k.startswith('__')), 16)}
        before = previous.get(frame, {})
        previous[frame] = variables
        stack, parent = [], frame
        while parent and len(stack) < 10:
            if parent.f_code.co_filename == filename:
                stack.append({'functionName': parent.f_code.co_name, 'lineNumber': parent.f_lineno})
            parent = parent.f_back
        item = dict(step=len(frames)+1, lineNumber=frame.f_lineno, event=event,
            functionName=frame.f_code.co_name, variables=variables, callStack=stack[::-1],
            stdout=out.text[-320:], changedVariables=[k for k in variables if k not in before or before[k] != variables[k]])
        if event == 'return':
            item['returnValue'] = snapshot(arg)
            previous.pop(frame, None)
        if event == 'exception':
            item['exception'] = {'type': arg[0].__name__, 'message': str(arg[1])[:200]}
        if event in ('line', 'call', 'return', 'exception'):
            frames.append(item)
        return trace
    old_out, old_err, old_trace = sys.stdout, sys.stderr, sys.gettrace()
    ok, error = True, None
    try:
        sys.stdout, sys.stderr = out, err
        if capture: sys.settrace(trace)
        exec(compile(source, filename, 'exec'), scope)
    except BaseException as exc:
        ok = False
        error = {'type': type(exc).__name__, 'message': str(exc)[:400]}
    finally:
        sys.settrace(old_trace)
        sys.stdout, sys.stderr = old_out, old_err
    return json.dumps(dict(ok=ok, stdout=out.text, stderr=err.text, error=error,
        frames=frames, truncated=truncated), ensure_ascii=True)
`;
