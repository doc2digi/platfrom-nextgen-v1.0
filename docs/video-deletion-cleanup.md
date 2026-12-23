# Uploaded-video deletion cleanup

Deleting an authoring project, a project template or a published deployment queues cleanup of its former uploaded-video source. Replacing the video URL also queues the old source. Existing browser project deletion and server publication/platform deletion flows need no API changes: Firestore triggers observe these writes directly.

The four functions are part of the `audio-extraction` codebase in `asia-south1`: `cleanupDeletedProjectVideo`, `cleanupDeletedTemplateVideo`, `cleanupDeletedPublicationVideo`, and `recoverDeletedVideoCleanup`.

## Reference protection and timing

Cleanup checks projects, templates and all published deployments (including archived versions) for the same managed Storage object. Token/query-string differences are recognized. It retains a video while any of those records references it. A subsequent deletion event prompts another check; retained candidates also receive a daily fallback check. This preserves independently published lessons when their source project is removed.

With no remaining references, a transaction marks the upload `deleting` and fences extraction/transcription jobs with `VIDEO_DELETED`. Processing workers cannot commit after losing ownership. Cleanup waits at least twelve minutes so existing Cloud Functions invocations finish, and also waits until the signed upload grant expires plus one minute. New uploads preserve `writeGrantExpiresAt`; older uploads use their completion timestamp plus thirty minutes as a conservative bound.

The scheduler runs every five minutes. Normally unused media is removed about 15?20 minutes after deletion; very recent uploads can take about 35?40 minutes while their upload grant expires. Files and quota are intentionally retained during this delay. Remaining references are checked again before physical deletion. Creating new lessons from a video already being deleted is unsupported; copy the lesson before deleting its final reference.

## Cleanup and accounting

Cleanup removes:

- The original `lesson-videos/{workspaceKey}/{uploadId}` object.
- Every extracted attempt/chunk below `lesson-audio/{workspaceKey}/{uploadId}/`.
- The audio job, transcription job and its entire chunk subcollection.
- The generated transcript and upload record.

A final transaction decrements source storage usage exactly once, after object and derivative deletion succeeds. Transcription usage is kept because provider processing has already occurred. A small `videoCleanupJobs/{uploadId}` tombstone records completion, with no source URLs, captions or credentials. The collection is server-only under existing default-deny rules.

Partial failures retry automatically, with a five-minute to one-hour delay. Job leases permit recovery after interrupted invocations. Media referenced by another lesson is retained. External URLs and YouTube sources are ignored; the worker validates the expected bucket, upload ID, workspace and exact source path before deletion.

This feature processes future deletion/source-change events. It does not sweep pre-existing orphan uploads or ready uploads that were never attached to a project. Existing expired pending-upload cleanup remains separate.

## Verification

`npm.cmd test --prefix functions/audio-extraction` includes tests for shared references, worker fencing, signed grant expiry, partial failures, storage refunds and repeated events. `npx.cmd tsx scripts/verify-video-cleanup.ts` verifies the deployed deletion trigger and real scheduled cleanup using uniquely named synthetic source/audio/documents. It advances only its isolated fixture's grace-period timestamps, since no media worker or signed URL was issued for that fixture. It removes its test objects and records afterwards. The live check needs Firebase Admin credentials and a signed-in Firebase CLI account with scheduler-run permission on Windows.
