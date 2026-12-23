# Animation Lab V2
Standalone React + Motion + SVG POC. Node 20+ recommended.

```sh
npm install
npm run dev
npm run build
```

Select RAG or self-attention, play, seek, change speed, or import JSON. Export saves the currently loaded animation. Copy the generation prompt to an external AI assistant; no API key or backend required. Legacy V1 samples remain supported.

## Schema
Root: title, scenes. Each scene has title, description, duration (seconds), elements, actions. See rag-v2.json and attention-v2.json for complete examples. Existing V1 primitives and transform actions remain supported. High-level elements use x/y as top-left, w/h as size, fill as accent, text as label, labels as string array, values as numeric array (-1 to 1), start and effectDuration as local effect timing. DataFlow uses absolute x2/y2 endpoints. VectorSpace positions are schematic; values of 1 mark selected nodes. AttentionMatrix values are row-major. Use a 640x360 canvas. Keep labels short and allow space for text. Effects are deterministic at a given timeline time; DataFlow and NeuralNetwork have continuous motion. Use actions to move/fade/scale any component. Scene transitions are cuts. No arbitrary JS in JSON.

V2 is an animation engine, not a dynamic simulation engine: values are authored, not calculated by a live model. Interactive parameter bindings and computations are deferred. Core schema and samples tested with TypeScript and Node; full browser build requires npm dependencies and was not verified in the creation environment.

## V2.1 continuous storytelling
The default sample is `rag-continuous.json`: a single 48-second scene with 8 chapter markers, persistent architecture, timed reveals and movement, particles, vector search highlights, prompt assembly and streaming text. Open the JSON editor to import/export. Existing V1/V2 samples remain available. Chapters are optional root metadata, sorted by absolute seconds starting at zero. The sample uses illustrative embeddings, predefined matches and a scripted answer; no live inference or dynamic retrieval controls. Core validation and timeline state tested; browser/build not verified.
