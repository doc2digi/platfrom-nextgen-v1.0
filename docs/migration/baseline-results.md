# P00 baseline and retirement results

Date: 2026-12-22. Runtime: Node.js 24.16.0. Firestore rules ran only against the local `demo-vlearn-rules` emulator. No live Firestore or Storage commands were run.

## Dependency and workspace baseline

- `npm install` completed and regenerated `package-lock.json` without peer bypasses. `npm ci` then completed from the lockfile.
- React and React DOM resolve to 19.2.8 across the monorepo. React type packages resolve to 19.3.x, compatible with React 19. `react-konva` is pinned at 19.2.0 because the floating 19.3.2 release requires React 19.3.0. Tiptap resolves consistently to 3.35.3 and KaTeX to 0.18.10.
- `npm ls react react-dom @types/react @types/react-dom react-konva @tiptap/core katex jquery mathquill --depth=2` showed one React/React DOM version and no jQuery or MathQuill. Tiptap and KaTeX remain in use by Academy and the learning runtime.
- npm reported 15 audit vulnerabilities (1 low, 8 moderate, 6 high) and existing deprecation warnings for `node-domexception` and `uuid@9`.

## Validation

| Command | Result |
|---|---|
| `npm ci` | Pass; 888 packages installed, 917 audited |
| `npm run build:products` | Pass after final route cleanup: Website, Auth, Academy, VLearn and Training |
| `npm run test:foundation` | Pass: 8 assertions |
| `npm run test:training` | Pass: 14 tests |
| `npm run test:rules` | Pass: 17 tests against the local Firestore emulator (`demo-vlearn-rules`) |
| `npm run lint` | Fails on five existing TypeScript issues listed below |
| `npm test` (full suite, before final API-prefix cleanup) | 243 files passed, 5 failed, 3 skipped; 1,391 tests passed, 3 failed, 17 skipped |
| focused Coding Workspace, welcome and navigation tests | Pass after the retirement changes; the full suite also confirms these cases pass |
| focused coding API and Coding Workspace tests after removing standalone work and curriculum endpoints | Pass: 12 tests |
| `node --check scripts/cleanup-retired-labs-dry-run.mjs` | Pass |

`npm run lint` reports: an impossible `number`/`slider` comparison in `apps/academy/src/interactive/InteractiveBlock.tsx`; unsafe result/error union access in `apps/academy/src/interactive/MCPExplorer.tsx`; and missing `VITE_AI_GATEWAY_URL` / `VITE_TURNSTILE_SITE_KEY` declarations in Academy/Auth environment types. These are outside this retirement and dependency fix.

The full suite's three failed tests are the two `AssessmentOptIn` visibility assertions and the `InviteRedeemScreen` account-switch callback assertion. Three additional files fail as Vitest suites because they are Node `node:test` files (`apps/training/src/policy.test.ts`, `apps/academy/src/interactive/engine.test.ts`) or because the mock for `codingPreferencesRoutes.test.ts` does not provide `app.get`. The direct Training policy command passes all 14 tests. The latest focused API and Coding Workspace run passed all 12 tests after removal of standalone work and curriculum endpoints.

## Later clean-slate status

This P00 result is a historical baseline. It predates the Academy clean-slate source removal and must not be used as a current source or data inventory. In particular, its statements that Python Code Lab curriculum, course selection, group/assignment handlers and `computerLab*` data remain describe the earlier snapshot.

The later source cleanup removed Learning Paths, Python curriculum and teaching/progress APIs, and Computer Lab application modules. It retained the browser Python runtime/editor/tracing and VLearn's shared Coding Workspace/editor/preferences. Firebase cleanup was deferred as requested; no database inventory or deletion was run as part of the clean-slate pass.

See [Academy clean slate](../releases/academy-clean-slate.md) for current source scope and validation. P02 remains absent in this snapshot.
