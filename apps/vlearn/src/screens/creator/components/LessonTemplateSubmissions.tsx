import { useEffect, useState } from 'react';
import { canManageLessonTemplate, type LessonTemplateActor } from '../../../../../../packages/domain/src/project/lessonTemplateAccess';
import { lessonTemplateRequest } from '../../../../../../packages/infrastructure/src/client/projectService';

type Submission = { id: string; title: string; status: 'submitted' | 'approved' | 'published'; lesson?: Record<string, unknown> };

export function LessonTemplateSubmissions({ actor, projects, onPublish }: {
  actor: LessonTemplateActor; projects: { id: string; title: string }[]; onPublish: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [items, setItems] = useState<Submission[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const organization = actor.role.startsWith('organization_');
  const canReview = canManageLessonTemplate(actor, { visibility: organization ? 'organization' : 'platform', orgId: actor.orgId });

  async function load() {
    const result = await lessonTemplateRequest<{ submissions: Submission[] }>('submissions');
    setItems(result.submissions);
  }
  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to process the lesson example.'); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (open) void run(load);
  }, [open]);

  return <details className="rounded-xl border bg-[var(--bg-surface-alt)] p-3" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-bold">Lesson example submissions</summary>
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      void run(async () => {
        await lessonTemplateRequest('submissions', { projectId });
        setProjectId('');
        await load();
      });
    }}>
      <label className="grid gap-1 text-sm">Source lesson
        <select className="max-w-full rounded border bg-[var(--bg-surface-alt)] p-2" value={projectId} onChange={event => setProjectId(event.target.value)} disabled={busy}>
          <option value="">Choose one of your lessons</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}
        </select>
      </label>
      <button className="rounded border px-3 py-2 text-sm font-bold" type="submit" disabled={!projectId || busy}>Submit example</button>
    </form>
    <p className="mt-2 text-sm">{organization ? 'Submissions stay within your organization.' : 'Submissions go to the platform review queue.'}</p>
    {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
    {busy && <p role="status" className="mt-2 text-sm">Updating submissions…</p>}
    <ul className="mt-3 grid gap-2">
      {items.map(item => <li key={item.id} className="rounded border p-2 text-sm">
        <strong>{item.title}</strong> <span className="capitalize">{item.status}</span>
        {canReview && item.lesson && <details className="mt-2">
          <summary className="cursor-pointer">Review lesson snapshot</summary>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify(item.lesson, null, 2)}</pre>
        </details>}
        {canReview && item.status !== 'published' && <button className="mt-2 rounded border px-3 py-2 font-bold" type="button" disabled={busy}
          onClick={() => void run(async () => {
            const action = item.status === 'submitted' ? 'approve' : 'publish';
            await lessonTemplateRequest('submissions/' + encodeURIComponent(item.id) + '/' + action, {});
            if (action === 'publish') onPublish();
            await load();
          })}>{item.status === 'submitted' ? 'Approve example' : 'Publish example'}</button>}
      </li>)}
    </ul>
  </details>;
}
