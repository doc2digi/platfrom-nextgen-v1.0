# Pilot backlog - execute in order

| ID | Scope | Acceptance gate |
|---|---|---|
| P00 | Baseline verification and workspace retirement | npm install then npm ci; all five product builds; Training policy tests; lint and regression tests; remove Math Workspace, Math Lab, standalone Computer Lab and legacy Python curriculum; preserve content-neutral Python execution/editor/tracing; document retained Firestore data for dry-run review; audit dev Firebase config; no production writes |
| P01 | Foundation boundaries | Review contract package; workspace authorization and asset revision ports; tests for tenant isolation; no breaking existing schemas |
| P02 | Unified Learning Runtime | One host and six development fixture registrations. Review mode restrictions, state and disposal, plus real VLearn playback against an approved development publication. See [P02 release](../releases/p02.md). |
| P03 | Interactive Studio + Learning Assets (owner approved, implemented) | Original schema 1, now superseded by P03.1; seven initial examples; local acceptance completed. See [P03 release](../releases/p03.md). Do not restore legacy low-code designer. |
| P03.1 | Chapter-based Interactive Studio (owner approved, implemented locally) | Schema 2, topic-to-plan, per-chapter generation/review, linked model state, visual/motion settings, junior and engineering journeys, pinned publication. See [P03.1 release](../releases/p03.1.md). Dev Firebase/Gemini acceptance pending. |
| P03.2 | Model and Visualization Registry expansion (implemented locally) | 26 models, 53 visualization kinds, 22 templates, searchable preview, Gemini/OpenAI authoring selection. See [release](../releases/p03.2.md) and [acceptance pack](../testing/p03.2-acceptance.md). Live provider and development Firebase acceptance required before P04. |
| P04 | Presentation Studio | Hybrid editor, pinned assets, PPTX fidelity import, notes, responsive student view, standalone playback |
| P05 | Events and admission | QR/URL, optional/required registration, atomic capacity, guest identity, roster and recurring schedule |
| P06 | Live delivery | Host/co-host/projector/student, single presenter authority, sync, reconnect, permitted independent browsing |
| P07 | Participation | Poll/MCQ, independent simulation and Python challenge, idempotent submissions, aggregate results |
| P08 | Completion | Attendance, grading, certificates, verified linking, controlled post-session access |
| P09 | Pilot gate | 90-minute AI Engineering seminar; 500 concurrent load target, mobile, security, accessibility, recovery, regression |

Do not start a later item until its prerequisite gate is reviewed. Existing product regressions: Auth sign-in/sign-out and roles; Website pages; VLearn publish/embed/play/seek/interaction/assessment; Academy course author/edit/publish/share/player, capsule author/edit/publish/player, Python execute/trace/stop and billing; existing API and rules tests. Academy content records and dependent learner history are cleared only after per-record dry-run inventory and owner approval. P02 runtime is implemented; live VLearn dev publication acceptance remains outstanding. Complete P03.2 UX, live provider and approved development backend acceptance before P04. Training regression: direct sign-in, published catalog, admin roles, application/cohort/enrollment, submission review and portfolio; named database isolation. Preserve unrelated URLs and collection names. No new feature requests until pilot; payments/offline server deferred.
