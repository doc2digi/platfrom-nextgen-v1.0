# Platform organizations loading — 14 October 2026

The organizations page previously called `/api/platform/overview`, waiting for
deployment summaries, publisher profiles, learner sessions, tenant controls,
audit events, roster records and lesson invitations. It displayed only the
organizations array from that response.

It now calls `/api/platform/organizations`. This reads projected organization
metadata and batches only the matching tenant controls, with display fields
only. It does not read lessons, learners, invitations, audit history or credit
transaction histories. Integration URLs are used only to calculate the existing
configured flags; URLs and secrets are not returned.

Platform authentication and authorization remain in place. Responses are private
and no-store. Client deduplication shares only requests currently in flight for
the same UID; completed lists are not cached. Token refresh/retry and account-
change checks remain. Status changes, deletion and the new Refresh organizations
button fetch current summaries. Late/unmounted UI loads are discarded.

Search, integration flags, credit/seat displays, default controls, invitation
recovery, workspace navigation and the first-workspace state retain their
existing behavior. The existing newest-first limit of 200 organizations remains;
this change does not add pagination or expand the catalog beyond that limit.

## Read-only local comparison

The workspace's full overview handler and new helper ran against the configured
database from this workstation. No data or indexes were changed. There was one
organization. Connections were reused; authentication middleware, hosting
initialization, browser rendering and network travel were excluded.

| Run | Overview read path | Dedicated organization path |
| --- | ---: | ---: |
| 1 | 832 ms | 177 ms |
| 2 | 303 ms | 171 ms |
| 3 | 285 ms | 141 ms |

Serialized response JSON fell from 9,355 bytes to 422 bytes, approximately 95%
in this small sample. Median read-path time fell from 303 ms to 171 ms. Neither
figure establishes production latency or a percentile.

## Validation and deployment

20 focused tests passed across four files, covering projected/matching reads,
secret exclusion, empty/missing controls, the 200-record bound, admin-only
authorization, search/navigation, status/deletion reloads, retries, in-flight
deduplication, token refresh and account changes. TypeScript and the production
browser/server build passed. Vite retains its existing large Monaco chunk warning.

Deploy frontend and API together. No new index, migration or security-rules
change is required. No deployment was performed during this task. The signed-in
production page could not be inspected directly from this session.

After deployment, open `/admin/platform/organizations?traceLoad=1`. The page
should request `/api/platform/organizations`, rather than overview. Server-Timing
includes `organization_summaries` and `organization_controls` alongside the
existing authentication spans. Compare fresh and warm visits; parallel/nested
spans overlap and must not be summed. Remaining delay may come from account
hydration, authorization, hosting startup or network latency.
