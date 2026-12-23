# Platform user directory loading - 14 October 2026

The users page previously waited for both `/api/platform/users` and the full
`/api/platform/overview`. The overview loaded unrelated lessons, sessions, audit
history and tenant controls to supply organization names and invitations.

The page now loads `/api/platform/user-directory` for projected user summaries
and organization names. `/api/platform/invitations` loads concurrently, with its
own loading state, error and retry. Slow or failed invitations do not block the
user list or account controls. Organization grouping uses one pass over users.
The legacy users endpoint also uses the projected user query.

Existing authentication and platform authorization apply to both new endpoints.
Responses are private and no-store. Client requests deduplicate only while in
flight for the same account, refresh expired tokens and discard responses after
account changes. Refresh and mutations fetch current data; late UI responses
are ignored. Invitation payloads exclude invitation tokens and codes.

The existing limits remain: 500 users, the newest 200 organization choices and
1,000 combined invitations. This change does not add pagination. Organization
member invitations still use a projected collection-group roster scan with
server-side status filtering; this avoids introducing a new index dependency.
Lesson invitations query sent status and exclude expired entries, as before.

## Read-only local comparison

The old request pair and the new helpers ran against the configured database
from this workstation with seven users and no active invitations. No cloud data
or indexes changed. Connections were reused. Authentication, hosting startup,
browser rendering and network travel were excluded. The baseline users endpoint
already used the new projection, making this a conservative payload comparison.

| Run | Users plus overview | Directory ready | Directory and invitations ready |
| --- | ---: | ---: | ---: |
| 1 | 896 ms | 92 ms | 129 ms |
| 2 | 316 ms | 102 ms | 111 ms |
| 3 | 306 ms | 80 ms | 117 ms |

Initial response JSON decreased from 11,675 bytes across the old request pair
to 2,405 bytes for the directory, about 79% in this sample. Background invitation
JSON was 18 bytes. Median directory read time was 92 ms versus 316 ms for the old
pair. These measurements do not establish production latency or percentiles.

## Validation and deployment

23 focused tests cover projections, bounds, invitation semantics and secret
exclusion, authorization, account changes, token refresh, request deduplication,
independent invitation loading/retry and existing account-management journeys.
TypeScript validation and the production browser/server build passed. The build
retains its existing large Monaco chunk warning.

Deploy frontend and API together. No new index, migration or security-rules
change is required. No deployment was performed. Authenticated production load
time remains to be verified after deployment.

Open `/admin/platform/users?traceLoad=1` after deployment. The page should request
`/api/platform/user-directory` and `/api/platform/invitations` without requesting
the overview. Server timing includes `directory_users`,
`directory_organizations`, `directory_member_invitations` and
`directory_lesson_invitations`. Compare fresh and warm loads; overlapping spans
must not be summed. Account hydration, authentication, hosting initialization
and network latency can still affect total loading time.
