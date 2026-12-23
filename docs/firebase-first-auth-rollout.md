# Firebase-first product authentication rollout

Apply to the November 29 platform(1).zip source tree. No new dependencies. Do not overlay older auth patches afterwards.

## Required configuration BEFORE deploying

1. Firebase Console > Authentication > Settings > Authorized domains: add academy.cogverseai.com and vlearn.cogverseai.com. For local development add localhost if needed. Keep the existing Auth domain.
2. Google Cloud Console > Google Auth Platform > Clients > existing Firebase web OAuth client: add both product HTTPS origins and both exact redirect URIs:
   - https://academy.cogverseai.com/__/auth/handler
   - https://vlearn.cogverseai.com/__/auth/handler
3. Ensure each Netlify site uses its own apps/<product>/netlify.toml, including the forced /__/auth/* proxy before the SPA fallback. The proxy target is the existing vidinteract Firebase project. Do not redirect the helper to a different origin. Do not add restrictive frame headers to the helper. Verify helper URLs return Firebase helper content, not app HTML. Keep all Firebase configuration on the same project.
4. npm ci; npm run build -w @cogverse/academy; npm run build -w @cogverse/vlearn. Run npm exec vitest -- run src/app/providers/__tests__/AuthProvider.test.tsx and existing security tests. Deploy Academy and VLearn independently after staging verification. No Auth or Website redeployment required.

## Behavior and tradeoffs

Product sessions use Firebase SDK persistence, not central broker sessions. No silent cross-origin SSO or global sign-out. Existing local Firebase sessions remain valid unless expired/revoked; old central broker sessions are no longer consulted. Auth account settings and legacy broker are intentionally retained for rollback/compatibility; they may still use a popup and separate sign-in. Academy currently supports Google; VLearn retains its existing email OTP and Google options. No new OTP endpoint or change to OTP policy. Existing server-side token revocation, account suspension, organization membership and role checks remain intact. Existing Academy accounts with completed onboarding are not reassigned. Product authorization remains server-side; never trust UI visibility alone.

## Acceptance checklist

- New and returning Google users on both products: same-tab flow, same Firebase UID, original URL restored including query parameters.
- Reload signed-in and signed-out pages; no /sso request in network panel. Cancel Google, retry, and verify a friendly error.
- Sign out: no external navigation, reload and verify signed out; another tab on same origin should update. Other product stays signed in by design.
- Academy new learner and teacher: choose profile once, server persists matching role, Studio only for permitted users; replay onboarding with another persona must not change role. Verify organization invitation and admin paths.
- VLearn email OTP, registration, invitation, embed return and published learner sessions still work.
- Safari/iOS, Chrome with third-party cookies blocked, Firefox, Android, installed VLearn PWA. Verify service worker never caches OAuth helper HTML.
- Verify revoked/suspended accounts cannot access protected APIs; inspect latency with browser Network and server timing. No measured latency claims yet.

Validation here: TypeScript transpile syntax only. Both builds blocked because Vite/dependencies were not installed in the provided archive. Full typecheck, automated tests and live OAuth not verified. Roll back by restoring changed files and redeploying; keep existing OAuth entries during rollout.
