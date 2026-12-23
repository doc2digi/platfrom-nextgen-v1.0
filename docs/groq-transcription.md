# Uploaded-video Groq transcription

Completed audio extraction automatically creates `videoTranscriptionJobs/{uploadId}`. The Firebase Functions v2 worker sends private MP3 chunks to Groq's `whisper-large-v3-turbo` transcription API, requesting `verbose_json` segment timestamps. It offsets timestamps by the chunk's start time and saves app-compatible captions to `videoTranscripts/{uploadId}`.

The new functions were deployed to `vidinteract` in `asia-south1` on 2026-10-09 with `GROQ_API_KEY` configured in Secret Manager. The Netlify app/API changes still need deployment. Live verification passed on 2026-10-09: a synthetic spoken video triggered extraction, Groq transcription, and a saved timed transcript. The temporary workspace, subscription, quota, jobs, transcript, and media objects were removed. Initial authentication failures were caused by quotes and whitespace around the secret; the stored value was corrected and the worker redeployed.

## Configuration and deployment

Run from the repository root. Enter the key only at the CLI's private prompt:

```powershell
firebase.cmd functions:secrets:set GROQ_API_KEY --project vidinteract
npm.cmd ci --prefix functions/audio-extraction
npm.cmd test --prefix functions/audio-extraction
firebase.cmd deploy --only functions:audio-extraction --project vidinteract --non-interactive --force
```

Redeploy the Netlify app/API separately to expose transcript status and controls. No Groq key is needed in Netlify or the frontend. The key is bound only to `transcribeUploadedVideoAudio` through Secret Manager. Redeploy that function after rotating the secret.

New exported functions:

- `queueUploadedVideoTranscription`: completed audio job trigger, reserves quota and queues work.
- `transcribeUploadedVideoAudio`: queued transcription trigger, one chunk per invocation, 512 MiB, concurrency one, maximum one instance, 300-second timeout.
- `recoverVideoTranscriptionJobs`: every five minutes, recovers expired leases and delayed retries.

## Allowances and recovery

Active paid subscriptions receive fixed UTC calendar-month allowances: Creator 120 minutes, Academy 600 minutes, Organisation 3,000 minutes shared across the organization. Free and expired subscriptions cannot start transcription. These allowances are independent of AI generation credits and source storage limits. They are currently code defaults in `TRANSCRIPTION_MINUTES`, not editable billing-plan fields.

A transaction reserves the entire video duration, rounded up to a second, before any provider call. Duplicate queue requests reuse the same job and reservation. Jobs exceeding the allowance are blocked, with a creator-visible message. After upgrading or a new month, use ?Check allowance again? to reevaluate a blocked job.

A twelve-minute lease fences concurrent and stale workers. Each chunk has up to three attempts; successful chunk results are checkpointed in the job's `chunks` subcollection. Interrupted final assembly reuses the saved last chunk. Rate limits honor `Retry-After` (one minute to 24 hours); retry dispatch is provided by the recovery scheduler. Authentication and invalid-input errors fail permanently. Errors stored or logged contain safe codes, not provider bodies, audio, transcripts, or credentials.

There is no provider-level exactly-once guarantee: if Groq processes a request but its response or checkpoint is lost, retrying can incur another provider charge. Reserved quota is not refunded on failure because processing may already have occurred. Administrators can reset a failed job's status to `queued`, attempts to zero, nextAttemptAt to zero and recoverAt to the current epoch milliseconds after addressing its error; retain chunk checkpoints and the original reservation.

## App access

`GET /api/video-uploads/:id/audio` includes sanitized transcription status and chunk progress. `GET /api/video-uploads/:id/transcript` returns captions to the authenticated upload owner in the same current workspace. `POST /api/video-uploads/:id/transcription` idempotently queues existing completed audio or reevaluates a blocked job. It cannot bypass allowances or retry an already failed job.

The creation screen displays progress; the lesson editor and AI setup screen offer ?Use generated transcript?. Existing captions are preserved, including captions imported while transcription was running. Creators can still import captions manually. Empty speech results are identified explicitly.

The job, usage and transcript collections are server-only under existing default-deny Firestore rules. Audio objects remain private under default-deny Storage rules. The worker accepts no arbitrary URLs or client-selected paths. A ten-minute audio chunk is capped at 5 MiB, below Groq's documented 25 MB free-tier upload limit. Transcription is an external processing step: uploaded audio is sent to Groq.

Completed audio, chunk checkpoints and transcripts are retained while referenced. [Deletion cleanup](video-deletion-cleanup.md) removes them with an unused uploaded video after its final project/template/publication reference is deleted. This pipeline handles uploaded videos; it does not download YouTube audio.

Official provider references: https://console.groq.com/docs/speech-to-text and https://console.groq.com/docs/errors.

## Live verification

On Windows, run `npx.cmd tsx scripts/verify-groq-transcription.ts` with Firebase Admin credentials and FFmpeg on PATH (or `FFMPEG_PATH`). It synthesizes a short spoken clip using Windows System.Speech, uploads it, creates a unique temporary paid verification workspace and extraction job, waits for the deployed extraction and transcription triggers, and checks the resulting timed captions. Its `finally` block fences its jobs and removes its source, audio, jobs, transcript, subscription and quota records. This makes a small real Groq request and incurs normal provider/cloud usage.
