import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Activity, BookOpen, CheckCircle2, ChevronDown, ChevronUp, Clock3, ExternalLink, Filter, GraduationCap, Hash, Loader2, Mail, Search, ShieldCheck, Target, Trash2, UserRound, Users } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { fetchPlatformOverview, deletePlatformLearnerSession, type PlatformOverview } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";

type LearnerActivity = PlatformOverview["learnerActivity"][number];
type SortKey = "recent" | "score-high" | "score-low" | "time-high";

const formatDate = (value: number) => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Not recorded";
const formatDuration = (seconds: number) => {
  const safe = Math.max(0, Math.round(seconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes}m ${safe % 60}s` : `${safe}s`;
};
const normalizeStatus = (status: string) => status.trim().toLowerCase().replaceAll("_", " ");
const statusStyle = (status: string) => {
  const normalized = normalizeStatus(status);
  if (["passed", "completed"].includes(normalized)) return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (["needs review", "failed"].includes(normalized)) return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-sky-50 text-sky-700 ring-sky-200";
};

export function PlatformLearnerActivityScreen() {
  const { navigate } = useRouter();
  const [activity, setActivity] = useState<PlatformOverview["learnerActivity"]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState<SortKey>("recent");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingActivity, setDeletingActivity] = useState<LearnerActivity | null>(null);

  const load = async () => {
    setLoading(true); setError(null);
    try { setActivity((await fetchPlatformOverview()).learnerActivity); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load learner activity."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const statuses = useMemo(() => [...new Set(activity.map((item) => normalizeStatus(item.status)))].sort(), [activity]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return activity.filter((item) => {
      const matches = !term || `${item.learnerName} ${item.learnerEmail} ${item.lessonTitle} ${item.status} ${item.deploymentId} ${item.sessionId}`.toLowerCase().includes(term);
      return matches && (status === "all" || normalizeStatus(item.status) === status);
    }).sort((a, b) => sort === "score-high" ? b.score - a.score : sort === "score-low" ? a.score - b.score : sort === "time-high" ? b.timeSpentSeconds - a.timeSpentSeconds : b.lastActivityAt - a.lastActivityAt);
  }, [activity, query, sort, status]);

  const metrics = useMemo(() => ({
    uniqueLearners: new Set(activity.map((item) => item.learnerId || item.learnerEmail.toLowerCase() || item.sessionId)).size,
    completed: activity.filter((item) => ["passed", "completed"].includes(normalizeStatus(item.status))).length,
    avgScore: activity.length ? Math.round(activity.reduce((sum, item) => sum + item.score, 0) / activity.length) : 0,
    totalSeconds: activity.reduce((sum, item) => sum + item.timeSpentSeconds, 0),
  }), [activity]);

  return <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8" data-testid="platform-learner-activity-screen">
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="overflow-hidden rounded-[2rem] bg-[#17231f] p-6 text-white shadow-xl sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div><span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#a8ded1]"><ShieldCheck size={13} /> Platform administration</span><h1 className="mt-3 text-3xl font-black tracking-tight">Learner activity</h1><p className="mt-2 max-w-xl text-sm leading-6 text-white/65">Monitor learner progress, engagement, and performance across every published lesson.</p></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:min-w-[520px]"><Metric label="Learners" value={String(metrics.uniqueLearners)} icon={<Users size={15} />} /><Metric label="Completed" value={String(metrics.completed)} icon={<CheckCircle2 size={15} />} /><Metric label="Avg. score" value={`${metrics.avgScore}%`} icon={<Target size={15} />} /><Metric label="Watch time" value={formatDuration(metrics.totalSeconds)} icon={<Clock3 size={15} />} /></div>
        </div>
      </header>

      <section className="rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div><p className="text-sm font-extrabold">Session directory</p><p className="mt-0.5 text-xs text-[#69746e]">{filtered.length} of {activity.length} sessions shown</p></div>
          <div className="grid gap-2 sm:grid-cols-[minmax(240px,1fr)_160px_160px]">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]"><Search size={14} /><input aria-label="Search learner activity" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search learner, lesson or ID" className="min-w-0 flex-1 bg-transparent text-xs text-[#17231f] outline-none" /></label>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]"><Filter size={14} /><select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)} className="min-w-0 flex-1 bg-transparent text-xs font-bold text-[#3c4a43] outline-none"><option value="all">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{item.replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}</select></label>
            <select aria-label="Sort learner activity" value={sort} onChange={(event) => setSort(event.target.value as SortKey)} className="h-10 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-xs font-bold text-[#3c4a43] outline-none"><option value="recent">Most recent</option><option value="score-high">Highest score</option><option value="score-low">Lowest score</option><option value="time-high">Most time spent</option></select>
          </div>
        </div>
      </section>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>}
      {loading ? <LoadingState /> : filtered.length === 0 ? <EmptyState hasFilters={Boolean(query || status !== "all")} onClear={() => { setQuery(""); setStatus("all"); }} /> : <section className="space-y-3" aria-label="Learner sessions">
        {filtered.map((item) => {
          const expanded = expandedId === item.sessionId;
          const accuracy = item.answerCount ? Math.round((item.correctAnswerCount / item.answerCount) * 100) : null;
          return <article key={item.sessionId} className={`overflow-hidden rounded-3xl border bg-white shadow-sm transition ${expanded ? "border-[#8dc7b7] ring-2 ring-[#dceee8]" : "border-[#e6e2db]"}`}>
            <div className="grid gap-4 p-5 xl:grid-cols-[minmax(260px,1.3fr)_minmax(420px,1fr)_auto] xl:items-center">
              <div className="flex min-w-0 items-start gap-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e8f3ef] text-[#16766a]"><UserRound size={20} /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-sm font-black">{item.learnerName || "Unnamed learner"}</h2><span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ring-1 ${statusStyle(item.status)}`}>{normalizeStatus(item.status)}</span></div><p className="mt-1 truncate text-xs text-[#69746e]">{item.learnerEmail || "Email unavailable"}</p><p className="mt-1 flex items-center gap-1 truncate text-[11px] font-bold text-[#3f5149]"><BookOpen size={12} /> {item.lessonTitle || "Untitled lesson"}</p></div></div>
              <div className="grid grid-cols-3 gap-2"><SessionStat label={item.scoreFinal ? "Total score" : "Current score"} value={`${item.score}%`} accent={item.score >= 75} /><SessionStat label="Time spent" value={formatDuration(item.timeSpentSeconds)} /><SessionStat label="Last active" value={item.lastActivityAt ? new Date(item.lastActivityAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "Unknown"} /></div>
              <div className="flex flex-wrap gap-2 xl:justify-end"><button type="button" onClick={() => setExpandedId(expanded ? null : item.sessionId)} aria-expanded={expanded} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#17231f] px-3 text-[11px] font-extrabold text-white hover:bg-[#263a33]">{expanded ? "Hide details" : "View details"}{expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</button><button type="button" onClick={() => navigate(`/embed/${encodeURIComponent(item.deploymentId)}` as never)} disabled={!item.deploymentId} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#dedbd4] bg-white px-3 text-[11px] font-extrabold text-[#3c4a43] hover:bg-[#f6f4ef] disabled:cursor-not-allowed disabled:opacity-50">Lesson <ExternalLink size={13} /></button></div>
            </div>
            {expanded && <div className="border-t border-[#e9e6df] bg-[#fbfaf7] p-5 sm:p-6"><div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
              <div><h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-[#54635c]"><GraduationCap size={14} /> Learner & progress</h3><dl className="mt-3 grid gap-3 sm:grid-cols-2"><Detail label="Learner name" value={item.learnerName || "Unnamed learner"} icon={<UserRound size={14} />} /><Detail label="Email address" value={item.learnerEmail || "Not available"} icon={<Mail size={14} />} /><Detail label="Started" value={formatDate(item.startedAt)} icon={<Activity size={14} />} /><Detail label="Completed" value={item.completedAt ? `${formatDate(item.completedAt)}${item.completedAtEstimated ? " (estimated)" : ""}` : "Not completed"} icon={<CheckCircle2 size={14} />} /><Detail label="Checkpoints completed" value={String(item.checkpointCount ?? item.answerCount)} icon={<Target size={14} />} />{item.answerCount > 0 && <Detail label="Graded answers" value={`${item.correctAnswerCount} correct of ${item.answerCount} (${accuracy}%)`} icon={<Target size={14} />} />}<Detail label="Total time" value={formatDuration(item.timeSpentSeconds)} icon={<Clock3 size={14} />} /></dl></div>
              <div><h3 className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-[#54635c]"><Hash size={14} /> Session metadata</h3><dl className="mt-3 space-y-2"><Metadata label="Session ID" value={item.sessionId} /><Metadata label="Learner ID" value={item.learnerId || "Not available"} /><Metadata label="Deployment ID" value={item.deploymentId || "Not available"} /><Metadata label="Project ID" value={item.projectId || "Not available"} /><Metadata label="Organization ID" value={item.organizationId || "Individual / not available"} /></dl></div>
            </div><div className="mt-5 flex flex-col gap-3 border-t border-[#e5e1da] pt-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-[11px] text-[#727c77]">Last activity: <strong className="text-[#394940]">{formatDate(item.lastActivityAt)}</strong></p><button type="button" onClick={() => setDeletingActivity(item)} className="inline-flex h-9 items-center justify-center gap-1.5 self-start rounded-xl border border-rose-200 bg-white px-3 text-[11px] font-extrabold text-rose-700 hover:bg-rose-50"><Trash2 size={13} /> Delete session</button></div></div>}
          </article>;
        })}
      </section>}
    </div>
    <PlatformDeleteModal open={Boolean(deletingActivity)} title={`Delete ${deletingActivity?.learnerName || "learner"} activity?`} description={`This permanently removes the learner session for ${deletingActivity?.lessonTitle || "this lesson"}, including its recorded progress, score, and answers.`} onClose={() => setDeletingActivity(null)} onConfirm={async (reason) => { if (!deletingActivity) return; await deletePlatformLearnerSession(deletingActivity.sessionId, reason); setDeletingActivity(null); setExpandedId(null); await load(); }} />
  </main>;
}

function Metric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) { return <div className="rounded-2xl border border-white/10 bg-white/[0.07] p-3"><div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-white/55">{icon}{label}</div><p className="mt-1 truncate text-lg font-black text-white">{value}</p></div>; }
function SessionStat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) { return <div className="rounded-xl bg-[#f7f5f1] px-3 py-2"><p className="text-[9px] font-black uppercase tracking-wide text-[#88908c]">{label}</p><p className={`mt-0.5 truncate text-xs font-black ${accent ? "text-emerald-700" : "text-[#34433c]"}`}>{value}</p></div>; }
function Detail({ label, value, icon }: { label: string; value: string; icon: ReactNode }) { return <div className="rounded-2xl border border-[#e5e1da] bg-white p-3"><dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#88908c]">{icon}{label}</dt><dd className="mt-1 break-words text-xs font-extrabold text-[#2c3c35]">{value}</dd></div>; }
function Metadata({ label, value }: { label: string; value: string }) { return <div className="grid gap-1 rounded-xl border border-[#e5e1da] bg-white px-3 py-2 sm:grid-cols-[110px_1fr]"><dt className="text-[10px] font-black uppercase tracking-wide text-[#88908c]">{label}</dt><dd className="break-all font-mono text-[10px] font-bold text-[#405148]">{value}</dd></div>; }
function LoadingState() { return <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]"><Loader2 size={16} className="mr-2 animate-spin" /> Loading learner activity...</div>; }
function EmptyState({ hasFilters, onClear }: { hasFilters: boolean; onClear: () => void }) { return <div className="rounded-3xl border border-dashed border-[#d9d5ce] bg-white p-12 text-center"><Activity size={24} className="mx-auto text-[#a2a7a4]" /><p className="mt-3 text-sm font-bold">No learner activity found</p><p className="mt-1 text-xs text-[#858c87]">{hasFilters ? "No sessions match the current search and filters." : "Verified learner sessions will appear here as lessons are taken."}</p>{hasFilters && <button type="button" onClick={onClear} className="mt-4 rounded-xl bg-[#17231f] px-4 py-2 text-xs font-extrabold text-white">Clear filters</button>}</div>; }
