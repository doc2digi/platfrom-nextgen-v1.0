import Editor, { loader } from '@monaco-editor/react';
import { useEffect, useState } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import 'monaco-editor/languages/definitions/python/register.js';
import 'monaco-editor/languages/definitions/html/register.js';
import 'monaco-editor/languages/definitions/css/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import type { CodeLanguage } from '../../../../packages/domain/src/coding/types';
(globalThis as any).MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });
export function MonacoCodeEditor({ language, value, onChange, fileName, modelPath, immersive = false, readOnly = false, activeLine, height }: { language: CodeLanguage; value: string; onChange: (value: string) => void; fileName?: string; modelPath?: string; immersive?: boolean; readOnly?: boolean; activeLine?: number; height?: string }) {
  const editorLanguage = fileName?.endsWith('.json') ? 'json' : fileName?.endsWith('.txt') ? 'plaintext' : language === 'nodejs' ? 'javascript' : language;
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor>();
  useEffect(() => {
    if (!editor || !activeLine || activeLine < 1 || activeLine > (editor.getModel()?.getLineCount() ?? 0)) return;
    const decorations = editor.createDecorationsCollection([{ range: new monaco.Range(activeLine, 1, activeLine, 1), options: { isWholeLine: true, className: 'pyl-editor-line' } }]);
    editor.revealLineInCenterIfOutsideViewport(activeLine);
    return () => { decorations.clear(); };
  }, [editor, activeLine]);
  return <Editor path={modelPath} height={height ?? (immersive ? 'clamp(340px, 58dvh, 760px)' : 'clamp(360px, 60vh, 640px)')} language={editorLanguage} value={value} onMount={setEditor} onChange={value => onChange(value || '')} theme={immersive ? 'vs-dark' : 'vs'} loading={<p className="p-4 text-sm">Loading code editor...</p>} options={{ readOnly, automaticLayout: true, minimap: { enabled: false }, fontSize: 14, lineNumbersMinChars: 3, scrollBeyondLastLine: false, wordWrap: 'on', tabSize: height && language === 'python' ? 4 : 2, ariaLabel: 'Code editor', accessibilitySupport: 'on' }} />;
}