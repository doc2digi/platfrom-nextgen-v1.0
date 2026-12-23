# Lesson activity on demand - 14 October 2026

The learning library no longer calls `/api/learner/interaction-events` during
initial loading or refresh. Recent checkpoints has been replaced by a link to
Lesson activity. Creator My learning has the same link.

The separate routes are `/app/learning-activity` and
`/app/org/learning-activity`. The page loads the lesson choices from the existing
summary library API. It makes no event request until the user selects a lesson
and clicks Load activity. Selection changes clear old results; stale responses
and account/workspace changes cannot overwrite the current selection. Failed
requests can be retried for the same lesson, and empty results are explicit.

The client requests `/api/learner/interaction-events?deploymentId=...`.
The server combines the authenticated learner UID with the selected deployment
filter in the Firestore query. A supplied learner UID never widens scope. The
legacy projectId filter is also supported; requests with neither filter receive
400 rather than scanning the learner's entire history.

The query projects only event display fields. Responses exclude raw answers,
learner email and other private session fields, and are private/no-store.
Selected-lesson records are sorted by recorded time and the latest 200 are
returned. This corrects the former account-wide 200-record limit followed by
in-memory lesson filtering. To avoid a new ordered-query index requirement, the
server currently reads the projected records within the selected lesson before
sorting/capping; very long single-lesson histories can still incur proportional
reads. No other learners' histories are returned. The activity view displays
only the user's own recorded history, including presented/completed checkpoint
events, video time and outcome.

No event recording or player-progress persistence was removed. The separate
view does not create enrollments or send notifications.

49 focused tests passed across five files, covering no library event calls,
explicit selection/loading, stale-response isolation, retry and empty states,
route recognition, authenticated learner/publication scope, newest-200 handling,
private-field exclusion and existing learning/invitation flows. The production
build and TypeScript validation passed. A mobile Chromium check confirmed zero
event requests on the learning page or activity-page entry, and exactly one
publication-scoped request after selecting a lesson and clicking Load activity.
The production
frontend and API must be deployed together. No data migration or new index is
required. No deployment or production data mutation was performed.
