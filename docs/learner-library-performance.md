# Learning library loading - 14 October 2026

`/app/learn` renders My learning for creators and the learner dashboard for
learner accounts. Both use `/api/learner/library`.

The library API previously read full publication documents, learner session
documents and invitation records to construct small lesson cards. Full
publications include media manifests and project snapshots; sessions can contain
answers and other history. Organization context also delayed the independent
queries. On the learner dashboard, checkpoint activity had to finish before
the card results were applied. Creator My learning fetched open/organization
catalogs and discarded them in the browser.

## Changes

- Catalog reads select only titles, versions, durations, descriptions,
  thumbnails, ownership/scope and status fields needed by the library.
- Session summaries select only card progress/status fields. Invitation and
  assignment reads select only access and attribution fields; tokens are excluded.
- Referenced publications are deduplicated and fetched in field-masked batches
  of at most 100. Assigner name lookups also use bounded field-masked batches.
- Independent reads start while organization context resolves. Direct assignment
  validation still uses the existing server checks; no permission cache is added.
- Creator My learning requests `?view=personal`, skipping both public and
  organization catalog reads and their unused context lookup. The API still
  returns that account's usable invitations and validated direct assignments.
  The option can narrow results only; it cannot widen access.
- Learner checkpoint activity is no longer requested on library load or refresh.
  Lesson activity is a separate page: choose a lesson and click Load activity.
  See `learner-activity-on-demand.md` for the follow-up implementation.
- Client deduplication shares only pending requests for the same account and
  view. Completed loads are refreshed; previous-account responses are discarded.
  Responses are private/no-store.

Existing latest-session selection, access boundaries, attribution, invitation
expiry/revocation handling, watch percentages and sorting remain. Starting a
lesson still uses the separately optimized opening path with fresh access,
billing and session-lock checks.

## Read-only comparison

The configured database contained four published open-catalog lessons. Reading
their full document data and the projected summary data produced the following
serialized JSON sizes:

| Database result | Bytes |
| --- | ---: |
| Full publication documents | 258,806 |
| Projected card fields | 2,083 |

This is about 99.2% less publication data transferred from Firestore to the API
for that sample. The browser response was already a card summary; this figure
does not describe a 99% reduction in browser payload or measured page latency.
The comparison changed no cloud data, enrollments, quotas or indexes.

## Validation and deployment

43 focused tests passed across four files, covering library scope, attribution,
expired/revoked access, personal versus catalog results, shared publication reads,
refresh/account isolation, card actions and cards appearing while activity is
still pending. Four Chromium checks passed for creator learning/home attribution,
assignment reporting at desktop/mobile widths and opening handoff behavior.
TypeScript validation and the production browser/server build passed. The
existing large Monaco chunk warning remains.

Deploy frontend and API together. No new index, migration or security-rules
change is required. No deployment was performed.

After deployment, creator `/app/learn` should request
`/api/learner/library?view=personal`; learner accounts should request the normal
library. Server-Timing includes `library_sessions`, `library_catalog`,
`library_organization`, `library_invitations`, `library_assignments`,
`library_publications`, `library_assignment_access` and `library_attribution`
when applicable. `?traceLoad=1` on the page enables the browser performance
entry `load:learner_library`. Parallel/nested spans overlap; do not sum them.
Compare fresh and warm loads in production; authentication, hosting startup,
network latency and large numbers of assignment validations can still contribute
to loading time. This change does not introduce server pagination.
