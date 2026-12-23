# Authentication memory

Academy reuses the passwordless auth screen from VLearn source. The Academy and
shared Vite configs deduplicate `react` and `react-dom` so the screen, shared
providers and renderer use the same React hook dispatcher.

Reviewed November 30, 2026 against the current source tree. This supersedes older
broker-first descriptions for the active Academy and VLearn product entry points.

## Active product flow

- Academy `main.tsx` lazy-loads `AcademyAuthScreen`, which wraps the shared
  `PasswordlessAuthScreen` with `product="academy"` and a local illustrated hero.
  The separate `AcademySignIn.tsx` is not the active screen.
- Google: `AuthProvider` calls `src/services/firebase.ts` `signInWithGoogle`,
  which uses Firebase `signInWithRedirect`. Firebase owns browser persistence;
  a sessionStorage pending flag detects incomplete returns. `completeGoogleRedirect`
  is shared across mounts. The auth observer waits for redirect completion before
  hydrating account access. Products do not resume sessions through `/sso`.
- `packages/firebase/index.ts` uses the current product host as `authDomain` in
  production for Academy/VLearn. `/__/auth/*` must transparently proxy to
  `https://vidinteract.firebaseapp.com/__/auth/:splat`, ahead of the SPA fallback.
  Firebase authorized domains and Google's OAuth redirect URI must include the
  product domain and `https://<product-domain>/__/auth/handler`, respectively.
- Email: the shared screen requests/verifies codes through
  `/api/auth/passwordless/request` and `/verify`, then calls
  `signInWithCustomToken`. Registration requires agreement to terms and the
  request uses the human-check token. Password-provider sessions are rejected.
- Academy saves its intended destination in `academy.authReturn`; after sign-in
  and hydration, incomplete personal profiles are sent to `/setup`. Choosing
  Learner or Teacher saves the profile before navigating to `/dashboard`. The latest user requirement supersedes restoring
  the pre-sign-in page; the old saved return path is cleared on completion. `AcademyProfileSetup` provides the purpose-based
  choice cards inside the Academy shell. Without a saved destination,
  completed accounts open `/dashboard` (`AcademyDashboard`). Onboarding is
  persisted by authenticated server APIs.
- Hydration loads server RBAC access and common profile data. Academy uses
  API-owned profiles and no browser Firestore profile listener; VLearn retains
  its listener. Hydration failures have a separate retry state and must never
  grant permissions from unverified profile data.
- One Firebase UID is shared across products. Academy data lives in named
  database `academy`; common name/avatar/phone live in default-database
  `cogverseAccounts`. Product roles, memberships, credits and onboarding remain
  product-owned. See `docs/SHARED_ACCOUNTS.md` for shared account/billing details.
- APIs verify bearer Firebase ID tokens with revocation checking, verified email,
  active account checks, and server-resolved membership/roles. UI guards are not
  an authorization boundary. Product logout calls Firebase signOut locally.
- Central Auth/account settings and broker/PKCE helpers remain in the repository
  for compatibility; their presence does not mean active product Google sign-in
  uses them. Local inactivity tracking is in-memory, not a durable session limit.

## Verified production incident

On November 30, direct GETs to Academy's `/__/auth/handler` and `/__/auth/iframe`
returned HTTP 200 with Academy's root HTML and `/assets/index-…js`. Firebase's
redirect helper was therefore unavailable despite a successful HTTP status.
This explains a concrete failure path behind “Google sign-in could not establish
a session.” It is not an account role or profile error.

The source `apps/academy/netlify.toml` already contained the helper proxy, while
the ignored generated `apps/academy/.netlify/netlify.toml` lacked it. Do not edit
generated Netlify config as the source of truth. `public/_redirects` now bundles
the helper proxy, API route and SPA fallback into Academy's build output so that
artifact deployments also carry the rules.

Verify after deployment:

```powershell
npm run build -w @cogverse/academy
node scripts/verify-auth-helpers.mjs https://academy.cogverseai.com
```

The helper check must pass before testing Google end to end. Deployment is still
required for local routing changes to affect production. A real Google account
round trip, browser-specific storage behavior, and OAuth console configuration
cannot be certified by a helper HTTP check alone.

Local validation for this fix: Academy production build passed; the emitted
`dist/_redirects` exactly matches the source and puts the forced helper proxy
before the SPA fallback. All 27 AuthProvider tests passed. The shared passwordless
screen suite passed two tests and failed its existing expectation that OTP
completion explicitly calls `refreshAccountProfile`; the current screen relies
on the auth observer instead. No screen/auth implementation was changed here.
The new HTTP checker fails on Academy's broken helpers and passes on both
upstream Firebase helpers. No production deployment was performed in this review.

## Latest Academy deployment verification

The user deployed Academy on November 30. Published deploy
`6b0d01396606f1c98ebf036c` is ready (published 10:24 IST). Live checks now
return Firebase HTML for both helper pages and JavaScript for `handler.js`,
`iframe.js` and `experiments.js`, rather than the Academy SPA. The checker now
covers these script dependencies as well.

Read-only Firebase Admin configuration inspection confirmed that
`academy.cogverseai.com` is authorized. A Firebase `accounts:createAuthUri`
request for Google generated the exact Academy helper callback URI; Google
accepted that authorization URL and returned its sign-in page without
`redirect_uri_mismatch` or `invalid_client`. These checks do not authenticate
a person. Interactive browser tooling was unavailable. The user subsequently
retried Google sign-in and confirmed "Sign-in works now", verifying the actual
Academy account round trip after deployment. Do not report the old
missing-proxy issue as still present after this deployment.

Reference: https://firebase.google.com/docs/auth/web/redirect-best-practices

## Post-sign-in layout and first-time setup

The inline profile-choice page in `main.tsx` bypassed the `.academy` shell,
leaving scoped styles unapplied. Signed-in pages also applied a two-column grid
without passing `workspace` to navigation or wrapping content/footer together.
The fix mounts the existing `AcademyProfileSetup`, passes the workspace setting,
and groups page content/footer in `.academy-workspace-content`. Setup uses a
full-width header rather than the workspace sidebar. `/app/home` and signed-in
`/` now render the existing dashboard; `/?catalog=1` retains the course catalog.
The auth return path is retained until onboarding is complete. Six Academy
entry tests plus 27 AuthProvider tests pass. Isolated setup previews at 1440px
and 390px were visually inspected with no horizontal overflow.
The Academy production build passed and was deployed as
`6b0d1e656616a11d2aa684ea` to `https://academy.cogverseai.com`. Other product
sites were not deployed. An actual user's first-time setup after this layout
deployment has not been observed; automated entry-flow tests cover that path.

## Canonical dashboard URL

The user requires `/dashboard` after sign-in. Academy sign-in/registration now
navigate there once account hydration and required profile setup finish,
regardless of a saved pre-login return path. Existing signed-in `/app/home` and
`/` (without the explicit catalog query) replace the URL with `/dashboard`.
Navigation links and legacy Academy return-path defaults use `/dashboard`.
Direct requests to `/dashboard` render the protected dashboard; signed-out
visitors must sign in. This replaces the earlier implicit dashboard at `/` and
`/app/home`. `/?catalog=1` remains the explicit course catalog.
Validated with 25 routing/Academy entry tests and a successful Academy production
build. Deployed to Academy as `6b0d20be32befaf6475d4487`.

## Academy tab-focus performance (December 1, 2026)

Previously the five-minute window-focus check called full account hydration,
clearing profile/access state and unmounting the active workspace. Academy now
performs one background RBAC check (no shared-profile read, forced token refresh,
or loading screen). Unchanged access preserves the mounted workspace and its
unsaved local state. In-flight checks are deduplicated; ordinary tab switches
inside five minutes do not request another check. Network/server availability
errors preserve the loaded UI; 401/403 and changed access invoke guarded account
hydration so suspension, revocation and membership changes remain enforced.
Stale responses after an account change or newer hydration are ignored. VLearn's
focus behavior is unchanged. Explicit profile refresh still performs full
hydration. Routine focus checks no longer refresh shared name/avatar data.
All 42 focused auth, shared-profile, and Academy entry tests passed, as did the
Academy production build. Deployed only Academy as
`6b0e96f8f412a177cd94b2c8` on December 1, 2026.

## Academy navigation and learner space (December 1, 2026)

Academy now follows VLearn's navigation interaction: a 72px icon rail starts
collapsed on sign-in, expands to 248px through Show/Hide navigation, and uses a
closed drawer below 1024px. The mobile drawer locks background interaction,
traps focus, closes on Escape/route changes, and restores focus. Public desktop
header links are grouped into Learn, Practice and Create; the tablet/mobile
drawer groups learning, practice/creation and account links. The public sign-in
button retains its style and action and stays visible on small screens. Internal
navigation uses the client router rather than reloading the document.

All blocking account, sign-in and lazy-route loading states share an accessible
spinner. Routine background focus checks still preserve the workspace. Python
Lab secondary controls are in an Options menu on every screen size; the activity
list starts closed and can be toggled. Course controls, panels and journey
controls use tighter spacing, with 44px targets retained on coarse pointers.
Validated with 58 focused tests and a successful Academy build. Isolated
navigation and Python Lab controls were checked at 320, 390, 768, 900, 1024 and
1440px, including touch input, keyboard dismissal, drawer focus restoration,
sidebar expansion and horizontal overflow. Academy-only production deploy:
`6b0e9f3c2c52bdb288c6630b`.

## Academy sign-in visual theme (December 1, 2026)

`AcademyAuthScreen` adds the existing inline learning illustration and an
Academy-specific hero to the shared passwordless form. Its scoped
`academy-auth.css` uses the portal's cream, forest green and lavender palette;
VLearn retains its theme. Sign-in, registration, code entry, errors, focus states
and footer links share the light treatment. Academy disables the inherited
orange card accent and faded entry animation. Authentication endpoints, Google
redirects, code verification, consent gates and onboarding are unchanged.
Validated with 14 focused tests, a successful Academy build, and responsive
sign-in/registration checks at 320, 390, 768, 1024 and 1440px. Code/error states
were also rendered and inspected on desktop and mobile.
Academy-only deployment: `6b0ea244689d176f920c8e6f`.

## Prepared locally: dedicated setup, normal footer and workspace welcome pages

The user's latest instruction is **do not deploy**. The following changes are
implemented and built locally, with no new production deployment:

- First-time personal profiles use the canonical `/setup` URL. The page has a
  dedicated account header, learner/teacher purpose guidance and a separate
  Continue-as action for each profile. The existing authenticated onboarding
  API must succeed before the main router opens `/dashboard`. Completed users
  visiting `/setup` go to the dashboard; signed-out visitors go to sign-in.
  Organization invitation handling retains its existing separate flow.
- Signed-in Academy footers are compact, light sage, and in normal document
  flow. This supersedes the earlier fixed dark footer. Long content pushes the
  footer below the viewport; it never overlays learning content.
- Signed-out `/app/studio` now shows a dedicated welcome
  pages via `AcademyWorkspaceWelcome`. Their illustrative previews, feature
  descriptions and sign-in actions replace the generic protected-page prompt.
  Signed-in workspace permissions and existing tools remain unchanged.
- The corporate homepage copy now distinguishes VLearn from Academy, explains
  learner/teacher entry points, and distinguishes Python Lab's English/Bengali
  interface options from broader regional-language plans. No launch dates or
  additional product capabilities were invented.

Validation: 74 focused tests passed. Both Academy and Website production builds
passed. Setup choice, dashboard transition, light normal-flow footer and welcome
pages were checked locally at 320, 390, 768 and 1440px. Website homepage copy and
layout were checked at 390 and 1440px. Preview data was isolated; no real accounts
were created or modified for browser layout checks.

## Studio course loading fix (prepared locally, not deployed)

A teacher's Studio library was failing on browser `getDocsFromServer` reads.
The live error explicitly reported inability to obtain a server snapshot; it
must not be presented as an empty course library or silently replaced with
cached access data. `studioDatabase.ts` now overrides list/load with authenticated
HTTP reads in `courseReads.ts`:

- `GET /api/studio/courses` returns the authenticated author's schema-v2 course
  summaries. The server ignores browser-provided author IDs.
- `GET /api/studio/courses/:courseId` reads owned metadata and nodes in one
  read-only Admin SDK transaction, retaining a consistent course revision.
- Both routes remain behind `registerAcademyStudioAccess` and its existing
  `canEditLessons` role/membership check. Ownership is checked in the handler;
  responses are private/no-store. Academy's `academy` database was confirmed as
  STANDARD / FIRESTORE_NATIVE through a read-only metadata request.
- Browser HTTP requests have a ten-second deadline, friendly retry errors, and
  account-switch guards. Course saves retain the existing browser transaction
  validation and revision-conflict checks. Shared-page reads are unchanged.
- Studio now shows a loading spinner and suppresses the misleading empty-library
  prompt on a read failure. Refresh can recover without resetting the editor.

Validation: 58 Studio repository, editor, server-read, sharing/lifecycle and
role-access tests passed; the Academy frontend build and API function bundle
check passed. No production deployment or real account/course mutation was
performed. The next release must include **both Academy frontend and API
functions**, since the frontend now calls these new server read endpoints.

## Academy AI-education homepage and catalogue routing (local only)

The root `/` now renders `AcademyMarketingHome`: AI literacy, critical thinking,
practical Python foundations, learner/teacher entry points and a small interactive
verification exercise. It clearly labels dedicated AI courses as coming soon,
matching the catalogue rather than inventing currently available courses.

The previous homepage, including its catalogue, search, category filters, course
details and lab links, now lives at `/app/courses` and remains public. Course
links in navigation, welcome screens and footer point there. Legacy
`/?catalog=1` links redirect to `/app/courses`. `/` remains a marketing page for
completed signed-in users as well; this supersedes the earlier root-to-dashboard
alias. Successful sign-in and completed setup still lead to `/dashboard`, and
`/app/home` remains a dashboard alias. Incomplete profiles still require `/setup`.
Homepage links use client navigation so they do not reload the authenticated app.

Validation: 41 focused homepage, navigation, route and entry tests passed, along
with the Academy production build. The actual running local app on port 5174
was checked at 320, 390, 768, 1024 and 1440px. The catalogue filters, root exercise,
legacy redirect and client navigation work. No deployment was performed.
