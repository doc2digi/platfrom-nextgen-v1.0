# Video uploads

In **Create lesson**, switch from YouTube to **Hosted video**, then choose an MP4 or WebM file. Existing hosted links remain supported. The browser reads the duration before uploading; a successful upload fills in the video URL and, if blank, the lesson title. Progress, cancellation, and retry by selecting a file again are supported. Leaving the page during an upload prompts a browser warning.

| Active plan | Maximum file | Workspace storage |
| --- | --- | --- |
| Free | Uploads unavailable | 0 |
| Creator | 250 MiB | 2 GiB |
| Academy | 1 GiB | 20 GiB |
| Organisation | 2 GiB | 100 GiB shared |

These launch defaults live in `src/domain/billing/uploads.ts`. Storage counts completed and pending uploads, does not reset each month, and is shared by organization creators. Organization admins and creators require an active workspace subscription; personal subscriptions do not cover organization uploads. Inactive, halted, or expired subscriptions resolve to Free through the existing billing entitlement service. Downgrading blocks new uploads when applicable; existing video links keep playing. Platform administrators can upload without a customer subscription, with the Organisation limits (2 GiB per file, 100 GiB total) charged to their own individual workspace. No unlimited storage is granted to platform administrators.

## Authorization

Firebase ID tokens, verified email, active account/organization, and creator role are checked by existing server authentication middleware. The API checks the persisted workspace subscription (or the authenticated platform-admin role), then reserves the exact file size in a Firestore transaction against `videoStorageUsage`. The same policy applies to limits and reservation, including the subscription recheck inside the transaction. Concurrent requests cannot overspend storage. Client-supplied plan, owner, and bucket fields are ignored.

The server issues a 30-minute V4 signed PUT URL to the private `vidinteract.firebasestorage.app` bucket. Signed headers bind the exact Content-Length, content type, and `x-goog-if-generation-match: 0`. Storage rejects oversized bodies and object overwrites. The browser sends large files directly to Storage, bypassing Express and Netlify body limits. Completion checks stored size/type and an MP4/WebM container signature before adding a download token.

Keep `storage.rules` deny-all. Firebase Admin and signed URLs provide the authorized paths; opening browser Storage write rules would bypass billing checks. `videoUploads` and `videoStorageUsage` are server-only collections covered by Firestore's default deny. No new composite indexes are needed.

Playback URLs contain a stable bearer download token. Anyone possessing that URL can fetch the raw video; these are **not private streaming or DRM**. Lesson invitations still protect the lesson UI, but do not make a copied media URL private. Do not describe uploaded media as individually learner-authenticated.

## Deployment and checks

The backend service account needs Storage object read/write/delete and signing capability. The existing Firebase Admin service-account credential can sign locally. Workload credentials need IAM `signBlob` permissions. Optional server environment variable: `VIDEO_STORAGE_BUCKET` (defaults to the bucket above).

Run `npx tsx scripts/configure-video-storage.ts` to append CORS for the app origins without removing existing rules. Override the comma-separated `VIDEO_UPLOAD_ORIGINS` for other deployment domains. CORS was configured on the live bucket during implementation.

Deploy the updated app/backend and Netlify `video-upload-recovery` scheduled function. The worker cleans up up to 50 abandoned uploads every ten minutes, and upload creation also attempts cleanup. On an Express-only host, schedule `cleanupExpiredVideoUploads()` equivalently. Pending quota is released only after the signed grant expires plus a one-minute grace period; cancelled or failed uploads may temporarily occupy quota for about 31–40 minutes. Cleanup deletes the object before releasing its reservation and is idempotent.

`npx tsx scripts/verify-video-storage.ts` creates and deletes a 12-byte temporary verification object, checking exact signed size, overwrite protection, and CORS. It does not create lesson, subscription, or quota records.

Completed files remain stored and counted even if a project is deleted, because published snapshots can still use the video. This release does not include an uploaded-media library or automatic deletion of completed assets; storage reclamation requires an administrator to check project and deployment references before deleting a completed asset and adjusting workspace usage.
