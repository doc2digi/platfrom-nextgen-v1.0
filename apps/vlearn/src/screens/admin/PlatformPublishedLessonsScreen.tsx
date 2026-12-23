import { PlatformPublishedLessonRow } from './components/PlatformPublishedLessonRow';
import { loadTimingEnabled } from '../../../../../packages/infrastructure/src/client/loadTiming';
import { LessonAssignmentReport } from '../../../../../packages/legacy-shared/src/components/LessonAssignmentReport';
import { useEffect, useMemo, useState, useRef } from "react";
import { ArrowRight, BookOpen, CheckCircle2, Loader2, PlayCircle, Plus, Search, X } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { fetchPlatformLessons, invalidatePlatformLessons, deletePlatformDeployment, updatePlatformDeployment, type PlatformOverview } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";

export function PlatformPublishedLessonsScreen() {
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<PlatformOverview["publishedLessons"]>(
    [],
  );
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingLesson, setDeletingLesson] = useState<PlatformOverview["publishedLessons"][number] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const morePending = useRef(false);
  const load = async (refresh = false) => {
    const version = ++generation.current;
    morePending.current = false; setLoadingMore(false);
    setLoading(true); setError(null);
    try {
      const page = await fetchPlatformLessons(undefined, refresh);
      if (version === generation.current) { setLessons(page.lessons); setNextCursor(page.nextCursor); }
    } catch (reason) { if (version === generation.current) setError(reason instanceof Error ? reason.message : 'Unable to load published lessons.'); }
    finally { if (version === generation.current) setLoading(false); }
  };
  const loadMore = async () => {
    if (!nextCursor || morePending.current) return;
    const version = generation.current;
    morePending.current = true; setLoadingMore(true); setError(null);
    try {
      const page = await fetchPlatformLessons(nextCursor);
      if (version === generation.current) {
        setLessons(current => [...new Map([...current, ...page.lessons].map(item => [item.deploymentId, item])).values()]);
        setNextCursor(page.nextCursor);
      }
    } catch (reason) { if (version === generation.current) setError(reason instanceof Error ? reason.message : 'Unable to load more lessons.'); }
    finally { if (version === generation.current) { morePending.current = false; setLoadingMore(false); } }
  };
  useEffect(() => {
    if (loadTimingEnabled()) performance.mark('published-lessons-mounted');
    void load();
    return () => { generation.current++; };
  }, []);
  useEffect(() => {
    if (!query.trim() || !nextCursor || loading || loadingMore || error) return;
    const timer = window.setTimeout(() => void loadMore(), 250);
    return () => window.clearTimeout(timer);
  }, [query, nextCursor, loading, loadingMore, error]);
  useEffect(() => {
    if (!loading && !error && loadTimingEnabled()) {
      const start = performance.getEntriesByName('published-lessons-mounted').at(-1)?.startTime;
      if (start !== undefined) performance.measure('load:Published Lessons mounted to rendered', { start, end: performance.now() });
    }
  }, [loading, error]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? lessons.filter((lesson) =>
          `${lesson.title} ${lesson.publisherName} ${lesson.publisherEmail} ${lesson.organizationId} ${lesson.visibility}`
            .toLowerCase()
            .includes(term),
        )
      : lessons;
  }, [lessons, query]);
  const showFirstLesson = !loading && !error && lessons.length === 0;

  return (
    <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
      <h1 className="sr-only">Published lessons</h1>
      <div className="mx-auto max-w-7xl space-y-5">
        <LessonAssignmentReport initiallyOpen={false} />
        {lessons.length > 0 && <div className="flex flex-col gap-3 rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-bold text-[#69746e]">
            {filtered.length} of {lessons.length}{nextCursor ? '+' : ''} published lessons shown
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search title or publisher"
                className="w-full bg-transparent text-xs outline-none sm:w-64"
              />
            </label>
            <button type="button" onClick={() => navigate("/app/projects/new/source")} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white hover:bg-[#e96600]"><Plus size={15} /> Create lesson</button>
          </div>
        </div>}
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading
            published lessons…
          </div>
        ) : error && lessons.length === 0 ? (
          <button type="button" onClick={() => void load()} className="rounded-xl border border-[#dedbd4] bg-white px-4 py-2.5 text-xs font-extrabold text-[#40554d] hover:bg-[#f7f5ef]">Try loading again</button>
        ) : showFirstLesson ? (
          <section className="overflow-hidden rounded-[2rem] border border-[#e4e7df] bg-white shadow-[0_18px_60px_rgba(25,45,35,0.07)]" data-testid="published-lessons-first-release">
            <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
              <div className="flex flex-col justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-20">
                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e8f4ee] px-3 py-1.5 text-[11px] font-extrabold text-[#16766a]"><BookOpen size={14} /> Your first published lesson</span>
                <h2 className="mt-6 max-w-xl text-3xl font-black tracking-[-0.045em] text-[#17231f] sm:text-4xl lg:text-5xl">Make your first lesson ready for learners.</h2>
                <p className="mt-4 max-w-lg text-sm leading-7 text-[#66736c] sm:text-base">Start with a video, add interactive moments, then publish it. Every released version will appear here for platform management.</p>
                <button type="button" onClick={() => navigate("/app/projects/new/source")} className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 self-start rounded-xl bg-[#fc7303] px-5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(252,115,3,0.2)] transition hover:bg-[#e96600] sm:w-auto"><Plus size={18} /> Create your first lesson <ArrowRight size={16} /></button>
                <p className="mt-4 text-xs font-medium text-[#86918a]">Published versions appear here after release.</p>
              </div>
              <div className="relative overflow-hidden bg-[#17372f] px-6 py-10 text-white sm:px-10 lg:px-9 lg:py-14">
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#3d9278]/25 blur-3xl" aria-hidden="true" />
                <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#fc7303]/20 blur-3xl" aria-hidden="true" />
                <p className="relative text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#a7d5c4]">From draft to release</p>
                <div className="relative mt-6 space-y-3">
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fc7303] text-white"><PlayCircle size={19} /></span><div><p className="text-sm font-extrabold">Create a lesson</p><p className="mt-1 text-xs leading-5 text-white/65">Bring in a YouTube link or video file.</p></div></div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><BookOpen size={19} /></span><div><p className="text-sm font-extrabold">Add learning moments</p><p className="mt-1 text-xs leading-5 text-white/65">Place questions and guidance in the editor.</p></div></div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><CheckCircle2 size={19} /></span><div><p className="text-sm font-extrabold">Publish a version</p><p className="mt-1 text-xs leading-5 text-white/65">Choose access and release it to learners.</p></div></div>
                </div>
              </div>
            </div>
          </section>
        ) : filtered.length === 0 && lessons.length > 0 ? (
          <div className="rounded-3xl border border-[#e6e2db] bg-white px-6 py-12 text-center shadow-sm">
            <Search size={22} className="mx-auto text-[#89938c]" />
            <h2 className="mt-3 text-base font-extrabold">{nextCursor ? 'Searching more published lessons?' : 'No published lessons match your search'}</h2>
            <p className="mt-1 text-sm text-[#77817b]">Try a lesson title or publisher name.</p>
            <button type="button" onClick={() => setQuery("")} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-[#d6ddd6] px-4 text-xs font-extrabold text-[#245448] hover:bg-[#f4faf6]"><X size={14} /> Clear search</button>
          </div>
        ) : (
          <section className="rounded-2xl border border-[#e6e2db] bg-white shadow-sm">
            <div className="divide-y divide-[#efebe5]">
              {filtered.map((lesson) => (
                <PlatformPublishedLessonRow
                  key={lesson.deploymentId}
                  lesson={lesson}
                  onShare={visibility => { invalidatePlatformLessons(); setLessons(current => current.map(item => item.deploymentId === lesson.deploymentId ? { ...item, visibility } : item)); }}
                  onEdit={async () => {
                    const title = window.prompt('Lesson title', lesson.title);
                    if (!title || title.trim() === lesson.title) return;
                    const reason = window.prompt('Reason for this platform edit');
                    if (!reason) return;
                    try { await updatePlatformDeployment(lesson.deploymentId, { title: title.trim(), reason }); await load(true); }
                    catch (error) { setError(error instanceof Error ? error.message : 'Unable to update lesson.'); }
                  }}
                  onDemo={() => navigate('/admin/platform/demos/new')}
                  onPreview={() => navigate(`/embed/${encodeURIComponent(lesson.deploymentId)}` as never)}
                  onDelete={() => setDeletingLesson(lesson)}
                />
              ))}
            </div>
          </section>
        )}
        {nextCursor && !loading && <button type="button" disabled={loadingMore} onClick={() => void loadMore()} className="rounded-xl border border-[#dedbd4] bg-white px-4 py-2.5 text-xs font-extrabold text-[#40554d] disabled:opacity-50">{loadingMore ? 'Loading more lessons?' : 'Load more lessons'}</button>}
        {lessons.length > 0 && !loading && <button type="button" onClick={() => void load(true)} className="ml-3 rounded-xl border border-[#dedbd4] bg-white px-4 py-2.5 text-xs font-extrabold text-[#40554d]">Refresh lessons</button>}
      </div>

      <PlatformDeleteModal open={Boolean(deletingLesson)} title={`Delete ${deletingLesson?.title || 'published lesson'}?`} description="This permanently removes this published version and its invitations, learner sessions, activity, assessment attempts, and certificates." onClose={() => setDeletingLesson(null)} onConfirm={async (reason) => { if (!deletingLesson) return; await deletePlatformDeployment(deletingLesson.deploymentId, reason); await load(true); }} />
    </main>
  );
}
