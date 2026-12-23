import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { ArrowRight, BookOpen, Check, Play, Sparkles } from 'lucide-react';
import type { PublishedDeployment } from '../../../../../../packages/domain/src/deployment';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getYouTubeThumbnailUrl, DEFAULT_LESSON_THUMBNAIL } from '../../../../../../packages/domain/src/shared/helpers';

export function LandingDemoSection({ lessons, loading, failed }: { lessons: PublishedDeployment[]; loading: boolean; failed: boolean }) {
  const { navigate } = useRouter();
  return <section id="try-demo" aria-labelledby="try-demo-title" className="scroll-mt-24 border-y border-[#e4e0d7] bg-[#f5f2eb] px-5 py-16 sm:px-8 sm:py-24">
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#a64b13]"><Sparkles size={15} /> Take a lesson for a spin</p>
          <h2 id="try-demo-title" className="mt-4 text-3xl font-black tracking-tight text-[#17231f] sm:text-5xl">Less watching.<br />More “I get it.”</h2>
          <p className="mt-5 max-w-xl text-base leading-7 text-[#59655e]">Step into a real learner experience. Play a short lesson, answer checkpoints, and explore tutor previews right where learning happens.</p>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#425449]">{['No sign-up needed', 'Learn at your pace', 'Instant checkpoint feedback'].map(label => <span key={label} className="inline-flex items-center gap-1.5"><Check size={14} />{label}</span>)}</div>
        </div>
        <button type="button" onClick={() => navigate('/examples')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#c7cec5] bg-white px-5 text-sm font-bold text-[#17231f] hover:bg-[#e9eee7]">Browse all demos <ArrowRight size={16} /></button>
      </div>
      {loading ? <p role="status" className="mt-8 rounded-2xl bg-white p-8 text-sm text-[#59655e]">Loading demo lessons…</p> : lessons.length ? <div className={`mt-9 grid gap-5 ${lessons.length === 1 ? "md:grid-cols-1" : lessons.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3"}`}>{lessons.slice(0, 3).map(lesson => {
        const thumbnail = lesson.demo?.thumbnailUrl || lesson.projectSnapshot.thumbnailUrl || getYouTubeThumbnailUrl(lesson.projectSnapshot.videoUrl) || DEFAULT_LESSON_THUMBNAIL;
        return <article key={lesson.id} className={`overflow-hidden rounded-2xl border border-[#dedfd5] bg-white shadow-sm ${lessons.length === 1 ? "grid md:grid-cols-2" : "flex flex-col"}`}>
          <div className="relative aspect-video overflow-hidden bg-[#243a2e]">{thumbnail ? <LessonThumbnail src={thumbnail} title={lesson.manifest.project.title} /> : <div className="flex h-full items-center justify-center text-[#b7d5c0]"><BookOpen size={48} /></div>}<span className="absolute bottom-3 left-3 rounded-lg bg-[#17231f]/90 px-3 py-1.5 text-xs font-bold text-white">{lesson.demo?.durationLabel || `${Math.max(1, Math.ceil((lesson.manifest.media.duration || 0) / 60))} min`}</span></div>
          <div className="flex flex-1 flex-col p-5"><p className="text-[11px] font-bold uppercase tracking-wider text-[#a64b13]">{lesson.demo?.category || 'Interactive lesson'}</p><h3 className="mt-2 text-lg font-bold leading-snug text-[#17231f]">{lesson.manifest.project.title}</h3><p className="mt-3 flex-1 text-sm leading-6 text-[#657168]">{lesson.demo?.description || 'Discover how video and well-timed questions turn a lesson into active practice.'}</p><button type="button" onClick={() => navigate(`/examples/${lesson.demo?.slug || lesson.id}`)} className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17231f] px-4 text-sm font-bold text-white hover:bg-[#304b3b]" aria-label={`Try demo: ${lesson.manifest.project.title}`}><Play size={15} fill="currentColor" />Try this lesson <ArrowRight size={15} /></button></div>
        </article>;
      })}</div> : <div className="mt-8 rounded-2xl border border-dashed border-[#c7cec5] bg-white/70 p-8"><h3 className="font-bold text-[#17231f]">{failed ? 'Demo lessons are temporarily unavailable' : 'New demo lessons are on the way'}</h3><p className="mt-2 text-sm text-[#657168]">{failed ? 'Please visit the demo library again shortly.' : 'Start creating your own interactive lesson while we prepare the showcase.'}</p><button type="button" onClick={() => navigate('/auth/register')} className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#a64b13]">Create your first lesson <ArrowRight size={15} /></button></div>}
      <p className="mt-5 text-xs leading-5 text-[#738074]">Tutor previews use prepared lesson content. Live AI assistance is available in signed-in lessons.</p>
    </div>
  </section>;
}
