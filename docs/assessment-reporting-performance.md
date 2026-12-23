# Assessment reporting load — 14 October 2026

Target page: `/app/org/assessments` (the same reporting panel is used by personal
creator and platform reporting).

## Findings and changes

Previously, initial rendering waited for the full assessment report: full
deployment documents, a separate attempt query for every allowed lesson,
certificates, fallback identity-provider lookups, and every question/answer.

The panel now calls `/api/admin/assessment-summaries`. It projects lesson metadata,
groups up to ten deployment IDs per attempt query, runs at most four groups
concurrently, and returns at most 50 summaries per page. Each query reads at
most 51 candidates; multiple groups can read more than 51 candidates in total.
No question responses or expected answers are included. Certificate joins read
only display fields. Legacy identity display lookups wait until expansion.

Expanding a record calls `/api/admin/assessment-attempts/:attemptId`. This checks
the caller's current reporting role and the deployment's current owner/tenant
before returning answers. Legacy attempts without owner/org fields remain
reviewable through the authoritative deployment. Suspension checks remain.

Load more appends summaries; counters explicitly describe loaded records.
Pagination uses stable document-ID order so it does not require a new index or
exclude legacy records missing timestamps. Loaded rows are displayed by activity
time; the first page is not guaranteed to contain the newest records across a
catalog larger than 50 attempts. A global newest-first query would need an index
and a legacy timestamp strategy. Refresh clears loaded details and starts over.

Concurrent client requests share only work in flight, scoped to UID and workspace
authority. Completed responses are not cached across visits. A 401 refreshes the
token once; account changes discard old responses. Detail failures offer retry.

## Local database observations

Read-only checks used the configured database. Both platform and organization
query shapes succeeded without creating an index or changing data. There were
four total assessment attempts; the sampled organization scope had none.

Three comparisons used the workspace's old full-report handler and new summary
helper. They excluded HTTP middleware/authentication, function initialization,
browser rendering and network travel. Old-handler times can include fallback
identity lookups. Connections were reused; this is not a cold/warm production
benchmark.

| Run | Full report work | Summary work |
| --- | ---: | ---: |
| 1 | 796 ms | 212 ms |
| 2 | 253 ms | 221 ms |
| 3 | 249 ms | 192 ms |

Serialized initial JSON fell from 18,720 bytes to 2,056 bytes in this sample,
about 89%. This is uncompressed JSON size, not a page-load speed measurement.

## Production diagnostics and deployment

Existing saved traces contained no samples for assessment reporting because the
GET audit prefixes omitted `/api/admin/assessment-*`. That prefix is now included.
Database stages emit numeric Server-Timing spans; client token acquisition and
JSON decoding appear with `?traceLoad=1`. Parallel spans overlap; do not sum them.

Deploy frontend and API changes together. No migration, rules change or new index
was needed for the tested query shapes. The previous full-report endpoint remains
available for compatibility. Nothing was deployed during this task.

After deployment, open `/app/org/assessments?traceLoad=1`, expand an attempt,
load another page if available, and compare fresh/warm visits. Saved request
durations can be inspected without printing identities or answers:

```powershell
npx.cmd tsx scripts/trace-assessment-requests.ts
```

The original signed-in production page could not be inspected from this session.
Remaining latency may include account hydration, revocation/membership checks,
hosting startup and network time; production timings are needed to attribute it.

## Validation

53 focused tests passed across five files: scoped access, legacy records,
pagination across lesson groups, detail authorization, suspension, lazy answers,
retry, refresh, in-flight deduplication, token retry and account/workspace changes.
TypeScript and the production build passed. Vite retains the existing large
Monaco editor chunk warning.

The new Chromium reporting check passed: the summary list appears before any
detail request, expansion fetches answers, and Load more appends the next page.
The 12-check browser run had 11 passes and one landing lazy-load timeout; that
landing check passed when rerun unchanged. These browser checks use local test
fixtures and intercepted reporting responses, not a live production sign-in.
