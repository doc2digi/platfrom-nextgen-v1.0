import { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { listPublicLessons, type PublicLessonSummary } from '../../../../../packages/infrastructure/src/client/publicLessonService';
import { durationLabel } from '../learner/learnerLibraryPresentation';

export function PublicLessonLibraryScreen() {
  const { user, accountAccess } = useAuth();
  const [lessons, setLessons] = useState<PublicLessonSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  async function load(after?: string) {
    setBusy(true);
    setError('');
    try {
      const page = await listPublicLessons(after);
      setLessons(current => after ? [...new Map([...current, ...page.lessons].map(item => [item.id, item])).values()] : page.lessons);
      setNext(page.next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load the public lesson library.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);
  const query = search.trim().toLowerCase();
  const visible = lessons.filter(lesson => `${lesson.title} ${lesson.description} ${lesson.author}`.toLowerCase().includes(query));
  const routes = getAccountWorkspaceRoutes(accountAccess?.role);
  return <main className="mx-auto min-h-[55vh] max-w-6xl px-5 py-10 text-[#17231f] sm:px-8 sm:py-14">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-black sm:text-4xl">Public video lesson library</h1>
        <p className="mt-2 text-sm text-[#52645b]">Find a free video lesson. Start while signed in to add it to My video lessons.</p>
      </div>
      {user && <a className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2 text-sm font-bold" href={routes.learn}>My video lessons <ArrowRight size={16} aria-hidden="true"/></a>}
    </header>
    <label className="mb-5 flex max-w-lg items-center gap-2 rounded-lg border bg-white p-3">
      <Search size={18} aria-hidden="true"/>
      <input className="min-w-0 flex-1" type="search" aria-label="Search loaded video lessons" placeholder="Search lessons" value={search} onChange={event => setSearch(event.target.value)}/>
    </label>
    {error && <p role="alert" className="mb-4">{error} <button type="button" className="underline" onClick={() => void load(next ?? undefined)}>Try again</button></p>}
    <div aria-busy={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {visible.map(lesson => <article key={lesson.id} className="flex flex-col overflow-hidden rounded-xl border bg-white">
        <div className="aspect-video overflow-hidden"><LessonThumbnail src={lesson.thumbnailUrl} title={lesson.title}/></div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <p className="text-xs text-[#52645b]">{lesson.author} · {durationLabel(lesson.durationSeconds)}</p>
          <h2 className="break-words text-lg font-bold">{lesson.title}</h2>
          {lesson.description && <p className="line-clamp-3 break-words text-sm text-[#52645b]">{lesson.description}</p>}
          <a href={`/embed/${encodeURIComponent(lesson.id)}`} aria-label={`Start ${lesson.title}`}
            className="mt-auto inline-flex w-fit items-center gap-2 rounded-lg bg-[#236c59] px-3 py-2 text-sm font-bold text-white">
            Start lesson <ArrowRight size={15} aria-hidden="true"/>
          </a>
        </div>
      </article>)}
    </div>
    {busy && <p role="status" className="mt-4">Loading video lessons…</p>}
    {!busy && !error && !visible.length && <p className="mt-4">
      {query ? 'No loaded lessons match your search.' : 'No public video lessons are available yet.'}
    </p>}
    {next && <button type="button" disabled={busy} className="mt-5 rounded-lg border bg-white px-4 py-2 text-sm font-bold"
      onClick={() => void load(next)}>Load more video lessons</button>}
  </main>;
}
