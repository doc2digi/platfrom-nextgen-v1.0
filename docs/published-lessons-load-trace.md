# Published Lessons load trace — 12 October 2026

Target: `https://vlearn.cogverseai.com/admin/`, then Published Lessons.

## Measured production server requests

These are persisted API audit durations from the deployed app, not estimates.
They exclude browser startup, hosting initialization before Express, and network travel.

| Request | Server duration | Completed (Asia/Kolkata) |
| --- | ---: | --- |
| `/api/platform/access` | 2,361 ms | 12 Oct, 21:50:00 |
| `/api/platform/overview` | 7,237 ms | 12 Oct, 21:50:12 |
| `/api/platform/overview` | 3,205 ms | 12 Oct, 21:50:28 |

Five recent access-check samples ranged from 2,361 to 7,225 ms. This small sample
does not establish a percentile or prove a cold-start cause. The overview samples
were separate page requests; do not add them as one page load.

A separate unauthenticated HTTP probe measured admin HTML at 909 ms total
(908 ms to first byte), and `/api/health` at 857 ms total. These probes are not
measurements of the authenticated page becoming usable.

## Request path found in code

1. Authentication restoration and profile hydration gate admin rendering.
2. `PlatformPublishedLessonsScreen` calls `fetchPlatformOverview()`.
3. The client obtains an identity token, with a possible 401 refresh/retry.
4. Audit middleware verifies the token for attribution.
5. Platform middleware verifies the token with revocation checking, reads the
   profile and checks current account/organization access.
6. Overview reads organizations, full published deployments, all learner
   sessions, tenant controls and up to 500 audit events in parallel.
7. It reads publisher profiles in a second batch, then members and invitations
   in a third batch, builds the entire dashboard response, and serializes it.
8. The browser decodes that response and renders only its published-lessons list.

The lesson list therefore waits on unrelated dashboard data. Authentication is
also a material unknown: even the access-only endpoint takes multiple seconds.
Its stages must be measured in production before assigning the remaining delay.

## Database-only profile from this workstation

Read-only profiling used the application's configured database and credentials.
It did not run inside Netlify, did not include authentication, and did not change data.
Parallel query timings overlap.

| Stage | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Full published deployments | 1,009 ms | 640 ms | 642 ms |
| Publisher profiles | 114 ms | 76 ms | 72 ms |
| Organization members | 100 ms | 71 ms | 62 ms |
| Invitations | 198 ms | 77 ms | 78 ms |
| Entire DB critical path | 1,328 ms | 798 ms | 796 ms |

The full deployment query read 10 documents totaling approximately **614,270
JSON bytes**. A comparison query selecting only listing fields returned **2,777
JSON bytes in 106 ms**. These sizes describe database document payloads, not
the HTTP response size, compressed transfer size, or Firestore wire encoding.
The comparison is one observation, not a controlled production benchmark.

## Added diagnostics

After deploying this branch, open:

`https://vlearn.cogverseai.com/admin/platform/lessons?traceLoad=1`

The optional timing panel shows initial HTML, same-origin API request start and
duration, first-byte/download time, token acquisition, overview JSON decoding,
and the list's mount-to-render duration. Reload for a fresh navigation trace.
Do not add overlapping rows. UI instrumentation is disabled without `traceLoad=1`.

API responses now expose numeric `Server-Timing` entries for app total,
revocation verification, profile/status checks, and individual
overview query groups. The app total excludes function module initialization,
edge queuing and network travel. The gap between browser request duration and
app total cannot be attributed solely to network or cold starts.

Existing traces can be read again with:

```powershell
npx.cmd tsx scripts/trace-platform-requests.ts
npx.cmd tsx scripts/trace-platform-requests.ts --profile
```

The script prints timings only, not tokens, identities or lesson content.

## Recommended next changes

1. Give Published Lessons a dedicated endpoint that reads only listing fields
   and publisher summaries, rather than loading the full overview.
2. Use the production authentication stage timings to determine whether token
   verification, account reads, or organization checks dominate. Preserve all
   revocation and suspension checks.
3. Compare first and subsequent page visits and inspect the hosting/database
   regions if platform overhead remains significant.

The measurements above are the baseline captured before optimization. Exact
navigation-to-usable time still needs a run of the instrumented deployed page;
the existing production logs cannot supply it.

## Implemented follow-up

- Published Lessons now requests `/api/platform/lessons`, not the overview.
  Each request reads at most 51 projected deployment summaries, returns 50,
  and batch-reads only publisher names/emails. A date-and-document-ID cursor
  keeps equal publication dates stable between pages.
- The list offers Load more and Refresh. Searching automatically loads the
  remaining summary pages, preserving search across the catalog.
- The client deduplicates concurrent page requests and caches successful pages
  for 15 seconds, scoped to the signed-in UID. Mutation, publication, archive,
  deletion, sharing changes and explicit refresh invalidate the cache. Timing
  mode bypasses completed cached pages. Failed requests are not cached.
- The overview also projects deployment metadata and learner-session summary
  fields, excluding full lesson content and learner-progress evidence.
- Audit attribution reuses the route's verified identity. Legacy fallback
  verification runs after response completion. Token revocation and current
  account/organization status checks remain on every authorized request.
- Warm Netlify invocations reuse their Express/serverless handler instead of
  registering all routes again.

The required `status ASC, createdAt DESC, __name__ DESC` collection index was
created with the existing Firebase CLI account and verified **READY**. The app service account can
inspect it but cannot create it. Confirm readiness with:

```powershell
npx.cmd tsx scripts/ensure-platform-lesson-index.ts
```

Benchmark the actual new DB query with:

```powershell
npx.cmd tsx scripts/trace-platform-requests.ts --optimized
```

The database is Firestore Standard in `asia-south1`. The Netlify connector
requires reauthentication, so the function region was not verified or changed.
Application changes have not been deployed. The index is the only cloud change.

## Before/after DB benchmark

After the index became ready, both paths ran against the real database from
this workstation in one profiling session. These are DB-only timings, not
authenticated HTTP or page-load timings; connections were already warmed by
the trace reads and baseline queries. There were 10 published lessons.

| Path | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Original full-overview DB path | 1,178 ms | 871 ms | 780 ms |
| New lesson summaries + masked publisher reads | 156 ms | 161 ms | 206 ms |

The median fell from 871 ms to 161 ms (approximately 82% in this small local
sample). The new response serialized to 3,345 JSON bytes. This differs from the
2,777-byte raw projected-document comparison because the actual endpoint adds
publisher display fields and its response envelope.

Validation: TypeScript checking and the production build passed; 321 tests
across 40 files passed, including authorization/suspension, pagination, cache,
audit latency, shared-handler reuse and search across pages.
