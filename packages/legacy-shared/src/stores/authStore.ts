import type { UserPersona } from '../../../domain/src/project/types';

export type AuthState = {
  isAuthenticated: boolean;
  persona: UserPersona;
};

export function createAuthState(overrides?: Partial<AuthState>): AuthState {
  return {
    isAuthenticated: false,
    persona: 'educator',
    ...overrides,
  };
}

export function signIn(state: AuthState): AuthState {
  return { ...state, isAuthenticated: true };
}

export function signOut(state: AuthState): AuthState {
  return { ...state, isAuthenticated: false };
}
