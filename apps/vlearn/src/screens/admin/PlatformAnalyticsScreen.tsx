import { LearnerAnalytics } from '../../components/analytics/LearnerAnalytics';
import type { InteractionEvent } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
import { Interactions } from '../../components/analytics/InteractionExplorer';
export { Interactions } from '../../components/analytics/InteractionExplorer';
import { LessonInteractionSummary } from '../../components/analytics/LessonInteractionSummary';
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Building2, Clock3, Download, Layers3, Loader2, MousePointerClick, RefreshCw, Search, Target, TrendingUp, Users } from 'lucide-react';
import { fetchPlatformOverview, type PlatformOverview } from '../../../../../packages/infrastructure/src/client/platformAdminService';
import { fetchCreatorInteractionEvents } from '../../../../../packages/infrastructure/src/client/rbacService';
import { AssessmentRecordsPanel } from './AssessmentRecordsPanel';

type ActivityRecord = PlatformOverview['learnerActivity'][number];
type Tab = 'overview' | 'learners' | 'lessons' | 'organizations' | 'interactions' | 'assessments';
type Range = '7d' | '30d' | 'all';


const isComplete = (session: ActivityRecord) => ['passed', 'completed'].includes(session.status.toLowerCase());
const formatDuration = (seconds: number) => seconds >= 3600 ? `${Math.floor(seconds / 3600)}h ${Math.round(seconds % 3600 / 60)}m` : `${Math.round(seconds / 60)}m`;
const formatDate = (value: number) => value ? new Date(value).toLocaleString() : 'Not recorded';
const scoreTone = (score: number) => score >= 75 ? 'text-emerald-700' : score >= 50 ? 'text-amber-700' : 'text-rose-700';

export function PlatformAnalyticsScreen() {
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [events, setEvents] = useState<InteractionEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [range, setRange] = useState<Range>('30d');
  const [query, setQuery] = useState('');
  const [organizationId, setOrganizationId] = useState('all');
  const [lessonId, setLessonId] = useState('all');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true; setLoading(true); setError('');
    Promise.all([fetchPlatformOverview(), fetchCreatorInteractionEvents(undefined, lessonId === 'all' ? undefined : lessonId, true).catch(() => null)])
      .then(([nextOverview, nextEvents]) => { if (active) { setOverview(nextOverview); setEvents((nextEvents?.events || []) as InteractionEvent[]); if (!nextEvents) setError('Checkpoint activity could not be loaded. Try Refresh.'); } })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load platform analytics.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, lessonId]);

  const rangeStart = range === 'all' ? 0 : Date.now() - (range === '7d' ? 7 : 30) * 86_400_000;
  const sessions = useMemo(() => (overview?.learnerActivity || []).filter((item) => {
    const text = `${item.learnerName} ${item.learnerEmail} ${item.lessonTitle}`.toLowerCase();
    return item.lastActivityAt >= rangeStart && (organizationId === 'all' || item.organizationId === organizationId) && (lessonId === 'all' || item.deploymentId === lessonId) && (!query.trim() || text.includes(query.trim().toLowerCase()));
  }), [lessonId, organizationId, overview, query, rangeStart]);
  const enrichedEvents = useMemo(() => events.map(event => {
    const session = overview?.learnerActivity.find(item => event.sessionId ? item.sessionId === event.sessionId : item.deploymentId === event.deploymentId && (event.learnerId ? item.learnerId === event.learnerId : Boolean(event.learnerEmail) && item.learnerEmail === event.learnerEmail));
    const lessonSession = session || overview?.learnerActivity.find(item => item.deploymentId === event.deploymentId);
    return { ...event, projectId: event.projectId || lessonSession?.projectId, learnerId: event.learnerId || session?.learnerId, learnerName: event.learnerName || session?.learnerName, learnerEmail: event.learnerEmail || session?.learnerEmail, lessonTitle: lessonSession?.lessonTitle || overview?.publishedLessons.find(item => item.deploymentId === event.deploymentId)?.title || event.projectId || 'Unavailable lesson' };
  }), [events, overview]);
  const filteredEvents = useMemo(() => enrichedEvents.filter((item) => Number(item.recordedAt || 0) >= rangeStart && (organizationId === 'all' || item.orgId === organizationId) && (lessonId === 'all' || item.deploymentId === lessonId) && (!query.trim() || `${item.learnerName || ''} ${item.learnerEmail || ''} ${item.lessonTitle || ''} ${item.revision?.question || item.interactionType || ''}`.toLowerCase().includes(query.trim().toLowerCase()))), [enrichedEvents, lessonId, organizationId, query, rangeStart]);
  const uniqueLearners = new Set(sessions.map((item) => item.learnerId || item.learnerEmail)).size;
  const averageScore = sessions.length ? Math.round(sessions.reduce((sum, item) => sum + item.score, 0) / sessions.length) : 0;
  const passed = sessions.filter((item) => isComplete(item)).length;
  const totalTime = sessions.reduce((sum, item) => sum + item.timeSpentSeconds, 0);

  const allLearnerSessions = (overview?.learnerActivity || []).filter(item => (organizationId === 'all' || item.organizationId === organizationId) && (lessonId === 'all' || item.deploymentId === lessonId));
  const learnerEvents = enrichedEvents.filter(item => Number(item.recordedAt || 0) >= rangeStart && (organizationId === 'all' || item.orgId === organizationId) && (lessonId === 'all' || item.deploymentId === lessonId));
  const lessonRows = useMemo(() => {
    const grouped = new Map<string, { deploymentId: string; projectId?: string; title: string; publisherName?: string; versionLabel?: string; deploymentIds: string[] }>();
    for (const lesson of overview?.publishedLessons || []) {
      const key = lesson.projectId || lesson.deploymentId;
      const group = grouped.get(key) || { ...lesson, deploymentIds: [] };
      group.deploymentIds.push(lesson.deploymentId); grouped.set(key, group);
    }
    for (const session of sessions) {
      const key = session.projectId || session.deploymentId;
      if (!grouped.has(key)) grouped.set(key, {deploymentId:session.deploymentId, projectId:session.projectId, title:session.lessonTitle, deploymentIds:[session.deploymentId]});
    }
    return [...grouped.values()].map(lesson => {
      const rows = sessions.filter(item => lesson.projectId ? item.projectId === lesson.projectId : lesson.deploymentIds.includes(item.deploymentId));
      return { ...lesson, sessions:rows.length, learners:new Set(rows.map(item => item.learnerId || item.learnerEmail)).size,
        average: rows.length ? Math.round(rows.reduce((sum,item) => sum + item.score, 0) / rows.length) : 0,
        passRate: rows.length ? Math.round(rows.filter(isComplete).length / rows.length * 100) : 0,
        active: rows.reduce((sum,item) => sum + item.timeSpentSeconds, 0) };
    }).filter(item => lessonId === 'all' || item.deploymentIds.includes(lessonId) || sessions.some(session => session.deploymentId === lessonId && session.projectId === item.projectId)).sort((a,b) => b.sessions - a.sessions);
  }, [overview, sessions, lessonId]);

  const organizationRows = useMemo(() => (overview?.organizations || []).map((organization) => { const rows = sessions.filter((item) => item.organizationId === organization.id); return { ...organization, sessions: rows.length, learners: new Set(rows.map((item) => item.learnerId || item.learnerEmail)).size, lessons: new Set(rows.map((item) => item.deploymentId)).size, average: rows.length ? Math.round(rows.reduce((sum, item) => sum + item.score, 0) / rows.length) : 0 }; }).filter((item) => organizationId === 'all' || item.id === organizationId).sort((a, b) => b.sessions - a.sessions), [organizationId, overview, sessions]);

  const exportCsv = () => {
    const rows = [['Learner', 'Email', 'Organization', 'Lesson', 'Score', 'Status', 'Time seconds', 'Last activity'], ...sessions.map((item) => [item.learnerName, item.learnerEmail, item.organizationId || 'Individual', item.lessonTitle, item.score, item.status, item.timeSpentSeconds, item.lastActivityAt ? new Date(item.lastActivityAt).toISOString() : ''])];
    const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `vlearn-platform-analytics-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  const tabs: Array<[Tab, string]> = [['overview', 'Overview'], ['learners', 'Individual learners'], ['lessons', 'Lessons'], ['organizations', 'Organizations'], ['interactions', 'Interactions'], ['assessments', 'Assessments']];
  return <main className="min-h-screen bg-[#f6f3ee]"><div className="mx-auto max-w-[1480px] space-y-5 overflow-x-hidden px-4 pb-24 pt-5 text-[#17231f] sm:px-6 sm:pt-7 lg:px-8">
    <header className="overflow-hidden rounded-[28px] border border-[#e9ded1] bg-[radial-gradient(circle_at_90%_0%,#ffe1c7_0%,transparent_28rem),linear-gradient(125deg,#fffaf5_0%,#f2faf7_100%)] p-5 shadow-[0_18px_50px_rgba(67,46,27,0.08)] sm:p-7">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between"><div className="max-w-3xl"><span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white/80 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-orange-700"><TrendingUp size={13}/>Platform analytics</span><h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">Understand the whole platform. Support every learner.</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#68736e]">Explore platform-wide performance and drill down into organizations, lessons, individual learner journeys, interactions, assessments, and certificates.</p></div><div className="flex flex-wrap gap-2"><button onClick={() => setReload((value) => value + 1)} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-white px-3 text-xs font-bold text-[#4f5954] hover:bg-[#faf8f4] disabled:opacity-50"><RefreshCw size={14} className={loading ? 'animate-spin' : ''}/>Refresh</button><button onClick={exportCsv} disabled={!sessions.length} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#17231f] px-4 text-xs font-bold text-white shadow-sm disabled:opacity-45"><Download size={14}/>Export data</button></div></div>
      <div className="mt-6 border-t border-[#e7ddd2] pt-4"><nav className="flex gap-1 overflow-x-auto rounded-xl border border-[#dedbd4] bg-white p-1" aria-label="Platform analytics sections">{tabs.map(([value, label]) => <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)} className={`min-h-10 shrink-0 rounded-lg px-4 text-xs font-extrabold transition ${tab === value ? 'bg-[#17231f] text-white shadow-sm' : 'text-[#68736e] hover:bg-[#f6f4f0]'}`}>{label}</button>)}</nav>
        <div className="mt-3 flex flex-col gap-2 xl:flex-row"><label className="flex h-11 min-w-56 flex-1 items-center gap-2 rounded-xl border border-[#dedbd4] bg-white px-3"><Search size={14} className="text-[#8a918d]"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search learner, email, lesson or interaction" className="w-full bg-transparent text-xs outline-none"/></label><label className="flex h-11 items-center gap-2 rounded-xl border border-[#dedbd4] bg-white px-3 text-xs"><Building2 size={14} className="text-orange-600"/><select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} className="min-w-0 flex-1 bg-transparent font-bold outline-none"><option value="all">All organizations</option>{overview?.organizations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="flex h-11 items-center gap-2 rounded-xl border border-[#dedbd4] bg-white px-3 text-xs"><Layers3 size={14} className="text-orange-600"/><select value={lessonId} onChange={(event) => setLessonId(event.target.value)} className="max-w-52 bg-transparent font-bold outline-none"><option value="all">All lessons</option>{overview?.publishedLessons.map((item) => <option key={item.deploymentId} value={item.deploymentId}>{item.title}</option>)}</select></label><div className="flex rounded-xl border border-[#dedbd4] bg-white p-1">{(['7d', '30d', 'all'] as Range[]).map((item) => <button key={item} onClick={() => setRange(item)} className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-extrabold ${range === item ? 'bg-[#fc7303] text-white' : 'text-[#737b78]'}`}>{item === '7d' ? '7 days' : item === '30d' ? '30 days' : 'All time'}</button>)}</div></div>
      </div>
    </header>
    {error && <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>}
    {loading ? <div className="flex justify-center rounded-3xl border bg-white p-14 text-xs font-bold"><Loader2 size={16} className="mr-2 animate-spin"/>Loading platform analytics…</div> : <>
      {tab === 'overview' && <Overview metrics={{ organizations: overview?.summary.organizations || 0, lessons: overview?.summary.publishedDeployments || 0, sessions: sessions.length, learners: uniqueLearners, score: averageScore, passRate: sessions.length ? Math.round(passed / sessions.length * 100) : 0, time: totalTime, interactions: filteredEvents.length }} lessons={lessonRows.slice(0, 6)} organizations={organizationRows.slice(0, 6)}/>}
      {tab === 'learners' && <><p className="text-xs text-slate-600">Saved lesson progress includes all recorded sessions. The date range applies to answer history, so inactive learners remain visible.</p><LearnerAnalytics key={`${organizationId}:${lessonId}:${query}`} sessions={allLearnerSessions} events={learnerEvents} query={query} eventError={error}/></>}
      {tab === 'lessons' && <Lessons rows={lessonRows} events={filteredEvents} error={error}/>}
      {tab === 'organizations' && <Organizations rows={organizationRows}/>}
      {tab === 'interactions' && <Interactions events={filteredEvents}/>}
      {tab === 'assessments' && <AssessmentRecordsPanel/>}
    </>}
  </div></main>;
}

function Overview({ metrics, lessons, organizations }: any) { const cards = [{ label: 'Organizations', value: metrics.organizations, note: `${organizations.length} represented`, icon: Building2, tone: 'bg-orange-50 text-orange-700' }, { label: 'Published lessons', value: metrics.lessons, note: `${lessons.length} with recent activity`, icon: BookOpen, tone: 'bg-emerald-50 text-emerald-700' }, { label: 'Unique learners', value: metrics.learners, note: `${metrics.sessions} verified sessions`, icon: Users, tone: 'bg-sky-50 text-sky-700' }, { label: 'Average score', value: `${metrics.score}%`, note: `${metrics.passRate}% completion rate`, icon: Target, tone: 'bg-violet-50 text-violet-700' }, { label: 'Active learning', value: formatDuration(metrics.time), note: 'Verified time spent', icon: Clock3, tone: 'bg-amber-50 text-amber-700' }, { label: 'Interactions', value: metrics.interactions, note: 'Presented and completed events', icon: MousePointerClick, tone: 'bg-teal-50 text-teal-700' }]; return <><section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">{cards.map(({ label, value, note, icon: Icon, tone }) => <article key={label} className="rounded-2xl border border-[#e7e4dd] bg-white p-4 shadow-[0_10px_28px_rgba(35,42,39,0.04)]"><div className="flex items-start justify-between gap-3"><p className="text-[11px] font-bold text-[#747c78]">{label}</p><span className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon size={16}/></span></div><p className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{value}</p><p className="mt-1 text-[10px] text-[#89908c]">{note}</p></article>)}</section><section className="grid gap-5 lg:grid-cols-2"><Ranked title="Top lessons" rows={lessons.map((item: any) => ({ key: item.deploymentId, label: item.title, value: item.sessions, detail: `${item.learners} learners · ${item.average}% average` }))}/><Ranked title="Organization engagement" rows={organizations.map((item: any) => ({ key: item.id, label: item.name, value: item.sessions, detail: `${item.learners} learners · ${item.lessons} lessons` }))}/></section></>; }
function Ranked({ title, rows }: any) { const max = Math.max(1, ...rows.map((item: any) => item.value)); return <section className="rounded-3xl border border-[#e7e4dd] bg-white p-5 shadow-[0_12px_32px_rgba(35,42,39,0.045)]"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-orange-700">Platform performance</p><h2 className="mt-1 text-lg font-black">{title}</h2><div className="mt-4 space-y-4">{rows.length ? rows.map((item: any) => <div key={item.key}><div className="flex justify-between gap-3 text-xs"><span className="truncate font-bold">{item.label}<small className="ml-2 text-[#8a918d]">{item.detail}</small></span><strong>{item.value}</strong></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#eceeea]"><div className="h-full rounded-full bg-gradient-to-r from-[#fc7303] to-[#f4a261]" style={{ width: `${Math.max(5, item.value / max * 100)}%` }}/></div></div>) : <Empty/>}</div></section>; }

function Lessons({ rows, events, error }: { rows: any[]; events: InteractionEvent[]; error: string }) {
  return <div className="space-y-3">{rows.length ? rows.map(item => {
    const lessonEvents = events.filter(event => item.projectId ? event.projectId === item.projectId : item.deploymentIds.includes(event.deploymentId));
    return <article key={item.projectId || item.deploymentId} className="rounded-3xl border bg-white p-5">
      <h2 className="text-base font-black">{item.title}</h2>
      <p className="mt-1 text-xs text-[#78817c]">{item.publisherName}</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5"><Stat label="Learners" value={item.learners}/><Stat label="Sessions" value={item.sessions}/><Stat label="Avg score" value={`${item.average}%`} tone={scoreTone(item.average)}/><Stat label="Completion rate" value={`${item.passRate}%`}/><Stat label="Active" value={formatDuration(item.active)}/></div>
      <details className="mt-4"><summary className="cursor-pointer text-sm font-bold">Interaction insights &middot; {lessonEvents.filter(event => event.event === 'completed').length} submissions</summary><div className="mt-3"><LessonInteractionSummary events={lessonEvents} error={error}/></div></details>
    </article>;
  }) : <Empty/>}</div>;
}

function Organizations({ rows }: any) { return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.length ? rows.map((item: any) => <article key={item.id} className="rounded-3xl border bg-white p-5"><div className="flex justify-between"><Building2 size={19} className="text-[#16766a]"/><span className={`rounded-full px-2 py-1 text-[9px] font-black uppercase ${item.control.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{item.control.status}</span></div><h2 className="mt-3 text-sm font-black">{item.name}</h2><p className="mt-1 text-[10px] text-[#78817c]">{item.adminEmail}</p><div className="mt-4 grid grid-cols-4 gap-2"><Stat label="Learners" value={item.learners}/><Stat label="Lessons" value={item.lessons}/><Stat label="Sessions" value={item.sessions}/><Stat label="Average" value={`${item.average}%`} tone={scoreTone(item.average)}/></div></article>) : <Empty/>}</div>; }

function Stat({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) { return <span className="rounded-xl bg-[#f7f5f1] p-2 text-center"><strong className={`block text-xs ${tone}`}>{value}</strong><small className="text-[9px] text-[#8a918d]">{label}</small></span>; }
function Empty() { return <div className="p-8 text-center text-xs text-[#858c87]">No analytics data matches the selected filters.</div>; }
