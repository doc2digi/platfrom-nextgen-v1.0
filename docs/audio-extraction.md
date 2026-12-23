# Uploaded-video audio extraction

Validated video upload completion now creates `videoAudioJobs/{uploadId}` in the same Firestore transaction that marks the upload ready. Repeating completion does not create another job. Existing ready uploads can be queued by calling their completion endpoint again.

The Firebase Functions v2 codebase is `functions/audio-extraction`. It targets the existing **Standard, native-mode `(default)` database in `asia-south1`** and the `vidinteract.firebasestorage.app` bucket.

Both functions were deployed to `vidinteract` on 2026-10-09. A live synthetic three-second video successfully triggered extraction and produced a private MP3 with its timestamped manifest; the verification job, upload record, source object, and audio output were removed afterwards. The Netlify app/API changes still need deployment to queue jobs from real upload completion.

## Processing

`extractUploadedVideoAudio` listens for queued job writes. A transaction claims each job before work starts. The worker verifies the server-maintained upload record, exact object size, content type, bucket, path, and object generation. It does not fetch external URLs or accept source paths from the browser.

FFmpeg downloads the immutable source into temporary storage, reads its first audio track, and creates mono 16 kHz MP3 at 32 kbit/s. Ten-minute chunks retain their original timeline offsets in the output manifest. Supported source containers are MP4 and WebM. Outputs are private objects under `lesson-audio/{workspaceKey}/{uploadId}/{runId}/`; no download tokens or public ACLs are generated.

Worker settings: Node 22, 8 GiB memory, 2 CPUs, concurrency 1, zero minimum instances, and at most two extraction instances. Temporary source files can occupy up to 2 GiB of memory-backed disk. Firestore-triggered execution has a 540-second timeout; processing aborts at 490 seconds. The maximum supported media duration is four hours. Longer media fails explicitly instead of silently truncating audio. A video without an audio track fails with `NO_AUDIO_STREAM`.

Jobs progress through `queued → running → completed` or `failed`, with stages `downloading`, `extracting`, and `uploading`. `recoverVideoAudioJobs` runs every five minutes, requeues jobs after a twelve-minute lease expires, and stops after three attempts. Transient failures are eligible for retry after one minute and picked up by recovery. Duplicate Firestore events do not duplicate extraction; stale workers cannot overwrite a newer result. Temporary files and failed-attempt output prefixes are cleaned up. Completed job output includes the bucket, total bytes, duration, and each chunk's path/start/end times.

`GET /api/video-uploads/:id/audio` exposes a sanitized status to the authenticated upload owner in the current workspace. Creation and editor screens poll it while a job is active and recover status after refresh. Job records and raw audio remain inaccessible through browser Firestore/Storage SDKs under the existing default-deny rules. No rule changes or composite indexes are needed; recovery uses the single indexed `recoverAt` field.

## Deploy

```powershell
npm.cmd ci --prefix functions/audio-extraction
npm.cmd test --prefix functions/audio-extraction
npm.cmd run test:ffmpeg --prefix functions/audio-extraction
firebase.cmd deploy --only functions:audio-extraction --project vidinteract
```

The project needs billing enabled and the Cloud Functions, Cloud Build, Artifact Registry, Cloud Run, Eventarc, Pub/Sub, and Cloud Scheduler APIs. Firebase CLI enables required APIs during deployment. The runtime service account needs Firestore document access and bucket object read/create/delete; the deployment identity needs permission to deploy the functions and configure their triggers. Keep credentials out of the function source; Cloud Functions uses its attached service account.

The worker defaults to the bucket above. For a different bucket, set `VIDEO_STORAGE_BUCKET` in the function codebase's Firebase environment file and set the same bucket on the app backend. Deploy the updated app/API separately so upload completion creates the job; deploying functions alone does not update Netlify.

After deployment, run `npx tsx scripts/verify-audio-extraction.ts` with Firebase Admin credentials and FFmpeg on PATH (or `FFMPEG_PATH`). This creates a synthetic three-second video and job, checks the live Firestore trigger/private MP3 output, and removes its test records and objects.

## Scope and costs

The extraction worker makes no AI requests. The accompanying [Groq transcription pipeline](groq-transcription.md) consumes completed audio jobs, reserves monthly transcription minutes and produces timed captions. Configure its Secret Manager key and deploy the new functions to enable it.

Processing and derived audio storage incur Google Cloud charges. Existing subscription/upload limits restrict the source uploads, but derived audio bytes are not added to the source-video storage quota. At 32 kbit/s the audio is roughly 14.4 MB per hour, plus container overhead. Completed audio is retained while its source is referenced. [Deletion cleanup](video-deletion-cleanup.md) removes unused sources, derived audio and transcription records after their final project/template/publication reference is deleted. YouTube URL retrieval is outside this workflow.
