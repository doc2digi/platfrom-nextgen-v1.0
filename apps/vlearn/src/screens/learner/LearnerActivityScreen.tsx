import ReactMarkdown from 'react-markdown';
import { Activity, ArrowLeft, BookOpen, CheckCircle2, Clock3, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { LessonAssignmentSource } from '../../../../../packages/legacy-shared/src/components/LessonAssignmentSource';
import { lessonState, stateLabels, watchPercent } from './learnerLibraryPresentation';
import { CheckpointRevisionCard } from './CheckpointRevisionCard';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getAccountWorkspaceRoutes, isCreatorRole } from '../../../../../packages/domain/src/auth/accountAccess';
import { generateLearnerSummary, getSavedLearnerSummary, getLearnerInteractionEvents, getLearnerLibrary, type LearnerInteractionEvent, type LearnerLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { formatTime } from '../../../../../packages/domain/src/shared/helpers';

export function LearnerActivityScreen() {
  const { user, accountAccess, refreshCredits } = useAuth();
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<LearnerLibraryLesson[]>([]);
  const [selected, setSelected] = useState('');
  const [events, setEvents] = useState<LearnerInteractionEvent[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);
  const [historyView, setHistoryView] = useState<'summary' | 'revision' | 'events'>('summary');
  const revision = useRef(0);
  const pendingSummaries = useRef(new Set<string>());
  const [summaries, setSummaries] = useState<Record<string, {pending?: boolean; text?: string; error?: string}>>({});
  const summaryKey = JSON.stringify([user?.uid, selected]);
  const summary = summaries[summaryKey];
  const [loadingSavedSummary, setLoadingSavedSummary] = useState(false);
  useEffect(() => {
    if (!selected || !user?.uid) return;
    let active = true;
    setLoadingSavedSummary(true);
    getSavedLearnerSummary(selected).then(result => {
      if (active && result.summary) {
        const savedText = result.summary;
        setSummaries(current => current[summaryKey]?.text
          ? current : {...current, [summaryKey]: {...current[summaryKey], text: savedText}});
      }
    }).catch(() => {
      if (active) setSummaries(current => current[summaryKey]?.text
        ? current : {...current, [summaryKey]: {error: 'Could not load the saved summary. Refresh to try again.'}});
    }).finally(() => { if (active) setLoadingSavedSummary(false); });
    return () => { active = false; };
  }, [selected, user?.uid, summaryKey, reload]);

  const requestSummary = async () => {
    if (!selected || !user || pendingSummaries.current.has(summaryKey) || loadingSavedSummary) return;
    pendingSummaries.current.add(summaryKey);
    setSummaries(current => ({...current, [summaryKey]: {...current[summaryKey], pending: true, error: undefined}}));
    try {
      const result = await generateLearnerSummary(selected);
      setSummaries(current => ({...current, [summaryKey]: {text: result.summary}}));
    } catch (reason) {
      setSummaries(current => ({...current, [summaryKey]: {...current[summaryKey], pending: false, error: reason instanceof Error ? reason.message : 'Could not generate the summary.'}}));
    } finally {
      pendingSummaries.current.delete(summaryKey);
      void refreshCredits?.().catch(() => {});
    }
  };
  useEffect(() => {
    let active = true; revision.current++; setSelected(''); setEvents([]); setLoaded(false); setLoadingEvents(false); setLoadingLessons(true); setError('');
    getLearnerLibrary({ personalOnly: isCreatorRole(accountAccess.role) }).then(library => {
      if (active) setLessons([...new Map([...library.discoverable, ...library.enrolled].map(lesson => [lesson.deploymentId, lesson])).values()].sort((a, b) => a.title.localeCompare(b.title)));
    }).catch(reason => { if (active) { setLessons([]); setError(reason instanceof Error ? reason.message : 'Unable to load lessons.'); } })
      .finally(() => { if (active) setLoadingLessons(false); });
    return () => { active = false; revision.current++; };
  }, [user?.uid, accountAccess.role, accountAccess.orgId, reload]);
  const loadEvents = async (deploymentId: string) => {
    if (!deploymentId) return;
    const current = ++revision.current; setLoadingEvents(true); setEvents([]); setLoaded(false); setError('');
    try {
      const value = await getLearnerInteractionEvents(deploymentId);
      if (current === revision.current) { setEvents(value); setLoaded(true); }
    } catch (reason) { if (current === revision.current) setError(reason instanceof Error ? reason.message : 'Unable to load activity. Try again.'); }
    finally { if (current === revision.current) setLoadingEvents(false); }
  };
  const lesson = lessons.find(item => item.deploymentId === selected);
  const watched = lesson ? watchPercent(lesson) : null;
  const selectedState = lesson ? lessonState(lesson) : 'new';
  const completed = new Set(events.filter(event => event.event === 'completed').map(event => event.interactionId)).size;
  const reviewed = events.filter(event => event.event === 'completed' && event.correct === false).length;
  const revisionEvents = [...events.filter(event => event.event === 'completed')].sort((a, b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0)).reduce<LearnerInteractionEvent[]>((result, event) => {
    const index = result.findIndex(item => item.interactionId === event.interactionId);
    if (index < 0) result.push(event);
    else if (result[index].event !== 'completed' && event.event === 'completed') result[index] = event;
    return result;
  }, []).sort((a, b) => (a.mediaTime || 0) - (b.mediaTime || 0));
  return <main className="min-h-screen bg-[#f6f7f3] px-4 py-5 text-[#253626] sm:px-7 sm:py-7" data-testid="learner-activity-screen">
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="space-y-2">
        <button type="button" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#536740] hover:underline" onClick={() => navigate(getAccountWorkspaceRoutes(accountAccess.role).learn)}><ArrowLeft size={16} aria-hidden="true" />{isCreatorRole(accountAccess.role) ? 'Back to My learning' : 'Back to My video lessons'}</button>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">My learning activity</h1>
      </header>
      <section aria-label="Choose lesson activity" className="rounded-2xl border border-[#dfe5d8] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[min(100%,16rem)] flex-1 flex-col gap-1.5 text-sm font-semibold">Lesson<select value={selected} disabled={loadingLessons} className="min-h-11 min-w-0 rounded-xl border border-[#dce3d5] bg-[#fbfcf9] px-3 text-sm text-[#253626] outline-none focus:border-[#819773] focus:ring-2 focus:ring-[#819773]/20" onChange={event => { revision.current++; setSelected(event.target.value); setHistoryView('summary'); setEvents([]); setLoaded(false); setLoadingEvents(false); setError(''); void loadEvents(event.target.value); }}><option value="">Select a lesson</option>{lessons.map(item => <option key={item.deploymentId} value={item.deploymentId}>{item.title} · Version {item.versionLabel}</option>)}</select></label>
          <button type="button" disabled={loadingLessons || loadingEvents} onClick={() => setReload(value => value + 1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#dce3d5] px-4 text-xs font-semibold text-[#68795f] disabled:opacity-50">
            {loadingLessons || loadingEvents ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
            {loadingEvents ? 'Loading activity…' : loadingLessons ? 'Loading lessons…' : 'Refresh lessons'}
          </button>
        </div>
      </section>
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><span>{error}</span><button type="button" disabled={loadingEvents || loadingLessons} onClick={() => selected ? void loadEvents(selected) : setReload(value => value + 1)} className="font-bold underline">Try again</button></div>}
      {lesson && <section aria-label="Selected lesson progress" className="overflow-hidden rounded-2xl border border-[#dfe5d8] bg-white">
        <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,1fr)] sm:items-center sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <div className="aspect-video w-24 shrink-0 overflow-hidden rounded-xl sm:w-32"><LessonThumbnail src={lesson.thumbnailUrl} title={lesson.title} /></div>
            <div className="min-w-0 space-y-1">
              <h2 className="break-words text-lg font-bold leading-tight">{lesson.title}</h2>
              <p className={`text-lg font-extrabold ${selectedState === 'completed' ? 'text-emerald-700' : selectedState === 'new' ? 'text-slate-600' : 'text-amber-800'}`}>{stateLabels[selectedState]}</p>
              <p className="text-xs text-[#68795f]">Version {lesson.versionLabel}</p>
              <LessonAssignmentSource lesson={lesson} className="text-xs text-[#68795f]" />
            </div>
          </div>
          <div className="rounded-xl bg-[#f5f7f0] p-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-semibold"><BookOpen size={16} aria-hidden="true" />Video watched</span>
              <strong>{watched !== null ? `${watched}%` : selectedState === 'new' ? 'Not started' : 'Unavailable'}</strong>
            </div>
            {watched !== null && <progress aria-label="Video watched" value={watched} max={100} className="mt-2 h-2 w-full accent-emerald-700" />}
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-px border-t border-[#e6eadf] bg-[#e6eadf] sm:grid-cols-3">
          {[{ label: 'Learning time', value: typeof lesson.timeSpentSeconds === 'number' ? formatTime(lesson.timeSpentSeconds) : 'Not recorded', Icon: Clock3 }, { label: 'Checkpoints completed', value: loaded ? String(completed) : '?', Icon: CheckCircle2 }, { label: 'Incorrect responses', value: loaded ? String(reviewed) : '?', Icon: Activity }].map(({ label, value, Icon }) => <div key={label} className="flex items-center justify-between gap-3 bg-white px-4 py-3">
            <dd className="order-last shrink-0 font-bold tabular-nums">{value}</dd>
            <dt className="flex items-center gap-2 text-sm text-[#536740]"><Icon size={15} aria-hidden="true" />{label}</dt>
          </div>)}
        </dl>
        {events.length >= 200 && <p className="border-t border-[#e6eadf] px-4 py-2 text-xs text-[#68795f]">Checkpoint counts reflect the 200 most recent events.</p>}
      </section>}
      {loadingLessons ? <p role="status" className="p-5 text-sm text-[#7a8671]">Loading lesson choices...</p> : !lessons.length && !error ? <ActivityEmpty title="No lessons yet" message="No lessons are available in your learning library." /> : !selected ? <ActivityEmpty title="Choose a lesson" message="Its progress and checkpoint review will appear here." /> : loadingEvents ? <p role="status" className="flex items-center gap-2 p-5 text-sm text-[#7a8671]"><Loader2 size={16} className="animate-spin" />Loading selected lesson activity...</p> : loaded && !events.length && !summary?.text && !loadingSavedSummary ? <ActivityEmpty title="No checkpoint activity yet" message="No recorded interaction events for this lesson yet." /> : loaded ? <section aria-label="Checkpoint history" className="overflow-hidden rounded-2xl border border-[#dfe5d8] bg-white">
        <div className="flex flex-wrap gap-1 border-b border-[#e6eadf] bg-[#fcfdf9] px-3 py-2 sm:px-5" role="group" aria-label="History view">
          {([['summary', 'Summary'], ['revision', 'Revision'], ['events', 'Event log']] as const).map(([view, label]) =>
            <button key={view} type="button" aria-pressed={historyView === view} onClick={() => setHistoryView(view)}
              className={`min-h-11 rounded-lg px-3 text-sm font-semibold sm:px-4 ${historyView === view ? 'bg-[#dfead8] text-[#253626]' : 'text-[#536740] hover:bg-[#edf2e8]'}`}>
              {label}
            </button>
          )}
        </div>
        {historyView === 'summary' ? <div className="grid gap-4 bg-[#f8faf6] p-3 sm:p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <LearningSummary events={events} latest={revisionEvents} onReview={() => setHistoryView('revision')} />
          <section aria-labelledby="ai-learning-summary" aria-busy={summary?.pending || undefined} className="min-w-0 self-start rounded-2xl border border-[#dfe5d8] bg-white p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800"><Sparkles size={17} aria-hidden="true" /></span>
              <div>
                <h3 id="ai-learning-summary" className="text-base font-bold">AI learning summary</h3>
                <p className="mt-1 text-sm text-[#68795f]">{summary?.text ? 'Based on your recorded checkpoint answers.' : 'Get a personalized review of your strengths and what to practise next.'}</p>
              </div>
            </div>
            {summary?.text ? <article className="mt-4 min-w-0 break-words border-t border-[#e6eadf] pt-1 text-sm leading-relaxed text-[#344638] [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-emerald-300 [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h4]:mb-2 [&_h4]:mt-4 [&_h4]:text-base [&_h4]:font-bold [&_li]:my-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-3 [&_pre]:overflow-x-auto [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5">
              <ReactMarkdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed
                components={{h1: ({children}) => <h4>{children}</h4>, h2: ({children}) => <h4>{children}</h4>, h3: ({children}) => <h4>{children}</h4>}}>
                {summary.text}
              </ReactMarkdown>
            </article> : null}
            <div className="mt-4 space-y-3">
              <button type="button" disabled={loadingSavedSummary || summary?.pending || !revisionEvents.some(event => event.revision)} onClick={() => void requestSummary()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#536740] px-4 text-sm font-bold text-white hover:bg-[#405330] disabled:opacity-60 sm:w-auto">
                {summary?.pending && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {summary?.pending ? 'Generating summary?' : <><span>{summary?.text ? 'Regenerate AI summary' : 'Generate AI summary'}</span><span className="rounded bg-white/15 px-1.5 py-0.5 text-xs">1 AI credit</span></>}
              </button>
              {loadingSavedSummary && <p role="status" className="text-sm text-[#68795f]">Loading saved summary...</p>}
              {summary?.pending && <p role="status" className="text-sm text-[#68795f]">Reviewing your checkpoint answers?</p>}
              {!revisionEvents.some(event => event.revision) && <p className="text-sm text-[#68795f]">Complete a checkpoint with reviewable answers to generate a summary.</p>}
              {summary?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{summary.error}</p>}
            </div>
          </section>
        </div> : historyView === 'revision' ? <section aria-label="Revision questions" className="space-y-4 p-5"><p className="text-xs text-[#87917f]">Questions and answers from your published lesson, in video order. Expand a question to review every recorded submission.</p>{revisionEvents.map((event, index) => <CheckpointRevisionCard key={event.interactionId} event={event} index={index} attempts={events.filter(attempt => attempt.interactionId === event.interactionId && attempt.event === 'completed').reverse()} />)}</section> : <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-[#f5f7f0] text-[10px] uppercase tracking-wider text-[#7a8671]"><tr>{['Date', 'Checkpoint', 'Event', 'Video time', 'Result'].map(label => <th key={label} scope="col" className="px-5 py-3">{label}</th>)}</tr></thead><tbody>{events.map(event => <tr key={event.id} className="border-t border-[#edf0e7] hover:bg-[#fbfcf9]"><td className="px-5 py-4 text-xs text-[#7a8671]">{Number.isFinite(event.recordedAt) && event.recordedAt > 0 ? new Date(event.recordedAt).toLocaleString() : 'Date unavailable'}</td><td className="px-5 py-4 font-medium capitalize">{event.interactionType?.replaceAll('-', ' ') || 'Checkpoint'}</td><td className="px-5 py-4"><span className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${event.event === 'completed' ? 'bg-[#eaf2e3] text-[#536740]' : 'bg-[#f1f3ef] text-[#7a8671]'}`}>{event.event === 'completed' ? 'Completed' : 'Presented'}</span></td><td className="px-5 py-4 font-mono text-xs text-[#7a8671]">{formatTime(event.mediaTime || 0)}</td><td className="px-5 py-4 text-xs font-semibold">{event.correct === true ? 'Correct' : event.correct === false ? 'Needs review' : typeof event.score === 'number' ? `${Math.round(event.score * 100)}%` : '—'}</td></tr>)}</tbody></table></div>}
      </section> : null}
    </div>
  </main>;
}

function LearningSummary({ events, latest, onReview }: {
  events: LearnerInteractionEvent[];
  latest: LearnerInteractionEvent[];
  onReview: () => void;
}) {
  const needsReview = latest.filter(event => event.correct === false);
  const improved = latest.filter(event => event.correct === true && events.some(attempt =>
    attempt.interactionId === event.interactionId && attempt.event === 'completed' && attempt.correct === false && attempt.recordedAt <= event.recordedAt));
  const graded = latest.filter(event => typeof event.correct === 'boolean');
  const focus = [...needsReview, ...improved];
  return <section aria-label="Learning summary" className="min-w-0 space-y-3 self-start rounded-2xl border border-[#dfe5d8] bg-white p-4 sm:p-5">
    <h3 className="font-bold">Where to focus</h3>
    {!graded.length ? <p className="text-sm text-[#68795f]">There aren't any recorded correct or incorrect results for this lesson yet. Complete the checkpoints to see what to review.</p> :
      <p className="text-sm text-[#68795f]">{needsReview.length
        ? `Start with the ${needsReview.length} ${needsReview.length === 1 ? 'question' : 'questions'} you answered incorrectly on the latest attempt.`
        : 'Your latest recorded answers were correct. Try explaining the answers without looking at the lesson.'}</p>}
    {focus.length > 0 && <ul className="space-y-3">{focus.map(event => <li key={event.interactionId} className="rounded-xl border border-[#dfe5d8] bg-[#fcfdf9] p-3 text-sm">
      <p className="font-semibold">{event.revision?.question || event.revision?.title || `Checkpoint at ${formatTime(event.mediaTime || 0)}`}</p>
      <p className="mt-1 text-[#68795f]">{event.correct ? 'Correct after a retry. Try it again without a hint.' : 'Review this part of the video, then try the question again.'}</p>
      {event.revision?.explanation && <p className="mt-2 break-words">{event.revision.explanation}</p>}
    </li>)}</ul>}
    {focus.length > 0 && <button type="button" onClick={onReview} className="text-sm font-bold text-[#405330] underline">Review answers and attempts</button>}
  </section>;
}

function ActivityEmpty({ title, message }: { title: string; message: string }) {
  return <section className="rounded-2xl border border-dashed border-[#d5decc] bg-white/60 px-6 py-10 text-center"><Activity size={27} className="mx-auto mb-3 text-[#819773]" /><h2 className="text-lg font-bold text-[#536740]">{title}</h2><p className="mt-2 text-sm text-[#87917f]">{message}</p></section>;
}
