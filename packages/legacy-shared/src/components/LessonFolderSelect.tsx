import { learnerFolderPath, type LearnerFolder } from '../../../domain/src/project/learnerFolders';
import { ChevronDown, Folder, FolderPlus, Loader2 } from 'lucide-react';

export function LessonFolderSelect({ folders, value = '', onChange, label = 'Lesson folder', disabled = false, busy = false, className = '' }: {
  folders: LearnerFolder[];
  value?: string;
  onChange: (folderId: string) => void;
  label?: string;
  disabled?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const choices = folders.map(folder => ({id: folder.id, name: learnerFolderPath(folders, folder.id).map(item => item.name).join(' / ')}));
  const name = choices.find(folder => folder.id === value)?.name;
  const Icon = name ? Folder : FolderPlus;
  return <label title={name ? `Move lesson · ${name}` : 'Organize this lesson in a folder'} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} className={`group relative flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-xl border border-[#dce3d6] bg-white px-2.5 py-1.5 text-[#536740] transition focus-within:border-[#819773] focus-within:ring-2 focus-within:ring-[#819773]/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 ${disabled ? 'opacity-60' : 'hover:border-[#a6b89a] hover:bg-[#f7f9f3] dark:hover:bg-white/10'} ${className}`}>
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#edf2e7] text-[#657e50] dark:bg-white/10 dark:text-emerald-300"><Icon size={15} strokeWidth={1.8} /></span>
    <span aria-hidden="true" className={`min-w-0 flex-1 truncate font-sans text-xs ${name ? 'font-semibold' : 'font-medium text-[#7b8872] dark:text-slate-400'}`}>{name || 'Add to folder'}</span>
    {busy ? <Loader2 aria-hidden="true" size={14} className="shrink-0 animate-spin" /> : <ChevronDown aria-hidden="true" size={14} className="shrink-0 text-[#839078] transition group-hover:text-[#536740]" />}
    <select aria-label={label} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-wait">
      <option value="">No folder</option>
      {choices.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
    </select>
  </label>;
}
