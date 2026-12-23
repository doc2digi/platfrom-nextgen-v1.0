# Startup optimization — 13 October 2026

The router now loads screens on demand. Landing/sign-in no longer load editor,
analytics, publishing or player screens through the router. LMS launch parsing
is a small separate module, so detecting a launch does not import the player.
A route error boundary offers a reload when a page fails to download/render.

Dashboard and project cards now use `/api/project-library`: an authenticated,
owner-scoped summary endpoint with parallel project/template queries and
private, no-store responses. Summaries contain metadata, checkpoint/chapter/
note counts and the existing authoring-progress calculation. Full lesson
documents are fetched only when opened, duplicated, used as a template, moved
between folders or inspected in analytics detail.

Summaries are separate types/state and never enter the save queue. Full-document
reads are deduplicated within an account; switching accounts discards the cache
and rejects late results. Existing offline-save/conflict handling remains on
full documents. Failed library and lesson loads have retry controls.

## Build comparison

| Main application entry file | Before | After |
| --- | ---: | ---: |
| Minified | 1,194.21 KB | 304.23 KB |
| Gzip | 330.02 KB | 90.14 KB |

These are Vite build output sizes for the entry file only. Shared React,
Firebase and UI chunks also load on startup. The reduction is about 75% for
the minified entry; it is not a measured page-load improvement. Monaco remains
a large lazy-loaded editor chunk.

## Compatibility and limits

- Deploy the browser and API function together; the dashboard requires the new
  summary endpoint. No new database index, schema migration or rules change is
  required for these startup changes.
- Legacy documents do not store scalar counts. The server still reads their
  content arrays to calculate accurate counts/progress; it excludes unrelated
  publishing data and does not transfer the arrays to the browser. Maintaining
  count fields is a separate database optimization.
- The summary catalog is not paginated. Existing list/search behavior remains;
  pagination and broader API follow-ups are tracked in `api-performance-audit.md`.
- Production smoke tests use the compiled browser build with stubbed public
  configuration/demo APIs. Live identity providers, email delivery, payment
  settlement and production latency still require deployed testing.

## Validation

49 focused unit tests passed across nine files, covering summary authorization,
payload exclusions, library retries, in-flight read sharing, account changes,
full-content preservation for copies/folder changes/templates, onboarding
routing, creation, editor layout, dashboard/cards and LMS playback.

TypeScript and diff checks passed. All 11 existing browser workflows passed.
The production build passed. Two production smoke tests verify landing/sign-in do
not request editor/analytics chunks and production ignores the development
authentication fixture:

```powershell
npm.cmd run build
npx.cmd playwright test --config=playwright.production.config.ts
```

After deployment, compare fresh and warm login/dashboard loads with
`?traceLoad=1`. Also check direct editor links, template preview/use, duplication,
folder changes, publishing, invitation opening and learner playback.
