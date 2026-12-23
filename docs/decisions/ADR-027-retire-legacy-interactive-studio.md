# ADR-027: Retire the legacy Interactive Studio

- Status: Accepted
- Date: 2026-12-22
- Scope: CogverseAI Platform Next V0.5

## Decision

Remove the existing Interactive Studio authoring application, generic low-code designer, action and expression builders, Studio-only template/library APIs, and Studio-specific data. Do not preserve those features in a hidden or backup code path.

The future Studio is limited to Visual Story, Interactive Simulation and Interactive Story. Each format will use one validated JSON-driven runtime. This ADR does not authorize implementing that replacement.

## Retained boundaries

Course Authoring Studio, Course Player, Learning Capsules, AI Labs catalogue, VLearn, Training, Python Code Lab, shared course activity playback, Animation Engine V2.1, shared learning runtime contracts, presentation runtime, authentication and shared asset infrastructure remain. Existing course-native interactive definitions continue to render through the shared runtime. Course and capsule blocks that reference a published legacy library item must be identified and safely replaced before the library records are deleted.

Keep `academyInteractiveAttempts`: it stores graded attempts for course-native activity blocks. Remove only the Studio library, governed template records and library-specific attempt records, subject to a reviewed dry-run and backup. No unrelated course, capsule, account, asset or attempt record may be deleted.

## Consequences

The legacy authoring URL and APIs stop working. The existing JSON runtime remains available for course-native activities and the AI Labs catalogue. Cloud data deletion is a separate gated operation: use an explicitly selected development project and Academy database, export the exact candidate documents and affected course/capsule documents, verify references and Storage paths, then request review before execution.
