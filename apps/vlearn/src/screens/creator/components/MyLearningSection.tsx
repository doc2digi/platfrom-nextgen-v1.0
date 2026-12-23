import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Loader2, Play, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getAccountWorkspaceRoutes } from '../../../../../../packages/domain/src/auth/accountAccess';
import { getLearnerLibrary, startLibraryLesson, type LearnerLibraryLesson } from '../../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { durationLabel, lessonAction, lessonState, stateLabels, watchPercent } from '../../learner/learnerLibraryPresentation';
import { LessonAssignmentSource } from '../../../../../../packages/legacy-shared/src/components/LessonAssignmentSource';
import { LessonFeatureIcons } from '../../../components/project/LessonFeatureIcons';
import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';

export function MyLearningSection() {
  const { user, accountAccess } = useAuth();
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<LearnerLibraryLesson[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const generation = useRef(0);
  const openingRef = useRef(false);
  const routes = getAccountWorkspaceRoutes(accountAccess.role);
  const load = useCallback(async () => {
    const version = ++generation.current;
    setLoading(true); setError(null);
    try {
      const library = await getLearnerLibrary({ personalOnly: true });
      if (version !== generation.current) return;
      setLessons(Array.from(new Map([...library.discoverable, ...library.enrolled].filter(lesson => lesson.invited || lesson.assigned).map(lesson => [lesson.deploymentId, lesson])).values())
        .sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0) || a.title.localeCompare(b.title)));
    } catch (reason) { if (version === generation.current) setError(reason instanceof Error ? reason.message : 'Unable to load your invited lessons.'); }
    finally { if (version === generation.current) setLoading(false); }
  }, []);
  useEffect(() => { setLessons([]); void load(); return () => { generation.current++; }; }, [load, user?.uid]);
  const open = async (lesson: LearnerLibraryLesson) => {
    if (openingRef.current || lesson.invitationPending) return;
    openingRef.current = true; setOpening(lesson.deploymentId); setError(null);
    const version = generation.current;
    try {
      const result = await startLibraryLesson(lesson.deploymentId);
      if (version !== generation.current) return;
      sessionStorage.setItem(`vlearn_active_learner_session_${result.deploymentId}`, result.sessionId);
      navigate(`${routes.learn}/${result.deploymentId}`);
    } catch (reason) { if (version === generation.current) setError(reason instanceof Error ? reason.message : 'Unable to open this lesson. Please try again.'); }
    finally { openingRef.current = false; setOpening(null); }
  };
  const search = query.trim().toLowerCase();
  const visibleLessons = lessons.filter(lesson => lesson.title.toLowerCase().includes(search));
  return <section id="my-learning" className="creator-home__panel mt-6" aria-labelledby="my-learning-heading" aria-busy={loading}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="my-learning-heading" className="text-2xl font-bold tracking-tight">My learning</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-xl bg-emerald-50 px-3 text-sm font-bold text-emerald-900 hover:bg-emerald-100" onClick={() => navigate(routes.learn === '/app/org/learn' ? '/app/org/learning-activity' : '/app/learning-activity')}>Lesson activity</button>
        <button type="button" aria-label="Refresh my learning" disabled={loading || opening !== null} className="flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-60" onClick={() => void load()}><RefreshCw size={15} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" />Refresh</button>
      </div>
    </div>
    {lessons.length > 0 && <label className="mt-4 flex min-h-11 max-w-md items-center gap-2 rounded-xl border px-3">
      <Search size={16} aria-hidden="true" />
      <input type="search" className="min-w-0 flex-1 bg-transparent text-sm" aria-label="Search lessons" placeholder="Search lessons" value={query} onChange={event => setQuery(event.target.value)} />
    </label>}
    {error && <p role="alert" className="my-3 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{error} Use Refresh to try again.</p>}
    {loading && !lessons.length ? <p role="status" className="flex items-center gap-2 py-5 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} />Loading your invited lessons…</p> : !lessons.length && !error ? <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-5 dark:bg-white/5"><BookOpen className="text-[#fc7303]" size={24} /><p className="text-sm text-slate-500 dark:text-slate-400">No invited lessons yet. When someone invites you to learn, their lessons will appear here. Accept the invitation using your existing account.</p></div> : null}
    {lessons.length > 0 && !visibleLessons.length && <p className="mt-4 text-sm text-slate-600">No lessons match your search. <button type="button" className="font-semibold underline" onClick={() => setQuery('')}>Clear search</button></p>}
    <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visibleLessons.map(lesson => {
      const progress = watchPercent(lesson);
      return <article key={lesson.deploymentId} aria-label={lesson.title} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 p-4 dark:border-white/10">
        <div className="mb-3 aspect-video overflow-hidden rounded-xl"><LessonThumbnail src={lesson.thumbnailUrl} title={lesson.title} /></div>
        <p className="text-xs font-bold text-[#fc7303]">{lesson.assigned ? 'Assigned lesson' : 'Invited lesson'} · {durationLabel(lesson.durationSeconds)}</p>
        <h3 className="mt-2 break-words font-bold text-slate-900 dark:text-white">{lesson.title}</h3>
        <LessonFeatureIcons project={lesson} showDuration={false} />
        <LessonAssignmentSource lesson={lesson} className="mt-2 break-words text-sm font-semibold text-slate-700 dark:text-slate-200" />
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{lesson.invitationPending ? 'Invitation pending' : stateLabels[lessonState(lesson)]}</p>
        {progress !== null && !lesson.invitationPending && <div className="mt-3"><p className="mb-1 text-xs text-slate-500 dark:text-slate-400">{progress}% watched</p><progress value={progress} max={100} aria-label={`Video watched for ${lesson.title}`} className="h-2 w-full accent-[#fc7303]" /></div>}
        {lesson.invitationPending ? <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Accept this invitation from your email to start learning.</p> : <button type="button" disabled={opening !== null} onClick={() => void open(lesson)} className="mt-4 flex min-h-10 items-center gap-2 rounded-xl bg-[#fc7303] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{opening === lesson.deploymentId ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}{opening === lesson.deploymentId ? 'Opening lesson…' : lessonAction(lesson)}</button>}
      </article>;
    })}</div>
  </section>;
}
