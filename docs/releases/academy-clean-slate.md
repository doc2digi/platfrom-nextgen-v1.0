# Academy clean slate

**Date:** 2026-12-22  
**Status:** Source cleanup complete; Firebase inventory and deletion deferred until an approved development project is configured.

## Decision and scope

Academy starts with an empty learning library. No legacy learning content migration is planned. Identity, profiles, organizations, memberships, authorization, subscriptions, payment records and unrelated business data are retained. The Unified Learning Runtime and reusable Python execution/tracing infrastructure remain. AI Labs is an empty catalogue. No P03 implementation is included.

## Source changes

- Removed Learning Paths, its Python curriculum, course selection/progress UI and route/API surface.
- Removed the Computer Lab app/domain and its curriculum, challenges, content APIs, groups, assignment and submission UI.
- Removed the Academy Coding Workspace product screens and Python teaching/progress APIs. Kept the shared coding editor, Monaco integration, preferences and project adapter required by VLearn.
- Removed the old AI Lab definitions, exercise catalogue, standalone CodeLab/live experiment, AI-specific explorer components/models/styles and static interactive JSON content.
- Kept AI Labs as an empty catalogue and removed the old classifier/template runtime modules while retaining the generic activity authoring runtime.
- Removed Linear Regression capsule starter content and legacy capsule AI generation for simulator selection, explorer visualizations and Python starter templates. Capsule authoring/player and generic lesson, diagram and assessment draft generation remain.
- Replaced the Academy public course catalogue with an empty state linking to Course Authoring Studio. Replaced Python curriculum navigation with a content-neutral Python workbench that executes learner code and displays traces.
- Preserved the P01 contract work and related foundation checks. No P02 Runtime Test Lab source implementation was found; only backlog acceptance text exists.

## Retained capabilities

Course Authoring Studio and player, capsule authoring and player, Python browser runtime/editor/tracing, generic learning activity runtime, VLearn, presentation foundation, account and organization management, and existing P01 contracts remain in source. VLearn's shared Coding Preferences UI/editor were retained after the application build exposed their use. No deployment or Firebase data change occurred.

## Firebase and Storage cleanup

The reusable guarded script is [scripts/academy-clean-slate.mjs](../../scripts/academy-clean-slate.mjs). It defaults to dry-run and requires explicit project, named `academy` database and Storage bucket. Its code-derived candidate inventory is: `studioAuthors/{authorUid}/courses/{courseId}` and nested course `nodes`; `academyCapsules/{capsuleId}` and nested `progress`; `academyLearningPaths`; `academyAssessmentAttempts`; `academyInteractiveAttempts`; `pythonLabDrafts`; `pythonLabPublications`; `pythonLabProfiles` and nested attempts; plus Computer Lab groups, assignments and submissions. Dependent learner records require separate approval. Storage objects are identified from candidate document references and screened against external document references. Whole database, user/profile, organization, membership, permissions, subscription and payment collections are out of scope.

No Firestore/Storage inventory, backup, deletion or post-deletion verification was run. The user directed source-only cleanup and deferred Firebase configuration. The checked-in Firebase alias points to `vidinteract`, which is not an approved target. Before any data operation, configure a development project and credentials, run the dry-run, present exact record/object scope and backup location, and obtain explicit approval.

## Dependencies

No dependency was removed because shared dependencies such as TipTap/KaTeX, React, Firebase and Monaco still have retained uses or have not completed a repository-wide usage check. React and React DOM remain aligned at 19.2.8. No package manifest or lockfile was changed for this cleanup.

## Validation

- Node.js: v24.16.0.
- `npm run build:products`: all five applications built successfully (Website, Auth, Academy, VLearn and Training). Vite reported existing large-chunk warnings in Academy, VLearn and Training. Academy was rebuilt after the last runtime cleanup edit.
- Focused tests for coding preferences, capsules, labs, Python workbench, catalogue and simulation runtime: 13 tests across 5 files passed.
- `npm run test:foundation`: passed (18 assertions).
- `npm run lint`: blocked by the existing missing `VITE_TURNSTILE_SITE_KEY` declaration in `apps/auth/EmailSignIn.tsx`; no cleanup-related TypeScript errors remain.
- Full root suite was run before the last cleanup corrections and reported 243 passed files, 3 skipped files, 6 failed files; 1,376 passed tests, 17 skipped and 4 failed. Old Academy catalogue and engine test-registration failures were corrected; remaining failures were in Training test discovery, infrastructure coding-preferences route setup and unrelated VLearn tests. The full suite was not rerun after corrections.
- The cleanup script passed `node --check`. Firestore rules tests could not start because Firebase CLI is not installed. No live Firestore/Storage operations were run.

## Review gate and remaining work

1. Review the source-only cleanup and validation results.
2. Configure an approved development Firebase project/database/bucket before running the dry-run inventory. No production or unrelated data has been touched.
3. After an exact dry-run inventory and backup plan are reviewed, request separate approval before deletion.
4. P02 remains unimplemented in this snapshot and must be handled as its own backlog gate.


## Documentation cleanup

Removed obsolete Python curriculum/teacher-authoring/mastery/revision guides, old V0.4 relocation manifests and one-off layout analysis artifacts, and the completed one-off content-manager data deletion script. Kept current browser runtime/security notes and historical release records with explicit supersession notices.
