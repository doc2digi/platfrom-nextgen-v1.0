# ⚡ Async Interaction Generation

> **Purpose:** Generate timeline-aware AI interactions asynchronously while remaining reliable, retryable, credit-safe, and compatible with the existing Netlify Functions + Firestore architecture.

---

## 🏗️ Architecture Overview

```text
┌────────────────────┐
│   React Frontend   │
│                    │
│  POST /generate    │
│  Poll job status   │
└─────────┬──────────┘
          │
          │ 202 { jobId, status }
          ▼
┌─────────────────────────────┐
│     Express API Function    │
│       Netlify Function      │
│                             │
│ • Authenticate              │
│ • Validate project          │
│ • Reserve credits           │
│ • Create generation job     │
│ • Trigger background worker │
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│     Background Worker       │
│     Netlify Function        │
│                             │
│ • Load job                  │
│ • Build lesson map          │
│ • Create timeline chunks    │
│ • Generate chunks           │
│ • Retry failures            │
│ • Persist progress          │
│ • Finalize results           │
└────────────┬────────────────┘
             │
       ┌─────┴─────┐
       ▼           ▼
┌────────────┐  ┌────────────┐
│ Firestore  │  │  Gemini AI │
│            │  │            │
│ Jobs       │  │ Analysis   │
│ Chunks     │  │ Generation │
│ Projects   │  │ Validation │
│ Credits    │  │            │
└────────────┘  └────────────┘
```

---

# 1. 🔌 API Contract

## `POST /api/generate-interactions`

Requires:

- A persisted, owner-accessible `projectId`
- A timed transcript
- Lesson duration
- Selected interaction types
- An `Idempotency-Key` header

The idempotency key allows the client to safely retry submission **without reserving credits twice**.

### Response

```http
HTTP/1.1 202 Accepted
```

```json
{
  "jobId": "abc123",
  "status": "queued"
}
```

---

## `GET /api/generate-interactions/:jobId`

Requires the submitting user's authentication token.

The endpoint returns only job information accessible to the authenticated user.

---

## Caption Fallback

If captions are absent, the existing **YouTube transcript helper** is used before credit reservation.

> 🔒 **Security**
>
> Job and chunk documents are server-only. No browser write permissions are added for generation jobs or chunks.

---

# 2. 🗄️ Firestore Data Model

## Generation Job

```text
aiGenerationJobs/{sha256(user, project, idempotencyKey)}
```

| Field | Description |
|---|---|
| `uid` | Submitting user |
| `projectId` | Source project |
| `status` | Current job state |
| `input` | Bounded transcript + generation settings |
| `createdAt` | Creation timestamp |
| `updatedAt` | Last update timestamp |
| `completedChunks` | Number of completed chunks |
| `totalChunks` | Total timeline chunks |
| `timelineMap` | Caption-based lesson map |
| `lease` | Worker ownership information |
| `leaseUntil` | Worker lease expiration |
| `attempts` | Job attempts |
| `error` | Terminal error, if any |
| `reservation` | Credit reservation state |

### Credit Reservation

```json
{
  "account": "personal",
  "cost": 12,
  "status": "reserved",
  "monthlyCost": 12,
  "monthlyExpiresAt": "..."
}
```

---

## Timeline Chunks

```text
aiGenerationJobs/{jobId}/chunks/{zero-padded-index}
```

Each chunk contains:

| Field | Description |
|---|---|
| `start` | Chunk start time |
| `end` | Chunk end time |
| `transcript` | Local transcript excerpt |
| `status` | Chunk state |
| `attempts` | Generation attempts |
| `interactions` | Generated interactions |
| `bookmarks` | Generated bookmarks |

### Deterministic Output

Completed output IDs are deterministic, allowing recovery and retries without unnecessarily regenerating completed chunks.

---

# 3. 🧠 Timeline-Aware Context Strategy

The lesson map is built from the **caption timeline**, preserving the complete lesson rather than truncating the transcript to an arbitrary global character limit.

### Chunking Rules

Each section contains:

- **Maximum:** 7,000 text characters
- **Approximate duration:** 4 minutes
- Oversized caption sections are split further.

```text
Full Caption Timeline
        │
        ▼
┌───────────────────┐
│ Lesson Map        │
│                   │
│ Section 1         │
│ Section 2         │
│ Section 3         │
│ ...               │
└─────────┬─────────┘
          │
          ▼
   Timeline Chunks
```

---

## Gemini Context

Each Gemini call receives only:

1. The chunk's transcript excerpt
2. Relevant neighboring lesson-map entries
3. Required generation settings
4. Relevant existing checkpoints/interactions

The **entire transcript is never sent to every Gemini request**.

This keeps the AI context smaller while preserving timeline awareness.

---

# 4. ⚙️ Background Generation Workflow

```text
        ┌───────────────┐
        │ 1. Load Job   │
        │ & Prepare     │
        └───────┬───────┘
                ▼
        ┌─────────────────┐
        │ 2. Create       │
        │ Timeline Chunks │
        └───────┬─────────┘
                ▼
        ┌─────────────────┐
        │ 3. Generate     │
        │ Chunks in       │
        │ Parallel        │
        └───────┬─────────┘
                ▼
        ┌─────────────────┐
        │ 4. Persist      │
        │ Progress        │
        └───────┬─────────┘
                ▼
        ┌─────────────────┐
        │ 5. Finalize     │
        │ & Validate      │
        └───────┬─────────┘
                ▼
        ┌─────────────────┐
        │ 6. Complete Job │
        └─────────────────┘
```

---

## Step 1 — Load & Prepare

The worker:

- Loads the generation job.
- Loads the authoritative project.
- Loads the transcript.
- Loads generation configuration.
- Builds the caption-based lesson map.
- Identifies interaction opportunities.

---

## Step 2 — Create Timeline Chunks

The lesson is divided by time/section.

Each chunk stores its own transcript and metadata in Firestore.

```text
Lesson
│
├── Chunk 000
│   00:00 → 04:00
│
├── Chunk 001
│   04:00 → 08:00
│
├── Chunk 002
│   08:00 → 12:00
│
└── ...
```

---

## Step 3 — Generate Chunks in Parallel

Three Gemini calls run concurrently.

```text
Concurrency = 3
```

Each call:

1. Loads its local context.
2. Calls Gemini.
3. Uses structured output.
4. Validates the response.
5. Normalizes generated interactions.
6. Persists the completed chunk.

### Retry Policy

Each chunk receives up to **4 attempts**.

Provider timeout:

```text
90 seconds
```

Completed chunks are skipped during recovery.

> **Important:** Never regenerate successfully completed chunks simply because another chunk failed.

---

# 5. 💾 Progress Persistence & Recovery

After each successful chunk:

```text
Chunk completed
      │
      ├── Save chunk output
      ├── Increment completedChunks
      └── Update job progress
```

This means a worker failure does not require the entire generation process to restart.

---

## ⏱️ Worker Time Budget

The background worker yields after approximately:

```text
8 minutes
```

A scheduled function runs every:

```text
5 minutes
```

and re-dispatches:

- Queued jobs
- Expired jobs
- Jobs requiring recovery

---

## 🔐 Job Lease

Each worker obtains a fenced job lease lasting:

```text
12 minutes
```

The lease prevents concurrent workers from processing the same job simultaneously.

```text
Worker A ──────── owns lease ────────┐
                                     │
                                     ▼
                               Generation Job
                                     ▲
                                     │
Worker B ─────── blocked ────────────┘
```

If the lease expires, another worker can safely recover the job.

---

# 6. 💳 Credit Lifecycle

Credit handling follows a transactional lifecycle:

```text
        ┌──────────────────┐
        │ 1. Reserve       │
        │ Credits          │
        └────────┬─────────┘
                 ▼
        ┌──────────────────┐
        │ 2. Generate      │
        │ Interactions     │
        └────────┬─────────┘
                 ▼
        ┌──────────────────┐
        │ 3. Commit Charge │
        │ on Success       │
        └──────────────────┘
```

### Permanent Failure

```text
Generation permanently fails
          │
          ▼
Release reservation
          │
          ▼
No charge
```

### Credit Rules

- Retries do **not** double-charge.
- Permanent errors release reserved credits.
- Expired reserved monthly credits are **not converted into purchased credits**.
- Reservation commit/release is transactional.
- Project merge and terminal job status participate in the same transaction.

---

# 7. 🔄 Finalization

After all chunks are successfully generated:

```text
All Chunks
    │
    ▼
Combine Results
    │
    ▼
Sort by Timestamp
    │
    ▼
Deduplicate
    │
    ▼
Validate Interaction Types
    │
    ▼
Validate Timestamps
    │
    ▼
Validate Prediction Reveals
    │
    ▼
Enforce 8-second Spacing
    │
    ▼
Merge into Project
```

Final validation enforces:

- Supported interaction types
- Valid timestamps
- Prediction reveal rules
- Minimum **8-second spacing**
- Deduplication
- Global timeline ordering
- Compatibility with existing checkpoints

---

# 8. 📝 Safe Project Merge

The final merge changes only:

- `interactions`
- `bookmarks`
- `updatedTimestamp`

Existing remote edits are retained.

```text
Current Project
      │
      ├── Existing user edits ───────► PRESERVED
      │
      ├── Interactions ───────────────► UPDATED
      │
      ├── Bookmarks ──────────────────► UPDATED
      │
      └── updatedTimestamp ───────────► UPDATED
```

The frontend does **not** overwrite the project using a stale client snapshot.

---

# 9. 🌐 Deployment Architecture

The implementation uses the existing:

```text
Netlify Functions Runtime
```

No Netlify Async Workloads extension is required.

### Required Environment Variables

```text
AI_GENERATION_WORKER_SECRET
GEMINI_API_KEY
Firebase Admin credentials
```

`AI_GENERATION_WORKER_SECRET` is recommended.

If unavailable, the implementation falls back to:

```text
GEMINI_API_KEY
```

---

## Worker Invocation Origin

The invocation origin is supplied by:

```text
URL
```

or:

```text
DEPLOY_PRIME_URL
```

It can be overridden using:

```text
AI_GENERATION_WORKER_ORIGIN
```

---

## 🔐 Background Endpoint Security

The background endpoint accepts only a **job-bound HMAC**.

This prevents arbitrary external callers from invoking generation workers.

---

# 10. 🧪 Local vs Production Execution

### Local Express

The same worker implementation can execute in-process.

```text
Local Express
     │
     ▼
Same Generation Worker
```

### Netlify Deployment

Durable recovery scheduling is provided by Netlify.

```text
Netlify
   │
   ├── Background worker
   │
   └── Scheduled recovery
```

This keeps local development aligned with production behavior.

---

# 11. 🗑️ Firestore Retention

Configure Firestore TTL/retention for completed generation jobs separately according to the application's retention policy.

Finished jobs should not accumulate indefinitely.

---

# 12. 🔎 Firestore Indexes

Deploy the checked-in:

```text
firestore.indexes.json
```

including its payload index exemptions as part of the normal Firebase configuration deployment.

---

# 13. 🖥️ Frontend Workflow

The frontend polls authorized job status every:

```text
2 seconds
```

The current `jobId` is stored locally so generation can resume after navigation or reload.

```text
POST generation
      │
      ▼
Receive jobId
      │
      ▼
Store jobId locally
      │
      ▼
Poll every 2 seconds
      │
      ├── queued
      ├── analyzing
      ├── generating
      ├── finalizing
      └── completed
             │
             ▼
      Reload server project
```

---

## Frontend Safety

Before generation or project reload:

> **Pending local saves must be flushed/blocked from being overwritten.**

After completion, the frontend reloads the authoritative server project rather than writing a stale client snapshot back to Firestore.

---

# 14. 📊 Job State Model

```text
                    ┌─────────────┐
                    │   queued    │
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │  preparing  │
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │  analyzing  │
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │ generating  │
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │ finalizing  │
                    └──────┬──────┘
                           ▼
                    ┌─────────────┐
                    │  completed  │
                    └─────────────┘

                           │
                           ▼
                     ┌──────────┐
                     │  failed  │
                     └──────────┘
```

---

# 15. 🎯 Design Goals

| Goal | Implementation |
|---|---|
| Long-running generation | Background worker |
| Large AI context | Timeline-aware chunking |
| Full lesson coverage | Caption-based lesson map |
| Provider failures | Per-chunk retries |
| Worker failures | Durable job recovery |
| Duplicate workers | 12-minute fenced lease |
| Duplicate submissions | Idempotency key |
| Double charging | Transactional reservation |
| Partial progress loss | Persisted chunks |
| Stale frontend state | Server-authoritative reload |
| Concurrent project edits | Safe transactional merge |
| Timeline quality | Global final validation |
| Scalability | Bounded concurrency |
| Security | Auth + owner checks + HMAC |
| Data growth | Firestore TTL/retention |

---

# 🚀 Result

The generation system becomes a **durable asynchronous pipeline** instead of one long-running API request.

```text
        API Request
             │
             ▼
       Quick 202 Response
             │
             ▼
       Durable Job
             │
             ▼
      Timeline Analysis
             │
             ▼
    Parallel AI Generation
             │
             ▼
    Incremental Persistence
             │
             ▼
       Final Validation
             │
             ▼
       Safe Project Merge
             │
             ▼
       Credit Commit
             │
             ▼
        Job Complete
```

### Core outcome

> **Large lessons can generate dozens of timeline-aware interactions without requiring the browser to hold a long-running request open, while preserving retryability, credit safety, project consistency, and the existing application architecture.**