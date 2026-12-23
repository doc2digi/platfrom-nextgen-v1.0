# P03.1 — Chapter-based Interactive Studio and reusable learning journeys

The owner approved a fresh schema rather than maintaining compatibility with P03's experimental single-story/single-experiment asset. No legacy content is migrated or automatically published.

## Teacher experience

Describe topic, subject (free text), audience, objective and desired experience. Suggest a chapter sequence, edit and include/exclude/reorder chapters and choose planned visuals. Create manually or generate selected chapters progressively; successful results remain in the plan if another chapter fails. Preview each generated chapter. Open the whole journey in the editor: outline, live learning canvas, Content / Visuals / Motion / Lesson inspector. Reorder, duplicate, add/remove chapters, select visuals, edit labels and starting values, change motion presets, and add a formative check. Refine only the selected chapter with explicit review. Preview mobile/presentation, save draft, approve publication. Advanced JSON is optional. No expression builder, user script, manual state binding or teacher-authored model implementation.

```mermaid
flowchart LR
  T[Teacher topic and audience] --> Plan[Editable chapter plan]
  Plan --> Gen[Generate or create one chapter]
  Gen --> Review[Preview and review]
  Review --> Editor[Chapter editor]
  Editor --> Validate[Strict schema 2 validation]
  Validate --> Draft[Owned draft and private notes]
  Draft --> Pub[Immutable publication]
  Pub --> Ref[Exact asset ID + revision]
  Ref --> Lab[AI Labs]
  Ref --> Courses[Courses and capsules]
  Ref -. P04 .-> Presentation[Presentation Studio]
  Lab --> Host[P02 RuntimeHost]
  Courses --> Host
  Editor --> Host
  Host --> Model[Reviewed model registry]
  Host --> Visual[Reviewed visual renderers]
  Model --> Visual
  Host --> Clock[Chapter clock / SVG + Motion]
```

## Contract and boundaries

- **Contracts**: schema 2 `InteractiveDefinition` retains learning asset metadata, adds `chapters[]`, and one bounded model-state dictionary `models`. A chapter has stable ID, title, description, duration, layout, up to six `visuals`, optional formative check. A visual has registered kind, title, stable ID, entrance preset, trigger, duration and, where appropriate, process labels or a validated SVG timeline. Up to 20 chapters and 180,000 serialized characters. Reject extra fields, unknown model kinds and inconsistent model configurations. Catalog format labels remain metadata, not separate runtimes.
- **Domain**: `packages/domain/src/interactive/registry.ts` defines model IDs, labels, defaults, validation, pure state transitions, computation and visual-to-model mapping. Existing reviewed P03 numerical models remain reusable; new sentence and fruit learning models have shared state. Visuals implicitly select a compatible model by registered kind; no teacher-created wiring. One instance per model type per journey; two independent instances of the same kind are deferred. New subject support requires a reviewed model/visual pair, or generic diagram / SVG explanation. No Firebase or React dependencies.
- **Runtime**: schema 2 registration in P02 RuntimeHost. One learner-local model state and per-chapter answers; scoped commands, snapshots, restore, reset and mode restrictions. Timeline pauses at chapter boundaries, enabling deliberate experimentation; navigation directly selects any chapter. SVG story visual retains a continuous local animation (including 48-second RAG). Motion presets apply to visual entrance, chapter replay or learner interaction. Sequence additionally reveals connected diagram steps during playback. Completion is formative and local: reach the end and answer all included checks correctly. No trusted grades or per-frame network writes. Presentation live host synchronization remains P06.
- **Application**: actor authorization, scope, publication and exact pin resolution reuse P01 port.
- **Infrastructure**: fresh named Academy database collection `academyLearningJourneys/{uuid}` (schemaVersion 2 marker); child `revisions/{number}` append-only; transaction compares expected draft and revision. Private notes excluded. Explicit client deny in Academy Firestore rules; server-side authorization reused. Old `academyLearningAssets` records stay untouched and hidden; old pinned interactive schema 1 references become unavailable and must be replaced when rebuilding courses. No migration, reset or deployment performed. Bounded listing, automatic single-field indexes; no new composite indexes.
- **Academy API**: POST /api/learning-assets actions list/get/create/save/delete/publish/catalogue/view/plan/generateChapter. Planning and per-chapter generation use existing authenticated Gemini/App Check/shared rate limiting/AI protection. Strict validation of returned plan/chapter and exact requested visual kinds; teacher review before saving. AI can generate presentation content and select reviewed visuals, not new executable models. Production uses configured Gemini model. Development sandbox uses curated templates and plainly labeled local proposals, not live AI or Firebase.
- **Delivery**: AI Labs catalogue and existing course/capsule pinned asset block still use the same runtime. There is no parallel student player. Published assets require exact revision and appropriate scope. Existing published course sharing does not bypass asset authorization.

## Flagship collection

1. How an LLM Reads a Sentence: seven chapters, shared sentence input, token modes, deterministic toy vectors, computed causal attention, synthetic next-token probabilities and iterative sampling, formative check.
2. How Machines Learn: six chapters, junior fruit examples, learner labeling, nearest-centroid training on length/roundness, test predictions, label corrections and explicit retraining, formative check.
3. Tokenizer Playground: subword/word-piece/character modes, visual tokens and IDs.
4. Embedding Explorer: toy semantic 2D vectors and actual cosine similarity.
5. Inside a Transformer: continuous architecture animation and causal Q/K/V experiment.
6. Next-Token Prediction: fixed toy logits, actual softmax, temperature and sample seed.
7. Inside RAG: retained 48-second connected animation plus ranking, context budget and extractive model.
8. Build an AI Application: architecture animation and retrieval evaluation experiment.
9. Explore Rectangle Area: another subject, reviewed area model.

Teaching simulations are explicitly illustrative. Sentence hash vectors are not learned embeddings; the synthetic generation distribution does not use the computed attention output or perform actual LLM inference. Fruit training is a real tiny nearest-centroid calculation on authored numeric features, not image recognition.

## Next phase

P03.2 extensive model/visualization registry expansion with author-facing documented model controls, subject taxonomy, reusable renderer components, richer storytelling presets and reviewed datasets. P04 presentation editor follows UX acceptance; no new presentation, payment, offline host or conferencing implementation here. Approved development Firebase, rules and Gemini acceptance remain required before production release.

## P03.2 — Additive registry evolution
Schema 2 and the single P02 runtime host are unchanged. New models are pure domain functions with bounded inputs, validated state transitions and typed output shapes. Visual specs map each visual ID to a compatible model, controlled input keys and derived output. The runtime renders reactive charts, tables, process flows, diagrams and numeric metrics. Teacher-facing settings are a reviewed subset; internal training/approval state is learner-controlled. Shared model keys implicitly bind chapters and views; duplicate controls inside the same chapter are suppressed. Registry search and live previews are Studio affordances, not another runtime. Future subjects add reviewed implementations rather than arbitrary AI code.

The authoring API includes registry descriptions, limitation statements and supported starting fields in prompts. A plan may suggest bounded starting values (optional, validated), reviewed before use. Generated chapters remain constrained to the reviewed plan's ordered visual types. Server config selects Gemini (default) or OpenAI only for Interactive Studio, under existing auth, tenant and AI protection boundaries. Learner simulations remain entirely local and deterministic. No new persistence fields in published definitions; P03.1 schema 2 data remains readable. No schema 1 conversion.

See [P03.2 release](../releases/p03.2.md) and [acceptance pack](../testing/p03.2-acceptance.md).
