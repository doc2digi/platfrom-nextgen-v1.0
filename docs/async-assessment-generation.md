# Async assessment generation and individual AI Write

Full end-of-lesson assessments now share the Netlify job engine used by timeline
interaction generation. Personal creators and organization creators use the same
pipeline; the existing credit helpers select the billing account and enforce
organization allocations.

## Full assessments

1. Send authenticated `POST /api/generate-certification-assessment` with
   `{ "projectId": "...", "count": 8 }` and an `Idempotency-Key` header.
   The lesson must already be saved and owned by the caller. Counts are bounded
   to 3-20. The server reserves **2 credits** and returns
   `202 { jobId, status }`.
2. The existing background worker splits the whole transcript into bounded
   sections and analyzes every section for learning objectives and exact
   transcript quotations. It checkpoints this analysis before generating any
   questions. Calls run with concurrency **3**.
3. A deterministic question plan spreads the requested questions across the
   lesson, including the beginning and end of long lessons. The plan enforces
   the existing multiple-choice / true-false / fill-blank proportions.
4. Each question batch receives its section excerpt, assigned objectives, and
   a bounded list of existing questions. Questions require matching objective
   IDs, supporting transcript quotations, usable answer keys and explanations.
   Each analysis or question batch has at most four attempts. Completed work
   is reused after recovery.
5. Finalization checks global duplicates and the requested question count/type
   distribution. It appends the generated questions to the latest
   `projects/{projectId}.publishing.certification.questions` in a transaction,
   preserving manual questions, selected timeline question IDs, assessment
   settings and other project fields. Assessment questions have no timeline
   minimum-gap rule. Commit and credit settlement happen together; permanent
   failure releases the reservation and preserves the current assessment.

Read progress through authenticated
`GET /api/generate-certification-assessment/{jobId}` or
`GET /api/ai-generation-jobs/{jobId}`. The owner-only response includes status,
`analyzedChunks`, `totalChunks`, `generatedQuestions` and `questionCount`.
The UI polls every two seconds, remembers the request key and job ID, supports
resuming after navigation, and reloads the saved project after completion.
Pending local edits block submission/reload rather than being overwritten.

## Individual AI Write

`POST /api/generate-interaction` stays synchronous and uses its existing nearby
excerpt capped at 4,500 characters. It now reserves **1 credit** before a model
call, uses a **25-second model timeout**, and saves the validated response and
credit commit atomically before returning it. Existing cached drafts remain
free.

The editor persists a request key under an account-specific payload digest
without storing the transcript in that key record. Network retries reuse the
key. A completed request replays its stored response; an in-progress request
returns `409 GENERATION_IN_PROGRESS` with `Retry-After`. Changing the payload
while reusing a key returns `400 IDEMPOTENCY_KEY_CONFLICT`. A permanently failed
request returns `409 GENERATION_FAILED` on retry so the editor can start a new
request.

Individual requests have a two-minute lease. The existing scheduled recovery
function releases abandoned reservations after that lease expires. Failed
model calls release credits immediately when the request handler can settle
its transaction. Individual drafts still enter the editor for review; they do
not automatically modify the project.

## Firestore additions

All records remain in the server-only `aiGenerationJobs` collection:

- Jobs have `kind: interactions | assessment | individual`.
- Assessment jobs add `input.count`, `input.existingQuestions`, `analyzedChunks`,
  `generatedQuestions` and `assessmentPlan`.
- Assessment chunks add `objectives`, `analysisAttempts`, `analysisError`,
  `questions` and supporting `evidence`.
- Individual jobs add `inputHash` and the committed `result`.

Deploy the added field index exemptions in `firestore.indexes.json`. No new
browser permissions or Netlify functions are needed. See
[Firestore deployment guide](firestore-rules-and-indexes.md) and the existing
[async interaction architecture](async-interaction-generation.md).

Learner assessment delivery, attempts and grading are unchanged.
