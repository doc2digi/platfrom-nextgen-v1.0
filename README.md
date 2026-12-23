# CogverseAI Platform Next V0.4

Node.js 24.16.0. Run `npm ci`, then `npm run build:products` in a safe local environment. Read AGENTS.md and docs/CODEX-HANDOVER.md. No production deployment until P00 passes.

# Production Publish / Deployment Workflow

SCORM tracking and native Canvas/Moodle LTI setup are documented in
[LMS integration](docs/LMS_INTEGRATION.md).

This source overlay completes the hosted publication flow:

1. Author clicks **Publish** from the project workspace.
2. A normalized `PublishedVideoManifest` is built.
3. An immutable deployment is stored server-side in Firestore.
4. The deployment is available at `/embed/:deploymentId`.
5. Moodle / Docebo / TalentLMS / Absorb / Cornerstone presets download a real SCORM 1.2 package pointing to that immutable hosted runtime.
6. LifterLMS / Canvas beta / generic web presets generate iframe publishing.
7. Google Classroom beta generates a stable published lesson link.
8. The embedded runtime reports progress, score, completion, resume state, and supported interaction events through the versioned postMessage bridge. The SCORM wrapper owns LMS API communication.

## Apply

Copy the files in this archive over the same paths in the repository. New folders should be added as-is.

## Server prerequisite

The deployment API uses Firebase Admin Firestore. The server environment must already have valid Application Default Credentials / `GOOGLE_APPLICATION_CREDENTIALS`, which the existing Firebase Admin authentication setup also expects.

Collection used:

`publishedVideoDeployments`

No browser Firestore rule is required for deployment reads because public runtime access goes through the Express API and Firebase Admin. Author create/list/archive endpoints verify a Firebase ID token.

## Important behavior

Published deployments are immutable. Republishing creates a new deployment id. This prevents a previously imported LMS package from silently changing when an author edits a project later.

Archiving a deployment intentionally causes future `/embed/:deploymentId` launches to stop working.

## Platform presets in this release

- Moodle: SCORM 1.2
- Docebo: SCORM 1.2
- TalentLMS: SCORM 1.2
- Absorb LMS: SCORM 1.2
- Cornerstone: SCORM 1.2
- LifterLMS: hosted iframe
- Canvas: hosted iframe or a manually registered LTI 1.3 resource link with AGS grade sync
- Google Classroom: stable share link beta (Classroom Add-on/API is the next native connector)
- Custom LMS / website: hosted iframe

## Verification

Run existing unit tests plus:

`npx vitest run src/domain/publishing src/integrations`

Then run your Playwright player suite. For deployment API testing, run the real Express server (`npm run dev`) so `/api/deployments` is available.

## P03 — Interactive Studio

See [P03 release](docs/releases/p03.md), [architecture](docs/architecture/interactive-studio.md), and [acceptance](docs/testing/p03-acceptance.md). With Node 24.16.0 and `npm ci`, run `npm exec -w @cogverse/academy -- vite --host 127.0.0.1 --port 5174` and open `http://127.0.0.1:5174/dev/interactive-studio` for a local-only preview with no Firebase writes. For signed-in staff, use `/app/interactive-studio` with the configured Academy API.
