# Codex handover

Read `AGENTS.md`, `docs/architecture/target.md` and `docs/pilot/backlog.md` before further changes. Use Node.js 24.16.0. The platform source migration and Academy clean-slate source cleanup are complete; do not repeat restructuring or restore retired content.

The Academy catalogue is empty. Course Authoring and capsule authoring/player remain. Python execution, editor and tracing remain content-neutral. VLearn uses the shared coding editor and project model. AI Labs is an empty catalogue; old AI explorers, Learning Paths, Python curriculum and Computer Lab product modules are removed. Use the development-only P02 Runtime Test Lab and review the P02 release report for outstanding acceptance checks.

Current source cleanup results are in `docs/releases/academy-clean-slate.md`. Older P00/P01 and V0.5 documents are historical. Firebase configuration is deferred. Do not query or modify Firestore/Storage until an approved development project is configured; then run only the reviewed dry-run inventory and present exact paths/counts and backup location before requesting deletion approval.

Preserve existing authentication, VLearn, Website, Auth and Training behavior. Do not deploy, change production data, or add features. Finish each task with changed files, commands/results, blockers and next backlog item.
