import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, BookOpen, Building2, CircleAlert, Layers, Loader2, RefreshCw, ShieldCheck, Users, Webhook } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { fetchPlatformOverview, fetchVideoProxyAllowedHosts, updateVideoProxyAllowedHosts, type PlatformOverview } from '../../../../../packages/infrastructure/src/client/platformAdminService';

function formatDate(value: number): string {
  if (!value) return 'Not recorded';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function PlatformSuperAdminScreen() {
  const { navigate } = useRouter();
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [proxyHosts, setProxyHosts] = useState('');
  const [proxyReason, setProxyReason] = useState('');
  const [savingProxyHosts, setSavingProxyHosts] = useState(false);

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setOverview(await fetchPlatformOverview());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load platform overview.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { void load(); void fetchVideoProxyAllowedHosts().then((hosts) => setProxyHosts(hosts.join(', '))).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load video proxy settings.')); }, []);

  const saveProxyHosts = async () => {
    if (!proxyReason.trim()) { setError('Enter a reason before changing the media-host allowlist.'); return; }
    setSavingProxyHosts(true); setError(null);
    try {
      const hosts = proxyHosts.split(',').map((host) => host.trim()).filter(Boolean);
      setProxyHosts((await updateVideoProxyAllowedHosts(hosts, proxyReason)).join(', '));
      setProxyReason('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save video proxy settings.'); }
    finally { setSavingProxyHosts(false); }
  };

  const summaryCards = useMemo(() => overview ? [
    { label: 'Organizations', value: overview.summary.organizations, note: `${overview.summary.suspendedOrganizations} need attention`, icon: Building2, tone: 'bg-[#fff0e6] text-[#d85c16]', route: '/admin/platform/organizations' },
    { label: 'Published lessons', value: overview.summary.publishedDeployments, note: 'Live deployment versions', icon: Layers, tone: 'bg-sky-50 text-sky-700', route: '/admin/platform/lessons' },
    { label: 'Verified sessions', value: overview.summary.verifiedLearnerSessions, note: 'Persisted learner records', icon: Activity, tone: 'bg-emerald-50 text-emerald-700', route: '/admin/platform/activity' },
    { label: 'Connected organizations', value: overview.summary.organizationsWithLti + overview.summary.organizationsWithWebhooks, note: 'LTI or webhook configured', icon: Webhook, tone: 'bg-amber-50 text-amber-700', route: '/admin/platform/organizations' },
  ] : [], [overview]);

  const latestLesson = overview?.publishedLessons[0];
  const latestActivity = overview?.learnerActivity[0];

  return <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8" data-testid="platform-super-admin-screen">
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="overflow-hidden rounded-[2rem] border border-[#283b34] bg-[#17231f] p-5 text-white shadow-[0_18px_55px_rgba(23,35,31,0.22)] sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#a8ded1]"><ShieldCheck size={13} /> Platform overview</span><h1 className="mt-3 text-2xl font-black tracking-tight sm:text-4xl">Platform at a glance</h1><p className="mt-3 text-sm leading-relaxed text-white/65">A concise health snapshot. Manage people, organizations, lessons, and learner records from the dedicated pages in the left navigation.</p></div>
          <button type="button" onClick={() => void load()} disabled={isLoading} className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-xl bg-white px-3.5 text-xs font-extrabold text-[#1d3029] transition hover:bg-[#e9f5f1] disabled:opacity-60 lg:self-auto"><RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} /> Refresh snapshot</button>
        </div>
      </header>

      {error ? <section className="rounded-3xl border border-rose-200 bg-white p-6 shadow-sm"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700"><CircleAlert size={18} /></span><div><h2 className="text-base font-extrabold">Platform data is unavailable</h2><p className="mt-1 text-sm leading-relaxed text-[#6f7773]">{error}</p></div></div></section> : <>
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">{summaryCards.map((card) => { const Icon = card.icon; return <button key={card.label} type="button" onClick={() => navigate(card.route as never)} className="rounded-2xl border border-[#e6e2db] bg-white p-4 text-left shadow-[0_8px_22px_rgba(35,42,39,0.04)] transition hover:-translate-y-0.5 hover:shadow-md"><div className="flex items-start justify-between gap-2"><p className="text-[11px] font-bold text-[#707975]">{card.label}</p><span className={`flex h-8 w-8 items-center justify-center rounded-xl ${card.tone}`}><Icon size={15} /></span></div><p className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{isLoading ? <Loader2 size={22} className="animate-spin text-[#a0a6a2]" /> : card.value.toLocaleString()}</p><p className="mt-1 text-[10px] text-[#8a918d]">{card.note}</p></button>; })}</section>

        <section className="grid gap-4 lg:grid-cols-3">
          <article className="rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eef5f1] text-[#28715a]"><Building2 size={17} /></div><h2 className="mt-4 text-base font-extrabold">Organization health</h2><p className="mt-1 text-xs leading-5 text-[#78817c]">{overview?.summary.suspendedOrganizations ? `${overview.summary.suspendedOrganizations} organization${overview.summary.suspendedOrganizations === 1 ? '' : 's'} currently require review.` : 'All organizations are active.'}</p><button type="button" onClick={() => navigate('/admin/platform/organizations')} className="mt-4 inline-flex items-center gap-1 text-xs font-extrabold text-[#c95719]">Review organizations <ArrowRight size={14} /></button></article>
          <article className="rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><BookOpen size={17} /></div><h2 className="mt-4 text-base font-extrabold">Latest publication</h2><p className="mt-1 truncate text-xs font-bold text-[#4e5853]">{latestLesson?.title || 'No published lessons yet'}</p><p className="mt-1 text-[11px] leading-5 text-[#78817c]">{latestLesson ? `Published ${formatDate(latestLesson.publishedAt)}` : 'Publish a lesson to begin tracking delivery.'}</p><button type="button" onClick={() => navigate('/admin/platform/lessons')} className="mt-4 inline-flex items-center gap-1 text-xs font-extrabold text-[#c95719]">View published lessons <ArrowRight size={14} /></button></article>
          <article className="rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Users size={17} /></div><h2 className="mt-4 text-base font-extrabold">Latest learner activity</h2><p className="mt-1 truncate text-xs font-bold text-[#4e5853]">{latestActivity ? `${latestActivity.learnerName} · ${latestActivity.lessonTitle}` : 'No learner activity yet'}</p><p className="mt-1 text-[11px] leading-5 text-[#78817c]">{latestActivity ? `${latestActivity.status} · ${latestActivity.score}% score · ${formatDate(latestActivity.lastActivityAt)}` : 'Learner sessions will appear once lessons are viewed.'}</p><button type="button" onClick={() => navigate('/admin/platform/activity')} className="mt-4 inline-flex items-center gap-1 text-xs font-extrabold text-[#c95719]">View learner activity <ArrowRight size={14} /></button></article>
        </section>
        <section className="rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm">
          <div><h2 className="text-base font-extrabold">Approved video storage hosts</h2><p className="mt-1 text-xs leading-5 text-[#78817c]">The secure media proxy can stream only these domains. Use exact domains or subdomain patterns such as <code>*.storage.example.com</code>; separate entries with commas.</p></div>
          <label className="mt-4 block text-xs font-bold text-[#4e5853]">Allowed hosts<input value={proxyHosts} onChange={(event) => setProxyHosts(event.target.value)} placeholder="media.example.com, *.storage.example.com" className="mt-1.5 h-10 w-full rounded-xl border border-[#dedbd4] px-3 text-xs outline-none focus:border-[#28715a]" /></label>
          <label className="mt-3 block text-xs font-bold text-[#4e5853]">Audit reason<input value={proxyReason} onChange={(event) => setProxyReason(event.target.value)} placeholder="Approved organization video storage" className="mt-1.5 h-10 w-full rounded-xl border border-[#dedbd4] px-3 text-xs outline-none focus:border-[#28715a]" /></label>
          <button type="button" onClick={() => void saveProxyHosts()} disabled={savingProxyHosts} className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white disabled:opacity-60">{savingProxyHosts && <Loader2 size={14} className="animate-spin" />}Save approved hosts</button>
        </section>
      </>}
    </div>
  </main>;
}
