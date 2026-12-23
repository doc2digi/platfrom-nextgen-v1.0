import { useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import type { LessonResource, LessonSectionSummary, LessonStudyMaterials } from '../../../../../../../packages/domain/src/project/types';
import { parseLessonTime, safeResourceUrl, validLessonRange } from '../../../../../../../packages/domain/src/project/studyMaterials';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';

interface Props {
  mode: 'summaries' | 'resources';
  projectId?: string;
  materials?: LessonStudyMaterials;
  duration: number;
  currentTime: number;
  onChange: (materials: LessonStudyMaterials) => void;
  onSeek: (seconds: number) => void;
}

const inputClass = 'mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400';
export function StudyMaterialsWorkspace({ mode, materials = {}, duration, currentTime, onChange, onSeek }: Props) {
  const summaries = mode === 'summaries';
  const items: Array<LessonSectionSummary | LessonResource> = summaries ? materials.sectionSummaries ?? [] : materials.resources ?? [];
  const [draft, setDraft] = useState({ id: '', title: '', start: '', end: '', text: '', url: '' });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const begin = (item?: LessonSectionSummary | LessonResource) => {
    setDraft({ id: item?.id ?? '', title: item?.title ?? '', start: formatTime(item?.startTime ?? Math.min(currentTime, duration)), end: formatTime(item?.endTime ?? Math.min(duration, currentTime + 60)), text: item ? 'summary' in item ? item.summary : item.description ?? '' : '', url: item && 'url' in item ? item.url : '' });
    setError(''); setEditing(true);
  };
  const update = (next: Array<LessonSectionSummary | LessonResource>) => {
    onChange(summaries ? { ...materials, sectionSummaries: next as LessonSectionSummary[] } : { ...materials, resources: next as LessonResource[] });
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const startTime = parseLessonTime(draft.start), endTime = parseLessonTime(draft.end);
    if (!draft.title.trim()) { setError('Add a title.'); return; }
    if (!validLessonRange(startTime, endTime, duration)) { setError('Use a start and end time within the video, with the end after the start (for example, 01:00 to 02:30).'); return; }
    if (summaries && !draft.text.trim()) { setError('Write a summary for this section.'); return; }
    const url = safeResourceUrl(draft.url);
    if (!summaries && !url) { setError('Enter a valid http:// or https:// link without credentials.'); return; }
    if (!draft.id && items.length >= 250) { setError('A lesson can contain up to 250 entries in this tab.'); return; }
    const base = { id: draft.id || crypto.randomUUID(), title: draft.title.trim(), startTime: startTime!, endTime: endTime! };
    const item: LessonSectionSummary | LessonResource = summaries ? { ...base, summary: draft.text.trim(), source: 'creator' } : { ...base, kind: 'link', url: url!, description: draft.text.trim() };
    update([...items.filter(existing => existing.id !== item.id), item].sort((a, b) => a.startTime - b.startTime));
    setEditing(false); setError('');
  };
  return <section aria-label={summaries ? 'Section summaries editor' : 'Extra resources editor'} className="space-y-4">
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><p className="text-sm leading-relaxed text-slate-600">{summaries ? 'Help learners review each section with a short summary and its video time range.' : 'Add readings, examples, references, or practice activities for a video section. External links are supported today; file attachments can be added in a future update.'}</p><button type="button" onClick={() => begin()} disabled={editing} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#fc7303] px-4 text-sm font-bold text-white disabled:opacity-50"><Plus size={16} />{summaries ? 'Add section summary' : 'Add resource'}</button></div>
    {summaries && <div className="space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
      <label className="block text-xs font-bold text-slate-600">Lesson summary<textarea rows={4} maxLength={5000} value={materials.lessonSummary ?? ''} onChange={event => onChange({ ...materials, lessonSummary: event.target.value, lessonSummarySource: 'creator' })} placeholder="A concise overview of the whole lesson" className={inputClass} /></label>
      {error && !editing && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>}
    {editing && <form onSubmit={save} className="space-y-4 rounded-2xl border border-orange-200 bg-orange-50/30 p-4">
      <h3 className="font-bold text-slate-900">{draft.id ? 'Edit' : 'New'} {summaries ? 'section summary' : 'resource'}</h3>
      <label className="block text-xs font-bold text-slate-600">Title<input autoFocus maxLength={300} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} className={inputClass} /></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs font-bold text-slate-600">Start time<input placeholder="00:00" value={draft.start} onChange={event => setDraft({ ...draft, start: event.target.value })} className={inputClass} /></label><label className="text-xs font-bold text-slate-600">End time<input placeholder="01:00" value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })} className={inputClass} /></label></div>
      {!summaries && <label className="block text-xs font-bold text-slate-600">External link<input type="text" inputMode="url" placeholder="https://..." maxLength={4096} value={draft.url} onChange={event => setDraft({ ...draft, url: event.target.value })} className={inputClass} /></label>}
      <label className="block text-xs font-bold text-slate-600">{summaries ? 'Section summary' : 'Description (optional)'}<textarea rows={5} maxLength={summaries ? 5000 : 2000} value={draft.text} onChange={event => setDraft({ ...draft, text: event.target.value })} className={inputClass} /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2"><button type="submit" className="min-h-11 rounded-xl bg-[#16766a] px-4 text-sm font-bold text-white">Save {summaries ? 'summary' : 'resource'}</button><button type="button" onClick={() => setEditing(false)} className="min-h-11 rounded-xl px-4 text-sm font-bold text-slate-600">Cancel</button></div>
    </form>}
    {!items.length && !editing && <p className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">{summaries ? 'No section summaries yet.' : 'No extra resources yet.'}</p>}
    {[...items].sort((a, b) => a.startTime - b.startTime).map(item => <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4"><button type="button" onClick={() => onSeek(item.startTime)} className="rounded-md bg-emerald-50 px-2 py-1 font-mono text-xs font-bold text-emerald-800" aria-label={`Jump to ${item.title}`}>{formatTime(item.startTime)} - {formatTime(item.endTime)}</button><h3 className="mt-3 break-words text-sm font-bold text-slate-900">{item.title}</h3>{'source' in item && item.source && <p className="mt-1 text-xs text-slate-400">{item.source === 'ai' ? 'AI-generated · Review before publishing' : 'Creator-written'}</p>}<p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">{'summary' in item ? item.summary : item.description}</p>{'url' in item && safeResourceUrl(item.url) && <a href={safeResourceUrl(item.url)!} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-2 break-all text-xs text-[#16766a]"><ExternalLink size={13} />{item.url}</a>}<div className="mt-3 flex gap-2">{!('kind' in item && item.kind === 'file') && <button type="button" onClick={() => begin(item)} aria-label={`Edit ${item.title}`} className="flex min-h-11 items-center gap-2 rounded-xl bg-slate-50 px-3 text-xs font-bold text-slate-600"><Pencil size={13} />Edit</button>}<button type="button" onClick={() => update(items.filter(existing => existing.id !== item.id))} aria-label={`Delete ${item.title}`} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-bold text-red-600"><Trash2 size={13} />Delete</button></div></article>)}
  </section>;
}
