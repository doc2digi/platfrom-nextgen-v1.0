import { createAuthState, signIn, signOut } from '../authStore';

test('auth state signs in and out', () => {
  const signedIn = signIn(createAuthState());
  expect(signedIn.isAuthenticated).toBe(true);
  expect(signOut(signedIn).isAuthenticated).toBe(false);
});
