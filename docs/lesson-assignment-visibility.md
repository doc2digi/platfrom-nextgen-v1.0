# Lesson assignment visibility - 14 October 2026

Creators previously saw counts derived from learner sessions. Students who had
been assigned a lesson but had not started were absent. Learner cards identified
assigned lessons but did not identify the assigner.

## Where to find the reports

- Creator Learners & assignments opens the assignment report automatically.
- Creator and organization Published lessons has View assignment report.
- Platform Published lessons has View assignment report for all creators.
- Learner dashboard cards show Assigned by or Invited by and the recorded date,
  both before starting and after enrollment.

By lesson shows assigned counts, pending invitations and an expandable learner
roster. By learner shows the corresponding lesson versions, creators and
assignment sources. Search covers lessons, creators and learners; administrators
can filter by creator. Counts are per publication/version, not activity counts.
Unpublished drafts have no assignments and are outside this publication report.
Archived publications remain identifiable by status.

Direct active assignments and redeemed invitations count as assigned. Sent,
unexpired invitations count separately as pending. Revoked, expired, failed and
pending-delivery invitations do not count. The same student is deduplicated by
known UID/email within a publication, and direct assignment attribution takes
precedence over invitations. Open catalog availability is not an assignment.
These are assignment records; a student's current suspension does not erase
the historical assignment or grant new playback rights.

## Scope and authorization

`GET /api/lesson-assignment-report` uses the existing server authentication,
revocation, active-account and membership resolution. Scope comes exclusively
from the authenticated role:

| Role | Visible publications and rosters |
| --- | --- |
| Individual creator | Own individual publications |
| Organization creator | Own publications in the current organization |
| Organization admin | All creators in the current organization |
| Platform admin | All publications |
| Learner or support | Report denied |

Caller-supplied organization/owner query parameters do not widen scope. Records
are joined only to visible publications and matching organization scope.
Organization creators are also prevented from reading or changing a colleague's
assignments through the individual publication assignment endpoint. Organization
admins and platform admins retain their wider authority.

The report reads projected publication metadata, assignments and invitations,
without learner session histories, lesson media, answers, transcripts or tokens.
Referenced identity and organization names use field-masked batches of at most
100 documents. The response is private/no-store and no completed report is
cached. UI loads discard stale/unmounted/account-changed responses.

Published lesson lists do not wait for the report: it loads only when opened.
The report reads its full authorized scope so learner-to-lesson search is
complete; UI rendering shows 20 entries at a time with Show more. This is not
server pagination. Very large platform reports will still have read/response
cost proportional to their projected assignment data. The `assignment_report`
Server-Timing span covers the three initial projected reads.

## Attribution and existing data

New direct assignments record learner name and assigner name/UID. Notification
retries preserve the original assigner. New email invitations record the actual
sending actor independently of the lesson owner, and the email names that actor.
Existing direct assignments can recover an assigner display name from the stored
UID. Older invitations generally have no sender UID: they display Assignment
source unavailable, rather than treating the owner as the sender. No attribution
was invented and no existing cloud data was rewritten.

Learner library attribution is derived only from that learner's valid direct
assignments and usable invitations, then attached to their available lessons.
No other students' roster data is exposed to learners. Playback authorization
and assignment validation remain in place.

## Validation and deployment

89 focused tests across eight files passed, including reporting scopes, forged
query parameters, deduplication/status handling, empty counts, sender persistence,
legacy attribution, pre/post-enrollment attribution, UI filtering/retry and
existing publication controls. Two Chromium checks passed at 1280px and 390px,
covering deferred report reads, counts, roster, inverse lookup, search and page
overflow. TypeScript and the production browser/server build passed. The build
retains the existing large Monaco chunk warning.

Deploy frontend and API together. Queries use existing single-field filters;
no new composite index, migration or rules change is required. No deployment,
emails, real assignments or other cloud mutations were performed for this task.
Authenticated production behavior remains to be verified after deployment.

## Attribution visibility follow-up

Read-only verification of deployed public assets confirmed that the learner
library card included attribution, while creator My learning did not. The
learner Continue lesson spotlight also lacked it. Both missing surfaces now use
the same assignment-source component as library cards. For creator accounts,
`/app/learn` renders My learning rather than LearnerHomeScreen; this was the
missing route-specific surface in the original implementation. Attribution has a
dedicated, unclamped text style, separate from the lesson description. Creator
My learning also includes assigned entries when provided by the library API.
This does not grant creators learner-only assignment permissions.

On 14 October, a read-only metadata check of the configured database found four
sent/redeemed invitation records, all without sender UID/name, and no active
direct assignments. Historical sender identity cannot be reliably recovered
from these invitation records. The follow-up displays Name not recorded for
missing attribution. Open/organization catalog access is explicitly described
as having no individual assignment. No historical records were rewritten.

The available live browser session was a platform administrator: the report
loaded correctly, but that session cannot establish what a different learner
account sees. The follow-up passed 19 focused UI tests, TypeScript validation
and the production build. A Chromium check also passed at mobile width for
creator attribution on both `/app/learn` and `/app/home`. The frontend changes
still require deployment.
