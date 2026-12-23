# Unified Learning Runtime

P02 adds a delivery layer over P01's pinned revisions. The same host can mount an asset in author preview, independent learning, a host controlled view, an independent experiment, or review. The Academy development lab is the first consumer.

## Boundaries

| Layer | Responsibility |
| --- | --- |
| `packages/contracts/learningRuntime.ts` | Framework independent asset envelope, commands, modes, events and snapshots |
| `packages/runtimes/learning/src/runtime/registry.ts` | Schema and capability lookup, per-instance lifecycle and local operation restrictions |
| `models.ts` and `pythonDriver.ts` | Animation clock, registered simulation, practice scoring and Python execution coordination |
| `RuntimeHost.tsx` | React presentation, capability controls, error handling, snapshot controls and disposal |
| `adapters.tsx` and `videoAdapter.tsx` | Existing course renderer, animation renderer, browser sandbox and VLearn bridge integration |
| `apps/academy/src/runtime-lab` | Development fixtures and inspector |

The host consumes a loaded asset. Applications resolve a pinned revision through P01's authorized repository port and project it using `learningAssetFromRevision`. Runtime storage and transport can be supplied by the delivery application. Snapshots are local JSON and belong to a specific asset ID, revision, schema and adapter. The application owns any persistence and access policy.

```mermaid
flowchart LR
    A[Load pinned revision] --> B[Validate envelope and adapter schema]
    B --> C[Create and initialize driver]
    C --> D[Ready and render]
    D --> E[Commands, state and events]
    E --> D
    B --> F[Error feedback]
    C --> F
    D --> G[Dispose on swap or unmount]
    F --> G
```

## Envelope example

```json
{
  "assetId": "example-area",
  "kind": "simulation",
  "schemaVersion": "1",
  "revision": 1,
  "title": "Rectangle area",
  "description": "Change width with height fixed at 3.",
  "content": { "component": "rectangle-area", "initial": 2 },
  "runtimeConfig": {},
  "requiredCapabilities": ["parameter", "restore"],
  "resources": []
}
```

`resources` holds pinned asset references. Optional `completion: { "kind": "adapter-completed" }` describes completion reported by the adapter. The registry checks compatibility and delegates payload checks to the registered version. Runtime configuration is reserved for adapter-specific options.

## Adapter behavior

- Course pages use the existing Academy `StudentPage` renderer, including Markdown, images, layouts and supported course activities. Reset remounts its local controls. Existing nested widget state and events remain owned by the course renderer.
- Animation V2.1 uses the existing validator and visuals, an elapsed-time clock and a single SVG canvas. The RAG fixture keeps one scene with chapter markers. Restoring a snapshot returns to a paused position and speed.
- Simulation selects a registered component. Rectangle area validates integer width and computes area with a fixed height of 3. Adding a model requires reviewed code.
- Python mounts an independent sandbox per instance. It captures source text and exposes output, errors and existing trace playback. Reset, restore and disposal cancel in-flight work. Browser execution supports practice.
- VLearn embeds a configured development publication through the existing source, origin and channel checked bridge. The embedded player owns interactions, authentication and evidence. P02 restores the requested position through seek under existing player limits. Native playback start and pause lack protocol events, so those events describe host controls. Player progress and completion come from the bridge.
- The MCQ is formative. Client feedback and completion describe the practice attempt. Trusted grading belongs to the existing server path.

## Extending the registry

Register a unique asset kind and schema version with an adapter ID, capabilities, a payload validator and a factory. Return one driver and one view per instance. Implement operations only for capabilities you advertise. Validate restored and command data, cancel outstanding work on disposal, and use the notification callback for events and state updates. The host can render the new type through the registry.

Host controlled mode rejects local mutations and pauses or cancels active work where applicable. Review permits playback controls for playback adapters and disables learner input. These are local UI and command restrictions. Later sessions must enforce presenter authority on the server and deliver authorized state over a transport outside this layer.
