import { useState } from 'react';
import { exportPageJson, importPageJson, pagePrompt } from './pageJson';
import type { Course, CourseNode } from '../../../../packages/domain/src/course/courseModel';

export function PageJsonPanel({ course, page, change, close }: {
  course: Course; page: CourseNode; change: (page: CourseNode) => void; close: () => void;
}) {
  const [mode, setMode] = useState<'export' | 'prompt' | 'import'>('export');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<CourseNode>();
  const active = mode === 'export' ? JSON.stringify(exportPageJson(page), null, 2)
    : mode === 'prompt' ? pagePrompt(page, { board: course.board, grade: course.grade, subject: course.subject, language: course.language })
      : source;
  const labels = { export: 'Page JSON', prompt: 'AI prompt', import: 'Import JSON' } as const;
  return <section className="cv-page-json studio-form" aria-label="Page JSON tools">
    <header><h2>Page JSON</h2><button type="button" onClick={close}>Close</button></header>
    <div className="studio-actions" aria-label="JSON tools">{(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
      <button type="button" key={key} aria-pressed={mode === key} onClick={() => { setMode(key); setStatus(''); setError(''); setPreview(undefined); }}>{labels[key]}</button>)}</div>
    <label>{labels[mode]}<textarea spellCheck={false} rows={12} value={active} readOnly={mode !== 'import'}
      onChange={event => { setSource(event.target.value); setError(''); setPreview(undefined); }}/></label>
    {mode === 'import' ? <div className="studio-actions">
      <button type="button" disabled={!source.trim()} onClick={() => {
        try { setPreview(importPageJson(source, page)); setError(''); }
        catch (failure) { setError((failure as Error).message); setPreview(undefined); }
      }}>Check JSON</button>
      {preview && <><span>{preview.title || 'Untitled page'} · {preview.blocks.length} blocks</span>
        <button type="button" onClick={() => {
          if (page.blocks.length && !window.confirm('Replace the content of this page with the imported JSON?')) return;
          try { change(importPageJson(source, page)); close(); }
          catch (failure) { setError((failure as Error).message); }
        }}>Apply to this page</button></>}
    </div> : <div className="studio-actions"><button type="button" onClick={() => {
      if (!navigator.clipboard) { setStatus('Select the text above and copy it.'); return; }
      void navigator.clipboard.writeText(active).then(() => setStatus('Copied.')).catch(() => setStatus('Select the text above and copy it.'));
    }}>{mode === 'prompt' ? 'Copy AI prompt' : 'Copy page JSON'}</button></div>}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}
