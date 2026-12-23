# P02 acceptance

From the repository root, using Node.js 24.16.0:

```powershell
node --version
npm ci
npm run dev -w @cogverse/academy
```

Open `http://127.0.0.1:5174/dev/runtime-lab`. For the video fixture, place the URL of an existing interactive publication on an approved VLearn development environment in `apps/academy/.env.local` as `VITE_P02_VLEARN_URL` and restart Academy. Use an `/embed/<id>` or `/demo/<id>` playback URL accessible to a learner in an iframe. The normal VLearn authentication and publication policies apply. An unconfigured video displays an error in the same host.

| Fixture | Check |
| --- | --- |
| Concept explanation | Read the Markdown and answer the course-native concept check. Reset clears the choice. |
| RAG animation | Seek to 18 seconds and check the Index chapter. Play, pause, change speed, capture, reset and restore. Seek to the same point after replay and compare the canvas. |
| Slider simulation | Change width from 2 to 5 and check area changes from 6 to 15. Restore the captured state. Switch to Host controlled and confirm the slider is disabled. |
| Python exercise | Run the default script for outputs 4, 8 and 12. Run and trace, step through the calls, edit the source, capture it, reset and restore. Compare two independent lab windows and switch fixtures while running. |
| VLearn video | Check ready, play, pause, seek, progress events, an embedded question, completion and resume position. Switch fixtures and confirm the iframe is removed. |
| MCQ assessment | Submit 12 square units. Check feedback plus one answer and one completion event. Capture, reset and restore the answer. |

Switch assets and look for one disposal event and one new load/ready sequence. Repeat at mobile, tablet and desktop widths. Inspect loading and errors by selecting the video fixture without a publication. Confirm the production build contains no lab chunk.

```powershell
npm exec -- vitest run packages/runtimes/learning/src/runtime/runtime.test.ts apps/academy/src/studio/studio.test.tsx apps/academy/src/capsules/model.test.ts apps/academy/src/python-lab/PythonLabScreen.test.tsx packages/runtimes/video/src/embed/__tests__
npm run test:foundation
npm run test:training
npm run lint
npm run build:products
```
