import { useEffect, useRef } from 'react';
import { BookOpen, ChevronDown, ExternalLink, MoreHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { PublishedLessonShareActions } from '../../../../../../packages/legacy-shared/src/components/PublishedLessonShareActions';
import { LessonFeatureIcons } from '../../../components/project/LessonFeatureIcons';
import type { PlatformOverview } from '../../../../../../packages/infrastructure/src/client/platformAdminService';

type Lesson = PlatformOverview['publishedLessons'][number];
type Props = { lesson: Lesson; onShare: (visibility: string) => void; onEdit: () => void; onDemo: () => void; onPreview: () => void; onDelete: () => void };
const actionClass = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-orange-500';

export function PlatformPublishedLessonRow({ lesson, onShare, onEdit, onDemo, onPreview, onDelete }: Props) {
  const more = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!more.current?.contains(event.target as Node)) more.current?.removeAttribute('open'); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const run = (action: () => void) => { more.current?.removeAttribute('open'); more.current?.querySelector('summary')?.focus(); action(); };
  const date = lesson.publishedAt ? new Date(lesson.publishedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Date unavailable';
  return <article className="grid min-w-0 gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-x-5 sm:px-5">
    <div className="flex min-w-0 items-start gap-3">
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff0e6] text-[#d85c16] sm:flex"><BookOpen size={18} /></span>
      <div className="min-w-0 flex-1">
        <h2 title={lesson.title} className="line-clamp-2 break-words text-sm font-bold leading-5 text-[#17231f] sm:line-clamp-1">{lesson.title || 'Untitled lesson'}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-semibold text-[#69746e]">
          <span>v{lesson.versionLabel}</span><span aria-hidden="true">·</span>
          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{lesson.visibility === 'free_platform' ? 'Public' : lesson.visibility === 'organization' ? 'Organization' : 'Invite only'}</span>
          <span className="hidden truncate sm:inline">by {lesson.publisherName || 'Unknown publisher'}</span>
          <LessonFeatureIcons project={lesson} onlyEnabled />
          <details className="group ml-auto min-w-0 text-xs text-[#69746e] open:w-full">
            <summary className="flex min-h-8 cursor-pointer list-none items-center gap-1 rounded-md px-1 text-[11px] font-medium hover:text-[#17231f] focus-visible:outline-2 focus-visible:outline-orange-500 [&::-webkit-details-marker]:hidden">Details<ChevronDown size={12} className="transition-transform group-open:rotate-180" /></summary>
            <dl className="mt-2 space-y-1 break-all text-[11px] leading-5">
              <div><dt className="inline font-semibold">Publisher: </dt><dd className="inline">{lesson.publisherName || 'Unknown publisher'}</dd></div>
              {lesson.publisherEmail && <div><dt className="inline font-semibold">Email: </dt><dd className="inline">{lesson.publisherEmail}</dd></div>}
              <div><dt className="inline font-semibold">Organization: </dt><dd className="inline">{lesson.organizationId || 'Platform'}</dd></div>
              <div><dt className="inline font-semibold">Published: </dt><dd className="inline">{date}</dd></div>
            </dl>
          </details>
        </div>
      </div>
    </div>
    <div className="grid grid-cols-[1fr_1fr_44px] items-center gap-2 sm:col-start-2 sm:row-start-1 sm:flex">
      <PublishedLessonShareActions compact deploymentId={lesson.deploymentId} title={lesson.title} visibility={lesson.visibility} onSharingChanged={onShare} />
      <button type="button" onClick={onPreview} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#dedbd4] bg-white px-3 text-xs font-semibold text-[#3c4a43] hover:bg-[#f6f4ef] focus-visible:outline-2 focus-visible:outline-orange-500">Preview<ExternalLink size={14} /></button>
      <details ref={more} className="relative" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); more.current?.removeAttribute('open'); more.current?.querySelector('summary')?.focus(); } }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) more.current?.removeAttribute('open'); }}>
        <summary aria-label={`More actions for ${lesson.title}`} className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-xl border border-[#dedbd4] hover:bg-[#f6f4ef] focus-visible:outline-2 focus-visible:outline-orange-500 [&::-webkit-details-marker]:hidden"><MoreHorizontal size={19} /></summary>
        <div className="absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border border-[#e6e2db] bg-white p-1.5 shadow-lg">
          <button type="button" onClick={() => run(onEdit)} className={actionClass}><Pencil size={15} />Edit title</button>
          <button type="button" onClick={() => run(onDemo)} className={actionClass}><Sparkles size={15} />Create demo</button>
          <div className="my-1 border-t border-neutral-100" />
          <button type="button" onClick={() => run(onDelete)} className={`${actionClass} text-rose-700 hover:bg-rose-50`}><Trash2 size={15} />Delete lesson</button>
        </div>
      </details>
    </div>
  </article>;
}
