export type AppShellState = {
  theme: 'dark' | 'light';
  installPromptVisible: boolean;
};

export function createAppShellState(overrides?: Partial<AppShellState>): AppShellState {
  return {
    theme: 'dark',
    installPromptVisible: false,
    ...overrides,
  };
}

export function toggleShellTheme(state: AppShellState): AppShellState {
  return { ...state, theme: state.theme === 'dark' ? 'light' : 'dark' };
}
