import { useState } from 'react';
import { Search, SlidersHorizontal, LayoutGrid, List, X } from 'lucide-react';

export type ProjectFilterCategory = 'all' | 'in-progress' | 'completed' | 'templates';
export type ProjectSortOption = 'recent' | 'oldest' | 'title-asc' | 'checkpoints-desc';
export type ProjectViewMode = 'grid' | 'list';

type ProjectsToolbarProps = {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  category: ProjectFilterCategory;
  onCategoryChange: (category: ProjectFilterCategory) => void;
  sortOption: ProjectSortOption;
  onSortChange: (sort: ProjectSortOption) => void;
  viewMode: ProjectViewMode;
  onViewModeChange: (mode: ProjectViewMode) => void;
  counts: {
    all: number;
    inProgress: number;
    completed: number;
    templates: number;
  };
};

export function ProjectsToolbar({
  searchQuery,
  onSearchChange,
  category,
  onCategoryChange,
  sortOption,
  onSortChange,
  viewMode,
  onViewModeChange,
  counts,
}: ProjectsToolbarProps) {
  const [open, setOpen] = useState(false);
  const categories: { id: ProjectFilterCategory; label: string; count: number }[] = [
    {id: 'all', label: 'All lessons', count: counts.all},
    {id: 'in-progress', label: 'In progress', count: counts.inProgress},
    {id: 'completed', label: 'Ready', count: counts.completed},
    ...(counts.templates ? [{id: 'templates' as const, label: 'Examples', count: counts.templates}] : []),
  ];
  return <div className="flex flex-wrap items-center gap-2">
    <div className="relative min-w-0 flex-1 sm:min-w-56">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
      <input type="search" aria-label="Search lessons" placeholder="Search lessons by title or topic..." value={searchQuery}
        onChange={event => onSearchChange(event.target.value)}
        className="min-h-11 w-full rounded-xl border bg-[var(--bg-surface-alt)] pl-9 pr-10 text-sm text-[var(--text-primary)]" />
      {searchQuery && <button type="button" onClick={() => onSearchChange('')} className="absolute inset-y-0 right-0 grid w-10 place-items-center" aria-label="Clear search"><X size={15} /></button>}
    </div>
    <button type="button" aria-expanded={open} aria-controls="project-filter-options" onClick={() => setOpen(value => !value)}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-[var(--bg-surface-alt)] px-3 text-sm font-semibold sm:hidden">
      <SlidersHorizontal size={16} aria-hidden="true" />Filters
      {(category !== 'all' || sortOption !== 'recent') && <span className="size-2 rounded-full bg-emerald-600" aria-label="Custom filters applied" />}
    </button>
    <div id="project-filter-options" className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 rounded-xl border p-2 sm:flex sm:w-auto sm:border-0 sm:p-0`}>
      <select aria-label="Sort lessons" value={sortOption} onChange={event => onSortChange(event.target.value as ProjectSortOption)}
        className="min-h-11 max-w-full rounded-xl border bg-[var(--bg-surface-alt)] px-2 text-sm text-[var(--text-primary)]">
        <option value="recent">Recently updated</option>
        <option value="oldest">Oldest first</option>
        <option value="title-asc">Title (A-Z)</option>
        <option value="checkpoints-desc">Most checkpoints</option>
      </select>
      <div role="group" aria-label="Lesson layout" className="inline-flex rounded-xl border p-0.5">
        {([{id: 'grid', name: 'Grid view', icon: LayoutGrid}, {id: 'list', name: 'List view', icon: List}] as const).map(({id, name, icon: Icon}) =>
          <button key={id} type="button" aria-label={name} aria-pressed={viewMode === id} onClick={() => { onViewModeChange(id); setOpen(false); }} className={`grid size-10 place-items-center rounded-lg ${viewMode === id ? 'bg-emerald-800 text-white' : 'hover:bg-emerald-50 hover:text-emerald-950'}`}><Icon size={16} aria-hidden="true" /></button>)}
      </div>
      <div role="group" aria-label="Filter lessons by status" className="flex flex-wrap gap-1">
        {categories.map(item => <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => { onCategoryChange(item.id); setOpen(false); }}
          className={`min-h-10 rounded-lg px-2 text-xs font-semibold ${category === item.id ? 'bg-emerald-100 text-emerald-950' : 'hover:bg-emerald-50 hover:text-emerald-950'}`}>{item.label} <span className="tabular-nums opacity-75">{item.count}</span></button>)}
      </div>
    </div>
  </div>;
}
