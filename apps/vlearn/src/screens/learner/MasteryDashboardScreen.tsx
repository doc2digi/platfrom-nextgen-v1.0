import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, RefreshCw, Target } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getLearnerMastery, type LessonMastery } from '../../../../../packages/infrastructure/src/client/masteryService';

export function MasteryDashboardScreen() {
  const { user, accountAccess } = useAuth();
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<LessonMastery[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const selectedLesson = lessons.find(lesson => lesson.deploymentId === selected);
  const concepts = selectedLesson?.concepts || [];
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    getLearnerMastery().then(({lessons: next}) => {
      if (!live) return;
      setLessons(next);
      setSelected(current => next.some(lesson => lesson.deploymentId === current)
        ? current : '');
    }).catch(reason => { if (live) setError(reason.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [user?.uid, accountAccess.orgId, reload]);
  const labels = { 'needs-practice': 'Needs practice', developing: 'Developing', mastered: 'Mastered' };
  return <section className="mx-auto max-w-6xl space-y-5 p-4 text-[#25332b] sm:p-7">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">YOUR LEARNING</p><h1 className="mt-2 text-3xl font-black">Video Lesson Mastery</h1><p className="mt-2 text-sm text-slate-500">Choose a lesson to see what you understand and what to practise next.</p></div><button className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold" onClick={() => setReload(value => value + 1)}><RefreshCw size={16} />Refresh progress</button></header>
    {loading ? <p role="status">Loading lessons...</p> : error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{error}</p> : !selectedLesson ? (
      <section aria-labelledby="mastery-lesson-list" className="rounded-2xl border bg-white p-4 sm:p-5">
        <h2 id="mastery-lesson-list" className="text-lg font-bold">Your lessons</h2>
        {lessons.length ? <ul className="mt-2 divide-y">{lessons.map(lesson => <li key={lesson.deploymentId}>
          <button type="button" onClick={() => setSelected(lesson.deploymentId)} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-emerald-50">
            <BookOpen size={18} aria-hidden="true" className="shrink-0 text-emerald-700" />
            <span className="min-w-0 flex-1 break-words"><span className="block font-semibold">{lesson.title}</span>
              {lesson.versionLabel && <span className="text-xs text-slate-600">Version {lesson.versionLabel}</span>}
            </span>
            <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-500" />
          </button>
        </li>)}</ul> : <p className="mt-2 text-sm text-slate-600">Start a lesson to see it here.</p>}
      </section>
    ) : <>
      <div className="space-y-2">
        <button type="button" onClick={() => setSelected('')} className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-emerald-800 hover:underline"><ArrowLeft size={16} aria-hidden="true" />All lessons</button>
        <h2 className="break-words text-xl font-bold">{selectedLesson.title}</h2>
        {selectedLesson.versionLabel && <p className="text-sm text-slate-600">Version {selectedLesson.versionLabel}</p>}
      </div>
      {concepts.length > 0 && <p className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-900">Progress uses your first answer to each practice question. Hints are recorded separately. Mastered means at least five answers, 80% correct without hints, and a correct advanced answer. This is a practice estimate, not a certification result.</p>}
      {concepts.length > 0 && <div className="grid gap-3 sm:grid-cols-3">{(['needs-practice', 'developing', 'mastered'] as const).map(status => <div key={status} className="rounded-2xl border bg-white p-5"><p className="text-sm text-slate-500">{labels[status]}</p><strong className="mt-2 block text-3xl">{concepts.filter(concept => concept.status === status).length}</strong></div>)}</div>}
      {!concepts.length ? <div className="rounded-2xl border border-dashed bg-white p-8 text-center"><Target className="mx-auto text-emerald-700" /><h2 className="mt-3 text-lg font-bold">Your progress starts with practice</h2><p className="mt-2 text-sm text-slate-500">Complete a checkpoint with concept tags in this lesson to build its mastery record.</p></div> : <div className="grid gap-4 sm:grid-cols-2">{concepts.map(concept => <article key={concept.key} className="rounded-2xl border bg-white p-5"><div className="flex items-start justify-between gap-3"><h2 className="text-lg font-bold">{concept.concept}</h2><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${concept.status === 'mastered' ? 'bg-emerald-100 text-emerald-800' : concept.status === 'needs-practice' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>{labels[concept.status]}</span></div><label className="mt-4 block text-sm">First-answer accuracy: {concept.accuracy}%<progress aria-label={`${concept.concept} accuracy`} className="mt-2 h-2 w-full accent-emerald-700" value={concept.accuracy} max={100} /></label><p className="mt-3 text-xs text-slate-500">{concept.correct}/{concept.attempts} correct · {concept.hintUses} with hints · {concept.advancedCorrect} advanced without hints</p><p className="mt-2 text-sm">{concept.status === 'needs-practice' ? 'Review the explanation and start with beginner practice.' : concept.status === 'developing' ? 'Build consistency, then try an advanced question.' : 'Keep applying this concept in new situations.'}</p></article>)}</div>}
    </>}
    <button onClick={() => navigate(accountAccess.scope === 'organization' ? '/app/org/learn' : '/app/learn')} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#fc7303] px-4 text-sm font-bold text-white"><BookOpen size={16} />Find a lesson to practise</button>
  </section>;
}
