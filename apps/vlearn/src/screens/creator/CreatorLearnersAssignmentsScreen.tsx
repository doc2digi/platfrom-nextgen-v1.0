import { useEffect, useMemo, useState } from 'react';
import { LessonAssignmentReport } from '../../../../../packages/legacy-shared/src/components/LessonAssignmentReport';
import { Activity, ArrowRight, BookOpen, CheckCircle2, Clock3, Loader2, Search, Send, Users } from 'lucide-react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { fetchCreatorLearnerSessions } from '../../../../../packages/infrastructure/src/client/rbacService';

type CreatorSession = {
  sessionId?: string;
  learnerId?: string;
  learnerName?: string;
  learnerEmail?: string;
  projectId?: string;
  status?: string;
  score?: number;
  timeSpentSeconds?: number;
  lastActivityAt?: number | string;
  completedAt?: number | string;
  createdAt?: number | string;
};

function formatActivity(value: number | string | undefined) {
  const timestamp = new Date(value || 0).getTime();
  return timestamp > 0 ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(timestamp) : 'No activity yet';
}

export function CreatorLearnersAssignmentsScreen() {
  const { projectSummaries: projects } = useProjects();
  const { navigate } = useRouter();
  const [sessions, setSessions] = useState<CreatorSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchCreatorLearnerSessions('all').then((result) => {
      if (!cancelled) setSessions(Array.isArray(result.sessions) ? result.sessions : []);
    }).catch(() => {
      if (!cancelled) setError('Unable to load learner activity.');
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const projectTitles = useMemo(() => new Map(projects.map((project) => [project.id, project.title])), [projects]);
  const filteredSessions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return sessions.filter((session) => !normalized || [session.learnerName, session.learnerEmail, projectTitles.get(String(session.projectId || ''))].some((value) => String(value || '').toLowerCase().includes(normalized)));
  }, [projectTitles, query, sessions]);
  const uniqueLearners = new Set(sessions.map((session) => session.learnerEmail || session.learnerId).filter(Boolean)).size;
  const passed = sessions.filter((session) => session.status === 'Passed').length;
  const active = sessions.filter((session) => session.status !== 'Passed').length;

  return (
    <section className="mx-auto max-w-6xl space-y-7 p-4 text-[#17231f] sm:p-8" data-testid="creator-learners-assignments-screen">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#c35a23]">Creator workspace</p><h1 className="mt-2 text-3xl font-black tracking-tight">Learners & assignments</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#68736d]">See who is learning, review progress, and share your lessons with more learners.</p></div>
        <button type="button" onClick={() => navigate('/app/projects')} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white hover:bg-[#293b34]"><BookOpen size={15} />View lessons</button>
      </header>

      <LessonAssignmentReport />
      <dl className="grid gap-3 sm:grid-cols-3">{[
        { label: 'Unique learners', value: uniqueLearners, Icon: Users, tone: 'bg-[#edf7f3] text-[#16766a]' },
        { label: 'In progress', value: active, Icon: Activity, tone: 'bg-[#fff5e9] text-[#c35a23]' },
        { label: 'Completed', value: passed, Icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
      ].map(({ label, value, Icon, tone }) => <div key={label} className="rounded-3xl border border-[#e5e1d9] bg-white p-5"><dt className="flex items-center gap-2 text-xs font-bold text-[#68736d]"><span className={`flex h-8 w-8 items-center justify-center rounded-xl ${tone}`}><Icon size={15} /></span>{label}</dt><dd className="mt-3 text-3xl font-black tabular-nums">{value}</dd></div>)}</dl>

      <section className="rounded-3xl border border-[#e5e1d9] bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-extrabold">Learner activity</h2><p className="mt-1 text-xs text-[#68736d]">Activity from learners who opened your published lessons.</p></div><label className="flex min-h-11 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3"><Search size={15} className="text-[#77807b]" /><span className="sr-only">Search learners</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search learner or lesson" className="w-full bg-transparent text-xs outline-none sm:w-56" /></label></div>
        {loading ? <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-[#68736d]"><Loader2 size={18} className="animate-spin" />Loading learner activity…</div> : error ? <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p> : filteredSessions.length ? <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead><tr className="border-b border-[#e8e4dc] text-[#68736d]"><th className="px-3 py-3 font-bold">Learner</th><th className="px-3 py-3 font-bold">Lesson</th><th className="px-3 py-3 font-bold">Status</th><th className="px-3 py-3 font-bold">Score</th><th className="px-3 py-3 font-bold">Last activity</th></tr></thead><tbody>{filteredSessions.map((session, index) => <tr key={session.sessionId || `${session.learnerId}-${session.projectId}-${index}`} className="border-b border-[#f0ede7] last:border-0"><td className="px-3 py-4"><p className="font-extrabold">{session.learnerName || 'Verified learner'}</p><p className="mt-1 text-[#7a837e]">{session.learnerEmail || 'No email recorded'}</p></td><td className="px-3 py-4 font-semibold">{projectTitles.get(String(session.projectId || '')) || 'Published lesson'}</td><td className="px-3 py-4"><span className={`rounded-full px-2.5 py-1 font-bold ${session.status === 'Passed' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{session.status || 'In Progress'}</span></td><td className="px-3 py-4 font-extrabold tabular-nums">{Math.max(0, Math.min(100, Number(session.score) || 0))}%</td><td className="px-3 py-4 text-[#68736d]">{formatActivity(session.completedAt || session.lastActivityAt || session.createdAt)}</td></tr>)}</tbody></table></div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dcd8d0] bg-[#fbfaf7] p-8 text-center"><Users size={22} className="mx-auto text-[#89918c]" /><h3 className="mt-3 text-sm font-extrabold">No learner activity yet</h3><p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#68736d]">Publish a lesson and invite learners. Their progress will appear here after they begin.</p></div>}
      </section>

      <section className="rounded-3xl border border-[#e5e1d9] bg-white p-5 sm:p-6"><div><h2 className="text-lg font-extrabold">Publish and share lessons</h2><p className="mt-1 text-xs text-[#68736d]">Choose a lesson to publish, share, or invite learners.</p></div>{projects.length ? <div className="mt-5 grid gap-3 md:grid-cols-2">{projects.map((project) => { const learnerCount = new Set(sessions.filter((session) => session.projectId === project.id).map((session) => session.learnerEmail || session.learnerId).filter(Boolean)).size; return <article key={project.id} className="rounded-2xl border border-[#e7e3dc] bg-[#fbfaf7] p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate text-sm font-extrabold">{project.title}</h3><p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#68736d]">{project.description || 'Interactive video lesson'}</p></div><span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#68736d]">{learnerCount} started</span></div><div className="mt-4 flex items-center justify-between"><span className="flex items-center gap-1.5 text-[10px] font-semibold text-[#68736d]"><Clock3 size={13} />Updated {formatActivity(project.updatedTimestamp)}</span><button type="button" onClick={() => navigate(projectRoutes.share(project.id))} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#fc7303] px-3 text-xs font-extrabold text-white hover:bg-[#df6500]"><Send size={13} />Publish & assign</button></div></article>; })}</div> : <div className="mt-5 rounded-2xl border border-dashed border-[#dcd8d0] p-8 text-center"><BookOpen size={22} className="mx-auto text-[#89918c]" /><h3 className="mt-3 text-sm font-extrabold">Create your first lesson</h3><button type="button" onClick={() => navigate('/app/projects/new/source')} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white">Start creating <ArrowRight size={14} /></button></div>}</section>
    </section>
  );
}
