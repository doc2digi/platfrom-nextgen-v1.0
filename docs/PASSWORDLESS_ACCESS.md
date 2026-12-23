# Passwordless accounts and public learning

All roles use Google sign-in or a six-digit email code. Codes expire after ten minutes, allow five attempts, and are consumed atomically. Existing UID, role, organization and progress are preserved. API guards and the updated Firestore rules reject password sessions. Legacy password credentials are unlinked when email is verified through VLearn.

Free public lessons start with an explicit Start as guest action. Guest sessions expire after seven days and are bound to an HttpOnly browser cookie. They create no Firebase user/profile and store bounded progress in a single guest record. Signing in merges progress into the account's existing lesson record. Another account cannot claim an already transferred record. AI, named certificates, and cloud notes require a verified account.

## Protection defaults

- Email: five requests per recipient/hour, twenty per IP/hour, five hundred globally/hour, plus burst limits.
- Public lesson reads, guest starts, progress saves and guest upgrades have no request-rate or daily session quotas during stabilization. Demo starts and playback updates also have no request quotas or active-session count cap. Video proxy requests have no per-viewer request cap.
- Progress payloads are limited to 32 KB. Evidence and active time are bounded.
- Firestore transactions maintain email sign-in quotas across instances/restarts. Local burst limits apply to authentication. Origin checks reject cross-site guest mutations.
- Server-side Turnstile validates the action and optional hostname. Production new guest sessions fail closed without a configured Turnstile secret. Account sign-in remains available subject to email quotas. Local guest testing can run without Turnstile.

These controls bound application work. Distributed denial of service and scraping public media also require edge WAF/rate limits and media bandwidth budgets.

## Rollout

1. Set `APP_ORIGIN` to the deployed public origin and retain email delivery configuration. Deploy the passwordless app before disabling the old Firebase provider.
2. Configure `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, optionally `TURNSTILE_HOSTNAME`. Actions are `sign_in` and `free_lesson`. Without production keys, new guest access is unavailable and the page offers sign-in.
3. Set `TRUST_PROXY_HOPS` only to the actual number of trusted reverse proxies. Without it, socket-peer addresses share IP quotas. Never trust arbitrary forwarded headers.
4. Deploy `firestore.rules` and `firestore.indexes.json`. TTL overrides clean passwordless challenges, quota counters, and guest records. Expiry is enforced before physical deletion too.
5. Inspect provider status with `npx tsx scripts/passwordless-rollout.ts`.
6. After deploying and checking email-code sign-in, disable native email/password with `npx tsx scripts/passwordless-rollout.ts --disable-password-provider`. Google and Firebase custom-token authentication remain available. The script requires Identity Platform configuration permission and never prints credentials.
7. Verify an inbox-delivered code, existing admin access, invited lessons, guest resume, and guest-to-account transfer on the deployed origin.

Optional positive integer limit: `AUTH_EMAIL_HOURLY_LIMIT`. Invalid settings fall back to safe defaults. The former `GUEST_NEW_*` and `GUEST_ACTIVITY_*` settings no longer restrict playback.

Configuration API: https://cloud.google.com/identity-platform/docs/reference/rest/v2/projects/updateConfig


Resuming a valid cookie-bound session reuses its record and saved progress. Playback does not read or increment quota counters, so exhausted counters from older deployments do not block lessons. Human verification, public-visibility checks, and cookie ownership remain required.

Browser lesson pages serve the app shell without awaiting the link-preview database lookup. Recognized preview crawlers still receive lesson Open Graph metadata. Security checks begin alongside lesson metadata loading, and concurrent browser starts share one pending request.
