# Browser Python runtime

Academy retains a content-neutral Python workbench. `BrowserPythonRuntime` runs Pyodide in a worker hosted by an opaque-origin sandboxed iframe. It supports execution, trace playback, stop and reset. The runtime enforces source and supplied-input size limits, applies execution timeouts, and bounds output and trace data. It does not provide a trusted grading service.

VLearn's shared Coding Workspace uses the same sandbox infrastructure for Python and isolated preview frames for web projects. Its editor and project model are retained because VLearn depends on them.
