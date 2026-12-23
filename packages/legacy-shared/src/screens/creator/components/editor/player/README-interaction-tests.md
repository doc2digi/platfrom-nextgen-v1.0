# Interaction Engine Regression Tests

Place the test beside `useInteractionEngine.ts`:

```text
src/screens/creator/components/editor/player/
├── useInteractionEngine.ts
├── useInteractionEngine.test.tsx
└── useVideoEngine.ts
```

The tests use Vitest + `@testing-library/react`'s `renderHook`.

Run:

```bash
npm test -- useInteractionEngine.test.tsx
```

or, for a typical Vitest project:

```bash
npx vitest run src/screens/creator/components/editor/player/useInteractionEngine.test.tsx
```

Covered regressions:

- timestamp crossing even when frames skip the exact marker
- seek/scrub does not trigger skipped interactions
- paused playback does not trigger interactions
- automatic runtime can be disabled for Edit mode while manual opening still works
- blocking checkpoint priority when multiple markers are crossed in one tick
- blocking checkpoint displaces transient overlays
- transient expiration uses media time
- completed interactions do not replay until rewind re-arms them
- manual reopening of completed interactions
- adaptive correct/incorrect seek behavior
- resume/complete lifecycle
- stale interaction cleanup after project mutation
