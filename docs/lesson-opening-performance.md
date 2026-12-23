# Lesson opening performance - 14 October 2026

Start, Continue, Review and Revisit use the same library-opening service. Creator
My learning and the signed-in public lesson gate also use it.

Previously the normal sequence was session start/resume, a separate protected
deployment lookup, then session-lock acquisition. Both opening requests verified
authentication and checked the learner's billing period. The server also
validated a direct assignment twice within the start request, fetched full
session documents including unrelated answers, and performed access resolution
and session lookup sequentially.

The start/resume endpoint now returns the same sanitized runtime used by the
deployment endpoint, after access and billing checks succeed. For resumed
sessions it includes the selected session's saved evidence. The browser hands
this payload to the player using the existing one-use, account/session/lesson-
bound, 30-second in-memory handoff. Nothing is persisted as an authorization
cache. Later visits and reloads authorize again. The existing session lock is
still acquired before playback and supplies fresh saved evidence.

The browser downloads the player route while the start request runs. Concurrent
start calls for the same account and lesson share only their pending request;
completed responses are not cached. Account changes, failed authorization and
mismatched response IDs cannot produce a runtime handoff. An older API response
without runtime data falls back to the normal deployment lookup.

On the server, access resolution and session lookup run concurrently. The direct
assignment result is reused within that request. Session reads project only the
session ID, progress evidence, activity/start timestamps and assignment ID.
Existing assignment linkage is not rewritten when already correct. New and
resumed openings still perform the billing check, including current-period
usage accounting. Revoked assignments, unavailable lessons, expired/revoked
invitations, tenant/account checks and organization boundaries retain their
existing enforcement.

The sanitizer is shared with the existing deployment route and redemption code.
It strips ownership fields and the private certification answer key, clears
certification questions from the project snapshot and does not mutate stored
publication data. Start responses are private/no-store.

## Verification

74 focused tests across ten files passed. Coverage includes saved progress,
new/resumed billing rejection, sanitized payloads, unavailable and revoked
access, organization boundaries, one-use/expired/account-bound handoff,
in-flight deduplication, account changes, old-response fallback, StrictMode,
session locking and existing library/invitation journeys.

A Chromium fixture check confirmed that a new opening and a subsequent resumed
opening each used one start request, returned their respective progress and
required no deployment lookup. It used intercepted API responses, not real
enrollments. The player/session-lock connection is separately covered by the
StrictMode UI and lock tests. TypeScript and the production browser/server build
passed; the existing large Monaco chunk warning remains.

This removes one sequential protected request from the normal opening path
(start + deployment + lock becomes start + lock). It does not establish a
production millisecond improvement. Hosting cold starts, authentication, billing
transactions, lock acquisition and media buffering can still contribute to
latency. No production enrollment, quota write or deployment was performed.

## Deployment and production measurement

Deploy frontend and API together. No migration, rules change or new index is
required. With `?traceLoad=1` on the library page, browser performance entries
include `load:lesson_open_token`, `load:lesson_open_request` and
`load:lesson_open_decode`. The opening response's Server-Timing includes
`lesson_open_access`, `lesson_open_session` and `lesson_open_entitlement`, as
well as the existing authentication spans. Concurrent/nested durations overlap
and must not be summed.

After deployment, compare fresh Start and warm Continue/Review visits. The
opening response should include `deployment`; there should be no immediately
following GET `/api/deployments/:id` for that same normal opening. A POST to
the learner-session lock endpoint is expected. Direct reloads and older API
responses still use the protected deployment lookup.
