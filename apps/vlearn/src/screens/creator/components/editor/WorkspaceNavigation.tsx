import { useEffect, useRef } from 'react';
import { Sparkles, Bot, Bookmark, Captions, FileText, GraduationCap, LayoutList, Link2, BookOpen, Settings2 } from 'lucide-react';

export type WorkspaceSection = 'generate' | 'questions' | 'assessment' | 'ai' | 'notes' | 'captions' | 'chapters' | 'summaries' | 'resources';
interface Props {
  active: WorkspaceSection;
  sections: Array<{ id: WorkspaceSection; label: string; count: number }>;
  onSelect: (section: WorkspaceSection) => void;
  settingsOpen: boolean;
  onSettings: () => void;
}
const icons = { generate: Sparkles, questions: LayoutList, assessment: GraduationCap, ai: Bot, notes: FileText, captions: Captions, chapters: Bookmark, summaries: BookOpen, resources: Link2 };

export function WorkspaceNavigation({ active, sections, onSelect, settingsOpen, onSettings }: Props) {
  const navigationRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const selected = navigationRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const navigation = navigationRef.current;
    if (!selected || !navigation) return;
    // Scroll only the tab strip, preserving the editor's page position.
    if (selected.offsetLeft < navigation.scrollLeft) navigation.scrollLeft = selected.offsetLeft;
    else if (selected.offsetLeft + selected.offsetWidth > navigation.scrollLeft + navigation.clientWidth) {
      navigation.scrollLeft = selected.offsetLeft + selected.offsetWidth - navigation.clientWidth;
    }
  }, [active]);
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_2px_6px_rgba(15,23,42,0.025)]">
    <nav ref={navigationRef} aria-label="Lesson workspace" className="relative w-full min-w-0 basis-full overflow-x-auto overscroll-x-contain pb-1 md:w-auto md:flex-1 md:basis-0 md:pb-0"><div className="flex min-w-max gap-0.5">{sections.filter(section => !['captions', 'resources', 'chapters'].includes(section.id)).map(section => {
      const Icon = icons[section.id]; const selected = active === section.id;
      return <button key={section.id} type="button" aria-label={['ai', 'generate'].includes(section.id) ? section.label : `${section.label} ${section.count}`} aria-pressed={selected} onClick={() => onSelect(section.id)} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:px-2.5 ${selected ? 'bg-[#fff0e5] text-[#c95700]' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}><Icon size={16} /><span>{section.label}</span>{!['ai', 'generate'].includes(section.id) && <span className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${selected ? 'bg-white/80 text-[#c95700]' : 'bg-slate-100 text-slate-400'}`}>{section.count}</span>}</button>;
    })}</div></nav>
    <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-1 text-xs font-bold text-slate-500 md:flex-none md:px-2">Lesson tools<select aria-label="Lesson tools" value={['captions', 'resources', 'chapters'].includes(active) ? active : ''} onChange={event => { if (event.target.value) onSelect(event.target.value as WorkspaceSection); }} className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 md:flex-none"><option value="">Choose a tool</option>{sections.filter(section => ['captions', 'resources', 'chapters'].includes(section.id)).map(section => <option key={section.id} value={section.id}>{section.label} ({section.count})</option>)}</select></label>
    <button type="button" onClick={onSettings} aria-label="Learner settings" aria-expanded={settingsOpen} aria-controls="learner-experience-settings" className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border-l border-slate-100 px-2 text-xs font-bold transition md:px-3 ${settingsOpen ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-50'}`}><Settings2 size={16} /><span className="hidden sm:inline">Learner settings</span></button>
  </div>;
}
