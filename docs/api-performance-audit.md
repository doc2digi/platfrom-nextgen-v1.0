# API performance review — 13 October 2026

Scope: Express API registrations under `src/server`, shared authorization,
Firestore access patterns, external calls, response construction, and the
Netlify handler. This is a source review with local regression checks, not a
production benchmark. No deployment or database changes were made.

## Implemented in this review

| Area | Change | Expected effect |
| --- | --- | --- |
| Shared RBAC authentication | Support lookup and membership resolution run concurrently; both have timing spans | Removes one serial wait for non-admin requests |
| Account status | Tenant status and member-access reads run concurrently | Preserves both checks with a shorter critical path |
| Other authenticated routes | Token revocation and account status now emit timing spans | Makes these stages measurable across both authentication helpers |
| Learner library | Shares in-flight deployment reads within one request, including already loaded catalog documents; overlaps enrollment/invitation reads and assignment validation; uses a Map for deduplication | Avoids duplicate deployment downloads and quadratic list deduplication |
| Creator published lessons | Projects listing and authorization fields | Excludes lesson snapshots, transcripts, and answer keys from DB reads |
| Mastery | Projects session evidence and required lesson fields; deduplicates/batches deployment reads | Avoids unrelated progress and project data; at most 100 document references per batch |
| Assessment review | Batches missing lesson metadata and certificates; shares learner-identity lookups within the request | Avoids concurrent duplicate lesson/user lookups and individual certificate RPCs |
| Learner certificates | Batches distinct lesson-title/version reads | Avoids fetching full deployments for each certificate |
| Billing catalog/context | Overlaps independent configuration, entitlement/grant, and balance/usage operations | Shorter critical path; balance reads still follow monthly-grant settlement |

Batch reads retain missing-document snapshots. Certificates returned by the
review endpoint retain their complete existing data. No authorization result
is cached across requests. Transactions, revocation checks, suspension checks,
membership validation, and billing enforcement remain in place.

## Review coverage and remaining work

| API family | Finding / next performance work |
| --- | --- |
| Health, account profile, email verification, passwordless sign-in, welcome email | Mostly small operations. Identity, CAPTCHA and email-provider latency needs live measurement; retain durable verification/email semantics. |
| RBAC and organization membership | Independent checks parallelized. Membership helpers still repeat profile, tenant and roster reads within some requests. A request-scoped resolver could consolidate them; do not use a warm-instance permission cache. |
| Organizations and member management | Many scoped reads already overlap. Member lists remain unpaginated. Seat availability downloads the entire roster to count active/invited seats; use projected status or an aggregation after compatibility checks. |
| Platform lessons | Existing dedicated projected, cursor-paginated endpoint is preferable to overview. |
| Platform overview, users, templates, billing | Overview still scans deployments, sessions, controls, members and invitations. Split widgets into dedicated paginated endpoints/aggregated counters. Users have a 500-record cap without continuation. Templates return full content; introduce a separate summary endpoint while preserving preview/use behavior. |
| Creator lessons, deployment history | Creator list now projects fields but remains unpaginated. History still fetches full deployments to build summaries; project summary fields and add cursor pagination with client support. |
| Learner library, assignments, mastery | Duplicate reads reduced. Catalog/session/invitation/assignment queries remain unbounded; introduce pagination or incremental loading. Assignment validation can still repeat membership reads and fan out for large rosters. Mastery must retain saved question definitions to verify answers. |
| Invitations, access codes, guest opening | Earlier opening optimizations remain. Transactions, rate limits, quota checks and one-use handoffs are required work. Measure fresh/resumed/guest/email-code paths separately. |
| Learner activity, locks, notes, events | Frequent writes retain transactions and leases. Interaction events apply a project filter after a 200-record query; move filtering before the limit with a tested index/query plan. Consider client coalescing for high-frequency progress writes. |
| Assessment status/start/draft/submit, certificates | List joins optimized. Review still queries attempts per allowed lesson and returns full response/results; add summary/detail endpoints and global pagination. Keep scoring and submission transactions authoritative. |
| Credits, billing checkout/orders/webhooks | Billing reads parallelized. Published-usage calculation still downloads full deployments to count distinct projects. Project `projectId` or maintain transactionally correct counters. Payment and credit mutations must retain idempotency and settlement ordering. |
| AI generation, regeneration, tutor, concept checks, TTS | Generation already uses jobs, idempotency and shared caches; provider time will dominate many calls. Job polling reads complete job documents, including inputs; project status fields plus completed individual results. Some cache writes are awaited after generation; measure before moving durable work off the response path. |
| Video upload/transcription | Async workers avoid long-running API inference. Limits and job status have independent reads that can overlap. Polling should use backoff and status-only fields. |
| YouTube metadata/transcripts | Metadata fetch has an 8-second timeout. Several transcript fallback fetches lack explicit deadlines; add per-attempt and total budgets with fallback tests. Avoid racing every fallback and multiplying provider work. |
| Video proxy | Streams media, forwards Range, and has request timeouts; preserve streaming/backpressure. Measure actual transfer throughput and hosting limits rather than applying JSON-response optimizations. |
| LTI/SCORM | Runtime needs full sanitized lesson content. Activity stores evidence transactionally; optional grade delivery waits on the LMS. Durable queued grade delivery would require a worker/retry design. |
| Support | Queries are scoped but lists include complete message histories and are unpaginated. Notifications send sequentially on the response path; use a bounded durable delivery worker with existing idempotency/notification records. |
| Deletion/sharing/archive/admin mutations | Multi-document transactions and cleanup protect integrity. Keep those semantics; large deletions need durable jobs rather than unbounded response-time fan-out. |
| Middleware and hosting | Existing audit attribution reuses verified identities and writes after response completion. Warm Netlify handler reuse is in place. `Server-Timing` exposes app duration; module initialization, edge queues and network remain outside it. |

## Measurement and priorities

Local checks: TypeScript, the production browser/server build, and diff checks
passed. The build retains its large application/Monaco chunk warnings.
Three overlapping focused Vitest runs passed
(61, 69 and 56 tests respectively), covering learner library, creator lessons,
mastery, assessment status/review/certificates, RBAC, account suspension,
organization/platform journeys, credits, request timing and batched reads.
The new regression tests assert one deployment read for an enrolled, invited,
assigned lesson and document batches no larger than 100 references.

1. Deploy and compare authenticated request durations, response sizes, DB-read
   counts, and first/warm invocations. Group by route template and method, not
   URLs containing tokens, learner IDs or invite secrets.
2. Prioritize overview splitting, learner-library/review pagination and
   request-scoped membership consolidation using observed traffic and latency.
3. Add bounded upstream deadlines and durable support/grade-delivery workers.

No numerical speedup is claimed for this review. Parallel timing spans overlap
and must not be summed. Projection reduces transferred fields and decoding
work; it does not by itself reduce the number of billed document reads.
