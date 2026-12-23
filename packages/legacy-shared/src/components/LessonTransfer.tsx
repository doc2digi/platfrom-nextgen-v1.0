import { useState } from 'react';
import { auth } from '../../../infrastructure/src/client/firebase';
import { useAuth } from '../app/providers/AuthProvider';

async function transfer(path: string, body?: unknown) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to transfer lessons.');
  const response = await fetch(`/api/lesson-transfer/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to transfer lesson.');
  return data;
}

export function LessonTransfer({ projectId, published = false, onImported }: { projectId?: string; published?: boolean; onImported?: () => void }) {
  const { accountAccess } = useAuth();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  if (!['platform_admin', 'organization_admin', 'organization_creator', 'individual_creator'].includes(accountAccess?.role)) return null;
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to transfer lesson.'); }
    finally { setBusy(false); }
  };
  return <span className="inline-flex flex-wrap items-center gap-2 text-sm">
    {projectId ? <button type="button" disabled={busy} className="rounded-xl border px-3 py-2 font-bold" onClick={() => void run(async () => {
      const data = await transfer(`export/${encodeURIComponent(projectId)}${published ? '?source=published' : ''}`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'lesson.vlearn.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    })}>{busy ? 'Exporting…' : 'Export lesson'}</button> : <label className="rounded-xl border px-3 py-2 font-bold">
      {busy ? 'Importing…' : 'Import lesson'}<input aria-label="Import lesson" type="file" accept=".json,application/json" disabled={busy} className="sr-only" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
        void run(async () => { if (file.size > 1_000_000) throw new Error('Lesson file must be smaller than 1 MB.'); await transfer('import', JSON.parse(await file.text())); setMessage('Lesson imported as a new editable copy.'); onImported?.(); });
      }} />
    </label>}
    {message && <span role="status">{message}</span>}
  </span>;
}
