# P03 acceptance

## Local, no-account workflow

1. Install Node.js **24.16.0**. At repository root run `npm ci`.
2. Run `npm exec -w @cogverse/academy -- vite --host 127.0.0.1 --port 5174`.
3. Open **http://127.0.0.1:5174/dev/interactive-studio** (development-only; in-memory state clears when the page reloads).
4. Open each of seven templates. Inspect chapters, play/pause, replay, seek and speed. Try tokenizer text, query selection, causal row, temperature sampling, RAG top-k/evidence budget and evaluation.
5. In editor change Teaching and Content fields; change initial values; see the same runtime update. Preview mobile and presentation. Save, review and publish. Reopen in My assets. Sandbox drafts are not synced to any cloud.
6. Create a Mathematics simulation using Rectangle Area; edit the starting width/height. Advanced JSON supports validated import/export. No AI key needed.
7. The authenticated path is `/app/interactive-studio`. Use only an explicitly approved development Firebase project. Configure existing Academy service and AI environment without putting credentials in source.

## Commands

```sh
node --version
npm ci
npm run lint
npm run test:foundation
npm run test:training
npm run build:products
npx vitest run packages/domain/src/interactive/interactive.test.ts packages/application/src/interactive/assets.test.ts packages/infrastructure/src/server/interactive/firestoreAssets.test.ts packages/runtimes/learning/src/runtime/interactive/interactiveDriver.test.ts packages/runtimes/learning/src/runtime/runtime.test.ts apps/academy/src/labs/AILabs.test.tsx
```

## Approved development backend acceptance (pending)

- Use two different institutions; test creator, learner, platform admin, suspended and unauthorized identities. Verify list, exact revision fetch, edit, publish, stale save, stale publish, direct client Firestore denial, no teacher notes in learner payload.
- Generate with configured Gemini; validate proposal, accept/reject and refine. Confirm malformed output fails safely and no draft is saved implicitly.
- Publish institution and platform assets, check AI Labs, insert a shared published revision in a course, verify another eligible learner can see it, and confirm prohibited accounts cannot. Publish v2 and confirm an existing v1 course block still renders v1. Private revisions cannot be selected from the course picker.
- Run emulator security rules and approved dev live tests before deployment. No production changes in this release.
