# Project memory

Read `docs/AUTHENTICATION.md` before changing sign-in, session handling, account
hydration, or authentication deployment. It records the current mechanism and
the November 30, 2026 Academy redirect-helper incident. Preserve unrelated work
already present in this working tree.


# CogverseAI engineering instructions

## Mission and scope
Deliver the agreed pilot, not a new product. Read docs/architecture/target.md and docs/pilot/backlog.md before editing. No additional features without explicit owner approval. Keep the legacy production repository untouched. Preserve Academy, VLearn, Website, Auth and Training behavior, existing data and URLs. Do not infer that an absent feature from a later conversation exists in this snapshot.

## Academy clean-slate decision (2026-12-22)
Academy is restarting its learning content library with no legacy content migration. Remove old Academy courses, AI Labs content, capsules, Python curriculum, Computer Lab curriculum, assessments, interactive templates, generated seeds and content-only assets after the approved Firebase cleanup gate. Preserve identity, profiles, organizations, memberships, authorization, subscriptions and payment data. Keep Course Authoring Studio/player, capsule authoring/player, Python execution/editor/tracing, Unified Learning Runtime, shared asset management, VLearn and presentation runtime. AI Labs is a published catalogue with no separate renderer. Interactive assets use the Unified Learning Runtime. Owner-approved P03.1 supersedes the experimental P03 asset format with schema 2 chapter journeys, teacher-reviewed AI planning/generation and model/visualization registries. Start fresh: do not restore schema 1 or the legacy low-code designer. Curated starter examples are not automatically published. P02 adds a development-only Runtime Test Lab. Use the P02 release report for its acceptance status.

## Architecture
- Training is a separate product workspace with direct Firebase sign-in, named `training` database, server-only API and local roles. Do not merge its auth or data with Academy/VLearn, or add Training features before pilot. Use the separate firebase.training.json only with an explicitly approved project.
- Modular monolith; feature/domain boundaries before infrastructure. New domain logic is pure TypeScript, with no React, Firebase, DOM or network dependencies. Application use cases depend on ports; adapters implement them. Use packages/contracts for new shared asset/runtime/session contracts. Existing packages/legacy-shared retains cross-product UI/providers until tested extraction. Do not introduce parallel renderers or duplicate authentication.
- Course Authoring and Presentation Studio remain in scope. The legacy Interactive Studio was removed in V0.5. P03.1 uses chapter-based journeys on one validated JSON runtime; model state and bindings are owned by reviewed code, not teacher-authored expressions. Keep AI Labs as a catalogue and preserve course-native learning activities, shared runtime components, animation engine V2.1 and presentation runtime foundation. Published revisions are immutable and pinned in decks. Keep private grading keys, notes and PII out of public payloads.
- Multi-tenant authorization must be server-enforced, deny by default. Separate global identity and workspace membership. Guest access is session-scoped; account linking requires verification. Host/co-host commands are authorized and revisioned; one presenter authority. Atomic admission/reservations, idempotent submissions. No per-frame network writes.
- Use validated declarative JSON; no arbitrary AI-generated JS or eval. Deterministic animation clock, persistent canvas with chapters; independent learner state. Python sandbox is untrusted for grading. Offline portability via ports; do not implement offline server or payments before pilot.

## Workflow and cost discipline
- Read only relevant files and the task's acceptance criteria. Do not re-audit the whole repository each turn. Keep changes small, one backlog item per branch. Avoid broad formatting, dependency upgrades, speculative abstractions and unnecessary rewrites.
- First establish a baseline using npm ci, builds, lint and existing tests. Record pre-existing failures separately. Never claim tests passed unless run. Add targeted tests for changed logic; preserve existing tests. Do not delete code based only on lack of static imports (routes, dynamic imports, functions, scripts, assets and CSS can be indirect).
- Never run reset, migration, payment, deployment or production data commands without explicit approval. No secrets in source, logs or commits. Use a separate development project; verify Firebase rules and indexes before any live pilot. Do not weaken rules to fix tests.
- End each task with changed files, commands/results, blockers, migration/config implications and next backlog item. Update docs only when decisions or behavior change. Ask before breaking public contracts.

P03.2 extends the reviewed registry additively; retain schema 2 and existing IDs. New subject simulations must be pure, deterministic, bounded and accompanied by computation tests and honest teaching limitations. Keep server-only Interactive Studio provider configuration and shared AI protection; never generate executable model code or teacher-authored bindings. Complete the P03.2 acceptance pack before P04.

Use Node.js 24.16.0 exactly. Latest platform-main source takes precedence over prior snapshots. Read docs/AUTHENTICATION.md before auth changes.
