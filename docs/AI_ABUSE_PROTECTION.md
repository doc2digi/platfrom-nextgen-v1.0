# Demo and AI usage controls

Public `/demo/:id` and `/examples/:slug` lessons play existing content without creating a demo creator account. Tutor previews display prepared transcript excerpts. Concept checks are ungraded reflections. Neither preview calls the AI or voice endpoints, including when the visitor is already signed in. Live tutor requests for a published platform demo are also rejected by the server.

Generation requires the existing verified-email authentication check, creator permissions, and ownership of a saved project. The server uses saved captions, title, description, and duration, ignoring browser context overrides. Live tutor and concept-check requests use an authorized saved project or published lesson snapshot. Concept-check questions and evaluation hints are loaded by interaction ID.

## Defaults

| Control | Default |
| --- | --- |
| Active bulk jobs per user | 2 |
| Active single generation jobs per user | 3 |
| Concurrent provider calls per user | 3 |
| Provider calls per user per UTC day | 100 |
| Generation credit reservations per user per UTC day | 100 |
| Estimated AI budget per user per UTC day | $3 |
| Estimated AI budget globally per UTC day | $25 |

Bulk credits scale with the number of transcript chunks: 2 credits per chunk for light coverage or assessment, 3 for balanced, and 4 for intensive. Adaptive practice multiplies interaction-generation credits by 4 because it requests larger generated follow-up banks. The interaction-generation UI previews the estimate. Existing queued jobs keep their reserved price.

Counters and concurrency leases are checked transactionally in the existing Standard Firestore database. Generation job slots are reserved in the same transaction as credits and released at settlement. Stale slots expire. Provider call slots release in a `finally` block and expire after ten minutes if a process dies. Demo start and activity rate limits also use shared Firestore counters.

The budget is a conservative reservation based on input bytes plus capped output tokens, multiplied by `AI_BUDGET_USD_PER_MILLION_UNITS`. It is **not an exact provider billing cap**. Include the deployed model's thinking/audio costs and pricing when calibrating it; keep provider quotas as a separate safeguard. Failed provider calls keep their usage reservations so repeated failures cannot bypass the daily cutoff. Generation credit refunds retain existing behavior. Protection denials happen before synchronous tutor/voice credit deductions.

## Configuration and rollout

Environment settings are listed in `.env.example`. `AI_ENABLED=false` stops new provider calls. For an immediate shared cutoff, set `aiUsageControls/settings.enabled` to `false` through a trusted Admin SDK or Firebase console. Requests already sent to the provider may finish. The new usage collections rely on the existing default-deny Firestore rules and are only accessed by the Admin SDK.

App Check code is integrated but enforcement is opt-in until the project is configured:

1. Register the web app with Firebase App Check using reCAPTCHA Enterprise and allow the production domains.
2. Set `VITE_FIREBASE_APP_CHECK_SITE_KEY` for the web build. Ensure the server service account has the Firebase App Check Token Verifier role required for token consumption.
3. Rebuild the web app, verify real requests, then set `AI_REQUIRE_APP_CHECK=true` on the server. AI POST requests and demo starts require limited-use tokens; missing, invalid, or consumed tokens receive HTTP 403.

Configure web and server settings together. Enabling enforcement before shipping the site key will block AI requests and demo starts. API keys stay on the server. No Firebase console settings, production environment values, or deployments are changed by this code change.

References: [Custom backend verification and replay protection](https://firebase.google.com/docs/app-check/custom-resource-backend), [web custom backend integration](https://firebase.google.com/docs/app-check/web/custom-resource).
