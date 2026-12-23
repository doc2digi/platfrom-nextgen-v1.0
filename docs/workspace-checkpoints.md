# Coding checkpoints

Creators choose **Code** under **Practice a skill** in the manual checkpoint editor. Configure the timestamp/title and starting work; learners use the workspace in the existing interaction panel, outside the YouTube player area. Coding checkpoints retain compatibility with existing `codeSnippet`/`codeLanguage` data.

## Data and completion

- Coding interaction: existing `type: "code"`, expanded `codeLanguage` (python/html/css/javascript/nodejs), starter `codeSnippet`, optional versioned `CodingWorkspaceDocument` containing separate files for each language.
- Submit practice passes the versioned code document in the existing completion response's `workspace` field. Existing attempt-evidence persistence keeps this response; practice uses the same required-interaction completion contract.
- Newly saved coding practice is ungraded. Checks/runtime output are feedback, not server-authoritative correctness. Existing legacy coding scoring metadata remains compatible.
- Standalone learner navigation: `/app/code`. Unsaved standalone work is kept in memory. Persistence is owned by the embedding context.

## Execution

Monaco is lazy-loaded and bundled locally using the [Monaco React wrapper](https://github.com/suren-atoyan/monaco-react), adapted to this project's Vite setup. A locally bundled editor worker and explicit language registrations provide syntax-aware editing without loading Monaco from a CDN.

JavaScript runs in a worker created by an opaque-origin `sandbox="allow-scripts"` iframe, never through application-context evaluation. Python uses the pinned Pyodide 0.29.3 runtime, moved to an isolated worker/frame so loops do not block the lesson UI. Run/Stop and timeouts discard the execution frame; output is bounded. Python requires downloading runtime assets from jsDelivr on each fresh run. Browser files have no implicit application credentials or storage access. This is practice execution, not a grading security boundary.

HTML/CSS previews combine the workspace's HTML, CSS and JavaScript inside an opaque-origin iframe. Its CSP blocks network connections; scripts are intentionally permitted for learner web practice. Web previews are explicit, not automatically executed while typing.

Node.js uses a real hosted [StackBlitz SDK](https://developer.stackblitz.com/platform/api/javascript-sdk) Node project; it does not pretend browser JavaScript is Node. **Run on StackBlitz** sends the selected code to that service and starts `node index.js`. It requires internet access and a supported browser. If learners edit in the hosted editor, **Sync Node edits** copies `index.js` back to Monaco before submission. Stop/edit removes the hosted frame. No untrusted code executes on the application server and no host-wide isolation headers are changed.

Structured responses use existing authorized learner session/attempt storage. No new Firestore collections, indexes or rules are required.

## Interactive Python console

Python prints output as it runs. When `input()` is called, the Output / Preview area displays the program's prompt and a focused console input. Press Enter to send a line; the same worker resumes with variables, random state and loops intact. Responses are echoed in the output. There is no prefilled standard-input box and the program is not replayed after each answer.

The runtime uses Pyodide 0.29.3 and [run_sync](https://pyodide.org/en/0.29.3/usage/api/python-api/ffi.html#pyodide.ffi.run_sync) to suspend Python on a JavaScript promise. Interactive input requires browser WebAssembly JSPI support (current Chrome/Edge). Unsupported browsers show a helpful message when a program requests input; noninteractive Python still works. Standard `input()` is adapted; other direct stream APIs such as `sys.stdin.read()` are not adapted to the live console yet.

Execution timeouts pause while waiting for a learner response and restart after submission. Stop or editing the code discards the worker and pending prompt. Input length, streamed output and final output are bounded. Messages must match the runtime iframe, run nonce and pending request ID. No cross-origin isolation headers, application-server execution or AI calls are introduced.
