import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock3, Filter, Layers3, Loader2, Play, Search, Sparkles, Users } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { listDemoDeployments, startDemoSession } from '../../../../../packages/infrastructure/src/client/deploymentService';
import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import { getYouTubeThumbnailUrl, DEFAULT_LESSON_THUMBNAIL } from '../../../../../packages/domain/src/shared/helpers';
import { PublishedEmbedRuntime } from './PublishedEmbedScreen';

function demoThumbnail(lesson: PublishedDeployment): string {
  return lesson.demo?.thumbnailUrl
    || lesson.projectSnapshot.thumbnailUrl
    || getYouTubeThumbnailUrl(lesson.projectSnapshot.videoUrl)
    || DEFAULT_LESSON_THUMBNAIL;
}

function durationLabel(lesson: PublishedDeployment): string {
  if (lesson.demo?.durationLabel) return lesson.demo.durationLabel;
  const minutes = Math.max(1, Math.ceil(Number(lesson.manifest.media.duration || 0) / 60));
  return `${minutes} min`;
}

function lessonPath(lesson: PublishedDeployment): `/examples/${string}` {
  return `/examples/${lesson.demo?.slug || lesson.id}`;
}

const learnerJourneys = [
  {
    audience: 'For schools',
    topic: 'Make AI simple for every student',
    promise: 'Students explore familiar ideas like face recognition through guided questions, visual moments, and quick understanding checks.',
    interactions: ['AI literacy', 'Concept clarity', 'Student confidence'],
  },
  {
    audience: 'For coding academies',
    topic: 'Turn coding videos into practice',
    promise: 'Learners do more than watch syntax. They predict outputs, fix mistakes, and build confidence before the next concept begins.',
    interactions: ['Practice-first', 'Mistake review', 'Better completion'],
  },
  {
    audience: 'For educators',
    topic: 'Know who understood the lesson',
    promise: 'Every checkpoint gives teachers a clearer picture of learner attention, confusion, and readiness to move forward.',
    interactions: ['Live insight', 'Remediation', 'Progress visibility'],
  },
  {
    audience: 'For skill training',
    topic: 'Make learners job-ready faster',
    promise: 'Scenario-based videos help learners think, respond, reflect, and improve skills that matter beyond the classroom.',
    interactions: ['Scenario learning', 'Reflection', 'AI support'],
  },
];

const learnerSignals = [
  'Higher attention than passive video',
  'Clear proof of learner understanding',
  'Instant help in the flow of learning',
  'Actionable progress for educators',
];

export function ExamplesScreen({ slug }: { slug?: string }) {
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<PublishedDeployment[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    void listDemoDeployments()
      .then(setLessons)
      .catch(() => setError('Demo lessons are temporarily unavailable.'))
      .finally(() => setLoading(false));
  }, []);

  const selected = slug
    ? lessons.find((lesson) => lesson.demo?.slug === slug || lesson.id === slug)
    : null;

  useEffect(() => {
    setSessionId(null);
    if (!selected) return;
    let cancelled = false;
    void startDemoSession(selected.id)
      .then(({ sessionId: nextSessionId }) => {
        if (!cancelled) setSessionId(nextSessionId);
      })
      .catch(() => {
        if (!cancelled) setError('This demo could not be started. Please try again.');
      });
    return () => { cancelled = true; };
  }, [selected?.id]);

  const featured = lessons.find((lesson) => lesson.demo?.featured) || lessons[0];
  const categories = ['All', ...new Set(
    lessons.map((lesson) => lesson.demo?.category).filter(Boolean) as string[],
  )];
  const filtered = useMemo(() => lessons.filter((lesson) => {
    const text = `${lesson.manifest.project.title} ${lesson.demo?.description || ''} ${lesson.demo?.category || ''} ${lesson.demo?.useCase || ''} ${lesson.demo?.audience || ''}`.toLowerCase();
    return (category === 'All' || lesson.demo?.category === category)
      && (!query.trim() || text.includes(query.trim().toLowerCase()));
  }), [category, lessons, query]);

  if (slug && selected && sessionId) {
    return <main className="min-h-screen bg-[#050708] text-white">
      <div className="mx-auto max-w-7xl px-3 pt-4 sm:px-6">
        <button type="button" onClick={() => navigate('/examples')} className="text-xs font-extrabold text-white/60 transition hover:text-white">← All examples</button>
        <div className="mt-4"><PublishedEmbedRuntime deployment={selected} learnerSessionId={sessionId} demo /></div>
      </div>
    </main>;
  }

  if (slug && selected) {
    return <main className="flex min-h-screen items-center justify-center bg-[#050708] text-white">
      <div className="text-center text-xs font-bold"><Loader2 size={20} className="mx-auto mb-3 animate-spin text-[#ff6b22]" />{error || 'Preparing the interactive lesson…'}</div>
    </main>;
  }

  if (slug && !loading) {
    return <main className="min-h-[70vh] bg-[#f7f5f0] px-4 py-24 text-center text-[#17231f]">
      <BookOpen size={30} className="mx-auto text-[#d76528]" />
      <h1 className="mt-4 text-3xl font-black">Example not found</h1>
      <p className="mt-2 text-sm text-[#68746e]">This showcase may have moved or is no longer public.</p>
      <button type="button" onClick={() => navigate('/examples')} className="mt-6 rounded-full bg-[#17231f] px-5 py-3 text-xs font-extrabold text-white">Back to examples</button>
    </main>;
  }

  return <main className="overflow-hidden bg-[#f7f5f0] text-[#17231f]">
    <section className="relative border-b border-[#e6e1d8]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -right-24 -top-44 h-[520px] w-[520px] rounded-full bg-[#ff792b]/12 blur-3xl" />
        <div className="absolute -left-40 top-52 h-96 w-96 rounded-full bg-[#63bca8]/12 blur-3xl" />
      </div>
      <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-16 sm:px-6 sm:pb-20 sm:pt-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:px-8 lg:py-24">
        <div>
          {/* <span className="inline-flex items-center gap-2 rounded-full border border-[#dfe7e2] bg-white/75 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#27725d] shadow-sm backdrop-blur"><Sparkles size={13} /> Built with VLearn</span> */}
          <h1 className="mt-6 max-w-xl text-4xl font-black leading-[0.98] tracking-[-0.045em] sm:text-6xl lg:text-7xl">Experience learning, not just watching.</h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-[#627069] sm:text-lg">Step into the learner side of VLearn. See how a normal video becomes a guided journey with questions, hints, checkpoints, confidence signals, and AI tutor support.</p>
          <div className="mt-8 flex flex-wrap gap-3 text-xs font-bold text-[#52615a]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#dfddd6] bg-white px-3 py-2"><CheckCircle2 size={14} className="text-[#de6827]" /> Learner-side demo</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#dfddd6] bg-white px-3 py-2"><Layers3 size={14} className="text-[#27725d]" /> School to skilling</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#dfddd6] bg-white px-3 py-2"><Play size={14} className="text-[#de6827]" /> No sign-in needed</span>
          </div>
        </div>

        {featured && <button type="button" onClick={() => navigate(lessonPath(featured))} className="group relative overflow-hidden rounded-[2rem] bg-[#13231e] text-left text-white shadow-[0_35px_90px_rgba(20,40,33,0.25)] ring-1 ring-black/5 transition duration-500 hover:-translate-y-1 hover:shadow-[0_42px_100px_rgba(20,40,33,0.32)]">
          <div className="relative aspect-[16/10] overflow-hidden">
            {demoThumbnail(featured) ? <LessonThumbnail src={demoThumbnail(featured)} title={featured.manifest.project.title} /> : <div className="h-full w-full bg-[radial-gradient(circle_at_70%_20%,#356c5b_0%,#172b24_42%,#0d1714_100%)]" />}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0d1714] via-[#0d1714]/20 to-transparent" />
            <span className="absolute left-5 top-5 rounded-full border border-white/15 bg-black/35 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.14em] backdrop-blur">Featured experience</span>
            <span className="absolute inset-0 flex items-center justify-center"><span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-white text-[#17231f] shadow-2xl transition group-hover:scale-110"><Play size={22} fill="currentColor" className="ml-1" /></span></span>
            <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8ee0c5]">{featured.demo?.category || 'Interactive lesson'}{featured.demo?.useCase ? ` · ${featured.demo.useCase}` : ''}</p>
              <h2 className="mt-2 max-w-xl text-2xl font-black leading-tight sm:text-3xl">{featured.manifest.project.title}</h2>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] font-bold text-white/70"><span className="inline-flex items-center gap-1.5"><Clock3 size={13} /> {durationLabel(featured)}</span><span className="inline-flex items-center gap-1.5"><Sparkles size={13} /> {featured.manifest.interactions.length} interactions</span><span className="ml-auto inline-flex items-center gap-2 text-white">Explore demo <ArrowRight size={14} className="transition group-hover:translate-x-1" /></span></div>
            </div>
          </div>
        </button>}
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-18 lg:px-8">
      <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#d76528]">Built for every learning business</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-black tracking-tight sm:text-4xl">One player. Many ways to teach better.</h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#69756f]">Whether you teach school concepts, coding, competitive preparation, or job skills, VLearn helps learners stay active, supported, and measurable inside the video itself.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {learnerSignals.map((signal) => <div key={signal} className="flex items-start gap-3 rounded-2xl border border-[#dfddd6] bg-white px-4 py-3 text-sm font-bold text-[#52615a] shadow-[0_10px_30px_rgba(25,40,34,0.045)]">
            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#27725d]" />
            <span>{signal}</span>
          </div>)}
        </div>
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {learnerJourneys.map((journey) => <article key={journey.topic} className="group overflow-hidden rounded-[1.75rem] border border-[#dfddd6] bg-white text-left shadow-[0_12px_35px_rgba(25,40,34,0.055)] transition duration-300 hover:-translate-y-1 hover:border-[#d1cec5] hover:shadow-[0_24px_60px_rgba(25,40,34,0.13)]">
          {/* <div className="relative aspect-[16/9] overflow-hidden bg-[#14251f]">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_75%_10%,#3e7b67_0%,#172c25_42%,#0f1c18_100%)]" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
            <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#1d5142] backdrop-blur">{journey.audience}</span>
            <span className="absolute bottom-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#17231f] shadow-xl transition group-hover:scale-110"><Play size={16} fill="currentColor" className="ml-0.5" /></span>
          </div> */}
          <div className="p-5 sm:p-6">
            <div className="flex items-center gap-3 text-[10px] font-extrabold uppercase tracking-wide text-[#77837d]">
              <span className="inline-flex items-center gap-1"><Sparkles size={12} /> Learner experience</span>
              <span className="inline-flex items-center gap-1"><Layers3 size={12} /> {journey.interactions.length} moments</span>
            </div>
            <h3 className="mt-3 text-xl font-black leading-snug tracking-tight text-[#17231f]">{journey.topic}</h3>
            <p className="mt-2 line-clamp-4 min-h-[5rem] text-sm leading-5 text-[#6d7872]">{journey.promise}</p>
            <div className="mt-5 flex flex-wrap gap-2 border-t border-[#eeece7] pt-4">
              {journey.interactions.map((interaction) => <span key={interaction} className="rounded-full bg-[#f7f5f0] px-3 py-1.5 text-[10px] font-extrabold text-[#6a756f]">{interaction}</span>)}
            </div>
          </div>
        </article>)}
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#d76528]">Experience the product</p><h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Choose a lesson. Learn like a student.</h2><p className="mt-2 text-sm text-[#69756f]">Each example opens the real learner player with interactive moments, feedback, and progress signals.</p></div>
        <div className="flex w-full max-w-xl items-center gap-2 rounded-2xl border border-[#dfddd6] bg-white p-2 shadow-[0_12px_40px_rgba(25,40,34,0.06)]"><label className="flex h-11 min-w-0 flex-1 items-center gap-2 px-3 text-[#8a938f]"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by topic, audience, or use case" className="w-full bg-transparent text-sm text-[#17231f] outline-none placeholder:text-[#9ba39f]" /></label><span className="hidden h-7 w-px bg-[#e6e1d8] sm:block" /><label className="flex items-center gap-2 px-2 text-[#69756f]"><Filter size={14} /><select value={category} onChange={(event) => setCategory(event.target.value)} className="h-10 bg-transparent pr-2 text-xs font-extrabold outline-none">{categories.map((item) => <option key={item}>{item}</option>)}</select></label></div>
      </div>

      <div className="mt-7 flex items-center justify-between border-b border-[#e1ded6] pb-4"><p className="text-xs font-bold text-[#738079]">{loading ? 'Loading examples…' : `${filtered.length} ${filtered.length === 1 ? 'experience' : 'experiences'}`}</p>{category !== 'All' || query ? <button type="button" onClick={() => { setCategory('All'); setQuery(''); }} className="text-xs font-extrabold text-[#c95c21]">Clear filters</button> : null}</div>

      {loading ? <div className="grid gap-5 py-8 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-[390px] animate-pulse rounded-[1.75rem] bg-[#ebe8e1]" />)}</div> : error ? <div className="my-10 rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center text-sm font-bold text-rose-700">{error}</div> : filtered.length > 0 ? <div className="grid gap-6 py-8 md:grid-cols-2 lg:grid-cols-3">{filtered.map((lesson) => <button key={lesson.id} type="button" onClick={() => navigate(lessonPath(lesson))} className="group overflow-hidden rounded-[1.75rem] border border-[#dfddd6] bg-white text-left shadow-[0_12px_35px_rgba(25,40,34,0.055)] transition duration-300 hover:-translate-y-1 hover:border-[#d1cec5] hover:shadow-[0_24px_60px_rgba(25,40,34,0.13)]">
        <div className="relative aspect-video overflow-hidden bg-[#14251f]">{demoThumbnail(lesson) ? <LessonThumbnail src={demoThumbnail(lesson)} title={lesson.manifest.project.title} /> : <div className="h-full w-full bg-[radial-gradient(circle_at_75%_10%,#3e7b67_0%,#172c25_40%,#0f1c18_100%)]" />}<div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" /><span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#1d5142] backdrop-blur">{lesson.demo?.category || 'Interactive lesson'}</span><span className="absolute bottom-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#17231f] shadow-xl transition group-hover:scale-110"><Play size={16} fill="currentColor" className="ml-0.5" /></span></div>
        <div className="p-5 sm:p-6"><div className="flex items-center gap-3 text-[10px] font-extrabold uppercase tracking-wide text-[#77837d]"><span className="inline-flex items-center gap-1"><Clock3 size={12} /> {durationLabel(lesson)}</span><span className="inline-flex items-center gap-1"><Sparkles size={12} /> {lesson.manifest.interactions.length} interactions</span></div><h3 className="mt-3 text-xl font-black leading-snug tracking-tight text-[#17231f]">{lesson.manifest.project.title}</h3><p className="mt-2 line-clamp-3 min-h-[3.75rem] text-sm leading-5 text-[#6d7872]">{lesson.demo?.description || lesson.projectSnapshot.description || 'Explore this interactive video learning experience.'}</p><div className="mt-5 flex items-center justify-between border-t border-[#eeece7] pt-4"><span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#6c7872]"><Users size={13} /> {lesson.demo?.audience || 'All learners'}</span><span className="inline-flex items-center gap-1.5 text-xs font-black text-[#c95c21]">View example <ArrowRight size={14} className="transition group-hover:translate-x-1" /></span></div></div>
      </button>)}</div> : <div className="my-10 rounded-[2rem] border border-dashed border-[#d7d3ca] bg-white/60 p-12 text-center"><Search size={24} className="mx-auto text-[#9aa39f]" /><h3 className="mt-4 text-lg font-black">No matching examples</h3><p className="mt-1 text-sm text-[#738079]">Try another search or clear the current filters.</p><button type="button" onClick={() => { setCategory('All'); setQuery(''); }} className="mt-5 rounded-full bg-[#17231f] px-5 py-2.5 text-xs font-extrabold text-white">Show all examples</button></div>}
    </section>

    <section className="px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8"><div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.25rem] bg-[#13231e] px-6 py-10 text-white shadow-[0_30px_80px_rgba(20,40,33,0.18)] sm:px-10 sm:py-14 lg:flex lg:items-center lg:justify-between lg:px-14"><div className="absolute -right-10 -top-32 h-80 w-80 rounded-full bg-[#ff792b]/20 blur-3xl" /><div className="relative max-w-2xl"><h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Turn your best video into a learner journey.</h2><p className="mt-3 text-sm leading-6 text-white/65">Add checkpoints, contextual help, AI tutor prompts, and learning signals to the content you already have.</p></div><button type="button" onClick={() => navigate('/auth/register')} className="relative mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-[#ff6b22] px-6 text-xs font-black text-white shadow-[0_12px_30px_rgba(255,107,34,0.3)] transition hover:-translate-y-0.5 hover:bg-[#f45f17] lg:mt-0">Create an interactive video <ArrowRight size={15} /></button></div></section>
  </main>;
}
