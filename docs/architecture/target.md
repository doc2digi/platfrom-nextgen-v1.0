# Target architecture - pilot baseline (V1.1)

The approved PDF is the detailed design reference. This Markdown is the compact working contract for coding agents. Foundation is a migration candidate, not an implementation of all these features. The 2026-12-22 Academy clean-slate decision supersedes migration assumptions about retaining Academy learning content: legacy content is not migrated and data deletion remains approval-gated.

## Product
Academy retains Course Authoring Studio/player, Learning Capsule authoring/player and a Python execution/editor/tracing workbench, but starts with an empty content library. Existing courses, capsules, AI Labs content, Python curriculum, assessments, interactive templates and content-only assets are not migrated. AI Labs is a learner-facing published catalogue with no independent renderer. All interactive assets use the Unified Learning Runtime. The legacy Interactive Studio implementation was removed in V0.5. Owner-approved P03.1 replaces the experimental P03 schema with teacher-first chapter journeys and reviewed Model/Visualization Registry foundations. No legacy content is migrated or automatically published. VLearn remains a separate product and embeds versioned interactive videos. PowerPoint `.pptx` import prioritizes slide fidelity (rendered backgrounds plus native overlays); full native editing/animations deferred.

```mermaid
flowchart TD
  C[Course Authoring] --> A[Versioned asset library]
  IF[Interactive Studio: chapter journeys] --> A
  P[Presentation Studio] --> A
  V[VLearn published video] --> A
  L[Python Lab exercise] --> A
  PPT[PPTX import] --> A
  A --> R[Capability-based learning runtime]
  R --> Course[Courses and capsules]
  R --> Live[Live session]
  R --> Lab[Empty AI Labs catalogue]
  Live --> Host[Host and co-host]
  Live --> Projector[Projector]
  Live --> Student[Mobile student]
```

## Boundaries
[P02 Unified Learning Runtime](unified-learning-runtime.md) defines the delivery contract and adapter registry over pinned P01 revisions.

Domain (pure rules) -> application use cases -> ports implemented by infrastructure; UI calls application. New shared contracts live in packages/contracts. Existing cross-product UI/providers are in packages/legacy-shared; application-specific screens remain in apps. Introduce adapters incrementally. Firebase Auth, Firestore, Storage and proposed RTDB live transport; exact deployment decisions require validation. Existing app authentication behavior is preserved until reviewed. Future local SQLite/filesystem/WebSocket adapters use same contracts; internet required for pilot, automatic reconnect and cache. No production deployment by default.

## Asset and delivery rules
Assets: owner/workspace, private/institution/platform sharing, draft and immutable published revision, schema version, capabilities and dependency manifest. Decks pin revisions. Desktop 16:9 and responsive student layout. Host notes and hidden answers private. Runtime modes preview, standalone, host, follow-host, independent and review. Animation: one master clock, persistent world, logical chapters, stable IDs, declarative validated JSON, deterministic seek. Simulation: restricted computations and isolated student state. VLearn: use existing embed bridge with origin/source validation and session authorization; YouTube rules and offline limitations. Python: browser execution for formative feedback, trusted isolated grading for certificate-bearing assessments, independent sandbox and resource limits. PPTX conversion isolated, validate uploads, retain original and rendered slides.

## Event flow
```mermaid
flowchart LR
  Draft --> Publish --> Register --> Admit --> Live --> Complete --> Report
  Publish --> Admit
  Live --> Activity --> Live
  Report --> Certificate
```
Events separate from presentations and actual sessions. Registration required/optional/disabled; QR and URL, code and configurable fields, atomic seat reservation/admission, 500 concurrent target, no duplicate seats on reconnect. Physical or online with external meeting tools. Institution workspaces, memberships, host/co-host and single presenter control, recurring classes and batch rosters. Host chooses browsing, experiment unlock, post-session access. Attendance, assessments, certificates and verified guest account linking. Minimize school student data, consent/retention policies. Server-authoritative revisioned session state, timestamps for local playback, reconnect snapshot, idempotent responses, aggregate results without shared write hotspots.

## Pilot exclusions
No new product features beyond approved scope. Math Workspace, Math Lab, Computer Lab and legacy Interactive Studio are removed from the Academy pilot. The Academy learning content library starts empty; no content or content-specific student history migrates. Retain Python execution as a content-neutral workbench and reusable runtime infrastructure. P03.1 Interactive Studio supports flexible chapter journeys through one JSON-driven runtime. The P03 experimental schema is not supported; old records are preserved but not exposed. Payments for new events, full offline deployment, native conferencing, full PPT editing and microservices deferred. Existing billing behavior retained. 500 participants is a test target, not a proven capacity.

## Decisions
See approved PDF and docs/architecture/decisions.md. This foundation does not change existing database schema or implement live features.

## V0.3 Training integration
Training (Industry Lab) is retained as a fifth product, not part of the live-learning runtime. Its independent auth flow, training-specific roles and named Firestore database remain intact. Existing functionality is in regression scope; new Training development is deferred. See [V0.3 release](../releases/v0.3.md).
