import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../app/providers/AuthProvider';
import { fetchLessonAssignmentReport, type AssignmentReport } from '../../../infrastructure/src/client/lessonAssignmentReportService';

export function LessonAssignmentReport({ initiallyOpen = true }: { initiallyOpen?: boolean }) {
  const { user, accountAccess } = useAuth();
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [report, setReport] = useState<AssignmentReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [creator, setCreator] = useState('');
  const [view, setView] = useState<'lessons' | 'learners'>('lessons');
  const [visible, setVisible] = useState(20);
  useEffect(() => {
    setReport(null); setError('');
    if (!expanded) return;
    let active = true; setLoading(true); setError('');
    fetchLessonAssignmentReport().then(value => { if (active) setReport(value); })
      .catch(reason => { if (active) { setReport(null); setError(reason instanceof Error ? reason.message : 'Unable to load assignments.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, expanded, user?.uid, accountAccess.role, accountAccess.orgId]);
  useEffect(() => { setVisible(20); }, [query, creator, view]);
  const creators = useMemo(() => [...new Map((report?.lessons || []).map(lesson => [lesson.creatorUid, lesson.creatorName])).entries()], [report]);
  const lessons = useMemo(() => (report?.lessons || []).filter(lesson => !creator || lesson.creatorUid === creator), [report, creator]);
  const term = query.trim().toLowerCase();
  const filtered = lessons.filter(lesson => [lesson.title, lesson.creatorName, lesson.organizationName, ...lesson.learners.flatMap(row => [row.name, row.email])].join(' ').toLowerCase().includes(term));
  const learners = useMemo(() => {
    const grouped = new Map<string, { name: string; email: string; lessons: { lesson: typeof lessons[number]; status: string; assignedBy: string }[] }>();
    for (const lesson of lessons) for (const row of lesson.learners) {
      const key = `${lesson.organizationId}:${row.uid || row.email}`;
      const entry = grouped.get(key) || { name: row.name, email: row.email, lessons: [] };
      entry.lessons.push({ lesson, status: row.status, assignedBy: row.assignedBy }); grouped.set(key, entry);
    }
    return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [lessons]);
  const filteredLearners = learners.filter(row => [row.name, row.email, ...row.lessons.map(({ lesson }) => `${lesson.title} ${lesson.creatorName}`)].join(' ').toLowerCase().includes(term));
  const total = view === 'lessons' ? filtered.length : filteredLearners.length;
  return <section aria-label="Lesson assignment report" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Lesson assignments</h2><p className="text-sm text-slate-600">{report?.scope === 'platform' ? 'All creators and organizations.' : report?.scope === 'organization' ? 'All creators in your organization.' : 'Lesson counts, assigned learners, and assignment sources.'} Students appear here before they start learning.</p></div><button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)} className="rounded-xl border px-3 py-2">{expanded ? 'Hide assignment report' : 'View assignment report'}</button>{expanded && <button type="button" disabled={loading} onClick={() => setReload(value => value + 1)} className="rounded-xl border px-3 py-2">Refresh assignments</button>}</div>
    {expanded && <>
    <p className="text-xs text-slate-500">Counts are per published lesson version. Pending invitations are shown separately. Open library access does not count as an assignment.</p>
    <div className="flex flex-wrap gap-3"><button type="button" aria-pressed={view === 'lessons'} onClick={() => setView('lessons')} className="rounded-xl border px-3 py-2">By lesson</button><button type="button" aria-pressed={view === 'learners'} onClick={() => setView('learners')} className="rounded-xl border px-3 py-2">By learner</button><input aria-label="Search lesson assignments" placeholder="Search lesson, creator or learner" value={query} onChange={event => setQuery(event.target.value)} className="min-w-0 flex-1 rounded-xl border px-3 py-2" />{report?.scope !== 'creator' && <select aria-label="Filter assignment creator" value={creator} onChange={event => setCreator(event.target.value)} className="rounded-xl border px-3 py-2"><option value="">All creators</option>{creators.map(([uid, name]) => <option key={uid} value={uid}>{name}</option>)}</select>}</div>
    {loading ? <p role="status">Loading assignments…</p> : error ? <p role="alert">{error} Use Refresh assignments to retry.</p> : <>
      {view === 'lessons' ? filtered.slice(0, visible).map(lesson => <details key={lesson.deploymentId} className="rounded-xl border p-3"><summary className="cursor-pointer"><strong>{lesson.title}</strong> · Version {lesson.versionLabel} · {lesson.assignedCount} assigned · {lesson.invitedCount} pending invitations<p className="mt-1 text-sm text-slate-600">Creator: {lesson.creatorName}{lesson.organizationId ? ` · Organization: ${lesson.organizationName || 'Organization unavailable'}` : ' · Individual workspace'} · {lesson.status}</p></summary><div className="mt-3 overflow-x-auto">{lesson.learners.length ? <table className="w-full min-w-[560px] text-left text-sm"><thead><tr><th className="p-2">Learner</th><th className="p-2">Access</th><th className="p-2">Assigned / invited by</th><th className="p-2">Date</th></tr></thead><tbody>{lesson.learners.map(row => <tr key={row.email || row.uid}><td className="p-2">{row.name}<div className="text-xs text-slate-500">{row.email}</div></td><td className="p-2">{row.status === 'assigned' ? 'Assigned' : 'Invitation pending'}</td><td className="p-2">{row.assignedBy}</td><td className="p-2">{row.assignedAt ? new Date(row.assignedAt).toLocaleDateString() : 'Date unavailable'}</td></tr>)}</tbody></table> : <p>No assigned learners or active invitations.</p>}</div></details>) : filteredLearners.slice(0, visible).map((row, index) => <details key={`${row.email}-${index}`} className="rounded-xl border p-3"><summary className="cursor-pointer"><strong>{row.name}</strong> · {row.email} · {row.lessons.filter(item => item.status === 'assigned').length} assigned lesson versions</summary><ul className="mt-3 space-y-2">{row.lessons.map(({ lesson, status, assignedBy }) => <li key={lesson.deploymentId}>{lesson.title} · Version {lesson.versionLabel} · Creator: {lesson.creatorName} · {status === 'assigned' ? 'Assigned' : 'Invitation pending'} · By {assignedBy}</li>)}</ul></details>)}
      {!total && <p>No {view === 'lessons' ? 'lessons' : 'learners'} match this view.</p>}
      {total > visible && <button type="button" onClick={() => setVisible(value => value + 20)} className="rounded-xl border px-3 py-2">Show more {view} ({total - visible} remaining)</button>}
    </>}
    </>}
  </section>;
}
