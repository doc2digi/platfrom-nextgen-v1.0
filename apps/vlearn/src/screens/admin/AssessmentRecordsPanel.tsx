import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { Award, CheckCircle2, ChevronDown, ChevronUp, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { fetchAssessmentSummaryPage, fetchAssessmentAttemptDetail, type AssessmentSummary, type AdminAssessmentAttempt } from '../../../../../packages/infrastructure/src/client/assessmentAdminService';

const show = (value: unknown) => value === null || value === undefined || value === '' ? 'No answer' : Array.isArray(value) ? value.join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value);

export function AssessmentRecordsPanel({ organizationOnly = false, creatorOnly = false }: { organizationOnly?: boolean; creatorOnly?: boolean }) {
  const { user, accountAccess } = useAuth();
  const scopeKey = `${accountAccess.role}:${accountAccess.orgId || ""}`;
  const [items, setItems] = useState<AssessmentSummary[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null), [reload, setReload] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null), [moreLoading, setMoreLoading] = useState(false);
  const [details, setDetails] = useState<Record<string, AdminAssessmentAttempt>>({});
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});
  const revision = useRef(0);
  const detailReads = useRef(new Map<string, Promise<AdminAssessmentAttempt>>());
  useEffect(() => {
    const current = ++revision.current;
    setLoading(true); setError(''); setItems([]); setCursor(null); setOpen(null); setDetails({}); setDetailErrors({}); setMoreLoading(false);
    detailReads.current.clear();
    void fetchAssessmentSummaryPage(undefined, scopeKey).then(page => {
      if (revision.current === current) { setItems(page.attempts); setCursor(page.nextCursor); }
    }).catch(reason => { if (revision.current === current) setError(reason instanceof Error ? reason.message : 'Unable to load assessments.'); })
      .finally(() => { if (revision.current === current) setLoading(false); });
    return () => { ++revision.current; };
  }, [reload, user?.uid, scopeKey]);
  const loadMore = async () => {
    if (!cursor || moreLoading) return;
    const current = revision.current; setMoreLoading(true); setError('');
    try {
      const page = await fetchAssessmentSummaryPage(cursor, scopeKey);
      if (current === revision.current) {
        setItems(previous => [...new Map([...previous, ...page.attempts].map(item => [item.attemptId, item])).values()]); setCursor(page.nextCursor);
      }
    } catch (reason) { if (current === revision.current) setError(reason instanceof Error ? reason.message : 'Unable to load more assessments.'); }
    finally { if (current === revision.current) setMoreLoading(false); }
  };
  const loadDetail = async (id: string) => {
    if (details[id] || detailReads.current.has(id)) return;
    const current = revision.current; setDetailErrors(previous => ({ ...previous, [id]: '' }));
    const request = fetchAssessmentAttemptDetail(id, scopeKey); detailReads.current.set(id, request);
    try { const detail = await request; if (current === revision.current) setDetails(previous => ({ ...previous, [id]: detail })); }
    catch (reason) { if (current === revision.current) setDetailErrors(previous => ({ ...previous, [id]: reason instanceof Error ? reason.message : 'Unable to load answers.' })); }
    finally { if (detailReads.current.get(id) === request) detailReads.current.delete(id); }
  };
  const sortedItems = [...items].sort((a, b) => (b.submittedAt || b.startedAt) - (a.submittedAt || a.startedAt));
  return <section className="rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.13em] text-[#c35a23]">Assessment records</p><h2 className="mt-1 text-lg font-extrabold">Certification assessment details</h2><p className="mt-1 text-xs text-[#78817c]">{creatorOnly ? 'Learner attempts for your published lessons in this workspace.' : organizationOnly ? 'Learner attempts for lessons in your organization.' : 'Individual and organization learner attempts across the platform.'}</p></div><button onClick={() => setReload((v) => v + 1)} className="inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-bold"><RefreshCw size={13}/>Refresh</button></div>
    <div className="mt-4 grid grid-cols-3 gap-2">{[['Loaded attempts', items.length], ['Passed (loaded)', items.filter((x) => x.passed).length], ['Certificates (loaded)', items.filter((x) => x.certificate).length]].map(([label, value]) => <div key={label} className="rounded-xl bg-[#faf9f6] p-3"><strong className="block text-xl">{value}</strong><small>{label}</small></div>)}</div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>}
    {loading ? <p className="flex justify-center p-8 text-xs"><Loader2 size={15} className="mr-2 animate-spin"/>Loading assessments…</p> : <div className="mt-4 space-y-2">{items.length ? sortedItems.map((summary) => { const item = details[summary.attemptId] || summary; return <article key={item.attemptId} className="overflow-hidden rounded-2xl border"><button aria-expanded={open === item.attemptId} onClick={() => { const expanding = open !== item.attemptId; setOpen(expanding ? item.attemptId : null); if (expanding) void loadDetail(item.attemptId); }} className="grid w-full gap-2 p-4 text-left sm:grid-cols-[1fr_1fr_5rem_6rem_auto] sm:items-center"><span><strong className="block text-xs">{item.learnerName}</strong><small>{item.learnerEmail}</small></span><span><strong className="block text-xs">{item.lessonTitle}</strong><small>{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'In progress'}</small></span><strong>{item.score}%</strong><span className={item.passed ? 'text-xs font-bold text-emerald-700' : 'text-xs font-bold text-rose-700'}>{item.expired ? 'Expired' : item.passed ? 'Passed' : item.submittedAt ? 'Failed' : 'Started'}</span>{open === item.attemptId ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}</button>{open === item.attemptId && <div className="border-t bg-[#fcfbf8] p-4 text-xs"><p>Passing score: <strong>{item.passingScorePercent}%</strong> · Duration: <strong>{item.durationSeconds === null ? 'In progress' : `${item.durationSeconds}s`}</strong> · Certificate: {item.certificate ? <a className="font-bold text-[#16766a] underline" href={`/certificates/${item.certificate.certificateId}`}><Award size={12} className="inline"/> View</a> : 'Not issued'}</p><div className="mt-3 space-y-2">{detailErrors[item.attemptId] ? <p role="alert">{detailErrors[item.attemptId]} <button type="button" onClick={() => void loadDetail(item.attemptId)}>Retry answers</button></p> : !details[item.attemptId] ? <p role="status">Loading answers...</p> : details[item.attemptId].questionResults.length ? details[item.attemptId].questionResults.map((result, index) => <div key={result.questionId} className="rounded-xl border bg-white p-3"><p className="flex gap-2 font-bold">{result.correct ? <CheckCircle2 size={14} className="text-emerald-600"/> : <XCircle size={14} className="text-rose-600"/>}{index + 1}. {result.question || result.questionId}</p><p className="mt-1">Learner: {show(result.response)}</p><p className="text-[#78817c]">Expected: {show(result.expectedAnswer)}</p></div>) : <p>No detailed question results were recorded for this legacy or unfinished attempt.</p>}</div></div>}</article>; }) : <p className="py-8 text-center text-xs text-[#858c87]">No assessment attempts recorded yet.</p>}</div>}
    {cursor && !loading && <button type="button" disabled={moreLoading} onClick={() => void loadMore()} className="mt-4 rounded-xl border px-4 py-2 text-xs font-bold">{moreLoading ? "Loading more..." : "Load more assessments"}</button>}
  </section>;
}
