import { useState } from 'react';
import { Folder, FolderOpen, FolderPlus, Loader2, ChevronRight } from 'lucide-react';
import { learnerFolderPath, MAX_LEARNER_FOLDER_DEPTH, type LearnerFolders, type LearnerFolderAction } from '../../../../../packages/domain/src/project/learnerFolders';

export function LearnerFolderToolbar({ state, selected, onSelect, onChange, busy, loading, error, onRetry }: { state: LearnerFolders; selected: string; onSelect: (id: string) => void; onChange: (action: LearnerFolderAction) => Promise<boolean>; busy: boolean; loading: boolean; error: string; onRetry: () => void }) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'create' | 'rename' | null>(null);
  const folder = state.folders.find(item => item.id === selected);
  const path = learnerFolderPath(state.folders, selected);
  const children = state.folders.filter(item => item.parentId === folder?.id);
  const canCreate = path.length < MAX_LEARNER_FOLDER_DEPTH;
  const disabled = busy || loading;
  const close = () => { setMode(null); setName(''); };

  return <section aria-label="Organize your lessons" className="learn-folders rounded-xl border border-[#e0e5d9] bg-white/70 px-2 py-1">
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="Folder path" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
        <button type="button" disabled={disabled} aria-current={!folder ? 'location' : undefined} onClick={() => { onSelect(''); close(); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-bold text-[#405330] hover:bg-emerald-50"><FolderOpen size={15} aria-hidden="true" />All video lessons</button>
        {path.map(item => <span key={item.id} className="inline-flex min-w-0 max-w-full items-center gap-1">
          <ChevronRight size={13} aria-hidden="true" className="shrink-0 text-slate-500" />
          <button type="button" aria-current={item.id === selected ? 'location' : undefined} disabled={disabled} onClick={() => { onSelect(item.id); close(); }}
            className={`min-h-9 min-w-0 rounded-lg px-2 font-semibold [overflow-wrap:anywhere] ${item.id === selected ? 'bg-emerald-100 text-emerald-950' : 'text-[#405330] hover:bg-emerald-50'}`}>{item.name}</button>
        </span>)}
      </nav>
      {mode ? <form className="flex min-w-0 flex-wrap items-center gap-2" onSubmit={async event => {
        event.preventDefault();
        if (disabled || !name.trim()) return;
        if (await onChange(mode === 'rename' && folder ? {action: 'rename', folderId: folder.id, name} : {action: 'create', name, ...(folder ? {parentId: folder.id} : {})})) close();
      }}>
        <input autoFocus aria-label={mode === 'rename' ? 'Rename folder' : 'New folder name'} placeholder="Folder name" maxLength={60} value={name} onChange={event => setName(event.target.value)} disabled={disabled} className="min-h-9 w-36 max-w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" />
        <button type="submit" disabled={disabled || !name.trim()} className="min-h-9 rounded-lg bg-[#536740] px-3 text-xs font-bold text-white disabled:opacity-50">{mode === 'rename' ? 'Save name' : 'Create folder'}</button>
        <button type="button" disabled={busy} onClick={close} className="min-h-9 px-2 text-xs font-semibold">Cancel</button>
      </form> : <>
        {canCreate && <button type="button" disabled={disabled} onClick={() => setMode('create')} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[#405330] hover:bg-emerald-50"><FolderPlus size={15} aria-hidden="true" />{folder ? 'New subfolder' : 'New folder'}</button>}
        {folder && <>
          <button type="button" disabled={disabled} onClick={() => { setName(folder.name); setMode('rename'); }} className="min-h-9 px-2 text-sm font-semibold">Rename</button>
          <button type="button" disabled={disabled} title="Moves lessons and subfolders up one level" onClick={async () => {
            if (await onChange({action: 'delete', folderId: folder.id})) { onSelect(folder.parentId || ''); close(); }
          }} className="min-h-9 px-2 text-sm font-semibold text-rose-800">Delete folder</button>
        </>}
      </>}
      {disabled && <span role="status" className="inline-flex items-center gap-1 text-xs text-slate-600"><Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />{busy ? 'Saving folders' : 'Loading folders'}</span>}
    {children.length > 0 && <div role="group" aria-label={folder ? 'Subfolders' : 'Folders'} className="learn-folder-list flex min-w-0 flex-wrap items-center gap-1 min-[760px]:border-l min-[760px]:border-[#e0e5d9] min-[760px]:pl-2">
      {children.map(item => <button type="button" key={item.id} disabled={disabled} onClick={() => { onSelect(item.id); close(); }} className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg px-2 text-left text-sm font-semibold text-[#405330] hover:bg-emerald-50">
        <Folder size={15} className="shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
      </button>)}
    </div>}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error} <button type="button" disabled={disabled} className="underline" onClick={onRetry}>Reload folders</button></p>}
  </section>;
}
