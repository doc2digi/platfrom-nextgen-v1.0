import { createAppShellState, toggleShellTheme } from '../appShellStore';

test('toggles shell theme', () => {
  expect(toggleShellTheme(createAppShellState()).theme).toBe('light');
});
