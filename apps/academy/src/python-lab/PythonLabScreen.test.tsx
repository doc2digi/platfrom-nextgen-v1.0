import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { PythonLabScreen } from './PythonLabScreen';

const state = vi.hoisted(() => ({ trace: vi.fn(), stop: vi.fn() }));
vi.mock('../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({
  useAuth: () => ({ isAuthenticated: true, accountAccess: { role: 'individual_learner', orgId: undefined } }),
}));
vi.mock('../../../../packages/runtimes/python/src/runtime', () => ({
  BrowserPythonRuntime: class { trace = state.trace; stop = state.stop; constructor(_host: HTMLElement) {} },
}));
vi.mock('./TraceViewer', () => ({ TraceViewer: () => <h2>Execution trace</h2> }));

beforeEach(() => { state.trace.mockReset().mockResolvedValue({ stdout: 'hello\n', stderr: '', frames: [] }); state.stop.mockReset(); });

test('runs editable Python code and displays output and execution tracing', async () => {
  const user = userEvent.setup();
  render(<PythonLabScreen/>);
  const editor = screen.getByRole('textbox', { name: 'Python code' });
  await user.clear(editor);
  await user.type(editor, 'print("hello")');
  await user.click(screen.getByRole('button', { name: 'Run and trace' }));
  expect(state.trace).toHaveBeenCalledWith({ code: 'print("hello")' });
  expect(await screen.findByText('hello')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Execution trace' })).toBeVisible();
});
