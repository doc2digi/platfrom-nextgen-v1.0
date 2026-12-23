# Content Manager retirement

**Status: historical VLearn retirement record.**

Content Manager v1 and v2 were removed from VLearn. On November 19, 2026, their Firestore collections were recursively deleted from `vidinteract/(default)` at the user's request, including Studio libraries, nested knowledge sources, backups, progress and ingestion jobs. The v1 catalog collections were already empty. Video projects, video learner activity, accounts and shared audit history were retained. Security rules and indexes remained in place.

The one-off `scripts/remove-content-manager-data.ts` command was retired after that completed cleanup. No further data operation is authorized by this historical record.

Later, Math Workspace, Math Lab, the standalone Computer Lab, Academy Learning Paths and the Python curriculum were removed from the Academy source. VLearn video authoring, publishing, playback, assignments and reporting remain. See [Academy clean slate](releases/academy-clean-slate.md) for the current Academy scope.
