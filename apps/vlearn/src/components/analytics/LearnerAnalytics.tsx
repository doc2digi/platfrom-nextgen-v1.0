import { useState } from 'react';
import { aggregateInteractions, type InteractionEvent } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
import { eventsForSessions, learnerGroups, lessonComplete, type LearnerSession } from '../../../../../packages/domain/src/analytics/learnerAnalytics';
import { InteractionCharts } from './InteractionCharts';
const date = (value?:number | string) => value ? new Date(value).toLocaleString() : 'Not recorded';
const time = (value:number) => `${Math.floor(value / 60)}m ${Math.round(value % 60)}s`;
const percent = (value:number | null | undefined) => value == null ? 'Not recorded' : `${value}%`;

export function LearnerAnalytics({ sessions, events, query='', eventError='', loadingEvents=false }: {sessions:LearnerSession[]; events:InteractionEvent[]; query?:string; eventError?:string; loadingEvents?:boolean}) {
  const [filter,setFilter] = useState('all');
  const [page,setPage] = useState(0);
  const [sort,setSort] = useState('recent');
  const needle=query.trim().toLowerCase();
  // Search selects whole learners; it does not truncate their lesson history.
  const groups=learnerGroups(sessions).map(group => {
    const needsAttention=group.lessons.some(row => aggregateInteractions(eventsForSessions(events,row.attempts)).checkpoints.some(item => item.latestIncorrect > 0 || item.unanswered > 0));
    return {...group, needsAttention:group.needsAttention || needsAttention};
  }).filter(group => (!needle || `${group.name} ${group.email} ${group.lessons.map(row => row.latest.lessonTitle || row.latest.title).join(' ')}`.toLowerCase().includes(needle)) &&
    (filter === 'all' || filter === 'attention' && group.needsAttention || filter === 'incomplete' && group.completed < group.lessons.length || filter === 'inactive' && group.completed < group.lessons.length && group.latest > 0 && Date.now() - group.latest >= 7 * 86400000))
    .sort((a,b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'completion' ? a.completed / a.lessons.length - b.completed / b.lessons.length : b.latest-a.latest);
  const pages=Math.max(1,Math.ceil(groups.length / 20));
  const current=Math.min(page,pages-1);
  return <section aria-label="Individual learner analytics" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <p><strong>{groups.length}</strong> learners</p>
      <div className="flex flex-wrap gap-3"><label>Show <select aria-label="Learner status" value={filter} onChange={event => {setFilter(event.target.value);setPage(0);}} className="rounded-lg border bg-white p-2"><option value="all">All learners</option><option value="attention">Needs attention</option><option value="incomplete">Incomplete lessons</option><option value="inactive">Inactive 7+ days with unfinished work</option></select></label><label>Sort <select aria-label="Sort learners" value={sort} onChange={event => {setSort(event.target.value);setPage(0);}} className="rounded-lg border bg-white p-2"><option value="recent">Recently active</option><option value="name">Name</option><option value="completion">Lowest completion first</option></select></label></div>
    </div>
    {eventError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{eventError} Progress remains available; interaction insights may be missing.</p>}
    {loadingEvents && <p role="status" className="text-sm">Loading learner interaction history...</p>}
    {groups.slice(current*20,(current+1)*20).map(group => <details key={group.key} className="rounded-2xl border bg-white p-4">
      <summary className="cursor-pointer"><h2 className="inline text-sm font-bold">{group.name}</h2><p className="text-xs text-slate-600">{group.email}</p><div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs"><span>{group.completed}/{group.lessons.length} lessons complete</span><span>{group.lessons.length-group.completed} in progress</span><span>{time(group.active)} learning time</span><span>Last active: {date(group.latest)}</span><span>Average total score: {group.finalAverage == null ? 'No graded lessons finished' : `${group.finalAverage}%`}</span>{group.needsAttention && <strong className="text-amber-700">Needs attention</strong>}</div></summary>
      <div className="mt-4 space-y-3">{group.lessons.map(row => <LearnerLesson key={row.key} sessions={row.attempts} session={row.latest} events={eventsForSessions(events,row.attempts)}/>)}</div>
    </details>)}
    {!groups.length && <p className="rounded-xl border bg-white p-5 text-sm text-slate-600">No learners match these filters.</p>}
    {pages > 1 && <nav aria-label="Learner list pages" className="flex items-center justify-between gap-3 text-sm"><button disabled={current===0} onClick={() => setPage(current-1)} className="rounded-lg border bg-white p-2 disabled:opacity-40">Previous learners</button><span>Page {current+1} of {pages}</span><button disabled={current+1===pages} onClick={() => setPage(current+1)} className="rounded-lg border bg-white p-2 disabled:opacity-40">Next learners</button></nav>}
  </section>;
}

function LearnerLesson({session,sessions,events}:{session:LearnerSession;sessions:LearnerSession[];events:InteractionEvent[]}) {
  const grading=new Map(session.checkpointProgress?.map(item => [item.id,item.graded]));
  const summary=aggregateInteractions(events.map(event => grading.get(event.interactionId) === false ? {...event,correct:undefined} : event));
  const attempts=events.filter(event => event.event==='completed');
  const checkpointIds=new Set([...(session.checkpointProgress || []).map(item => item.id),...summary.checkpoints.map(item => item.id)]);
  const checkpoints=[...checkpointIds].map(id => {
    const progress=session.checkpointProgress?.find(item => item.id===id);
    const insight=summary.checkpoints.find(item => item.id===id);
    const history=attempts.filter(item => item.interactionId===id).sort((a,b) => Number(a.recordedAt || 0)-Number(b.recordedAt || 0) || Number(a.attemptNumber || 0)-Number(b.attemptNumber || 0));
    const last=history[history.length-1];
    const correct=progress ? progress.completed && progress.graded ? progress.correct : undefined : last?.correct;
    const completed=progress ? progress.completed : Boolean(last);
    const unanswered=Boolean(insight?.unanswered);
    return {id, progress, insight, history, title:progress?.title || insight?.question || 'Checkpoint',
      attention:correct===false || unanswered,
      status:correct===true ? 'Correct' : correct===false ? 'Incorrect' : completed ? 'Recorded, ungraded' : unanswered ? 'Presented, unanswered' : 'Not recorded'};
  }).sort((a,b) => Number(b.attention)-Number(a.attention));
  return <details className="rounded-xl border bg-slate-50 p-3">
    <summary className="cursor-pointer"><h3 className="inline text-sm font-bold">{session.lessonTitle || session.title || 'Unavailable lesson'}</h3><p className="mt-1 text-xs text-slate-600">{session.status} &middot; {session.availablePoints === 0 ? 'Ungraded lesson' : session.score == null ? 'Score not recorded' : `${session.scoreFinal ? 'Total score' : 'Current score'}: ${session.score}%`} &middot; {session.completedCheckpointCount == null || session.totalCheckpointCount == null ? 'Checkpoint total not recorded' : `${session.completedCheckpointCount}/${session.totalCheckpointCount} checkpoints complete`}</p></summary>
    <div className="mt-3 space-y-4">
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <Metric label="Watch progress" value={percent(session.watchPercent)}/><Metric label="Watch requirement" value={percent(session.requiredWatchPercent)}/><Metric label="Points earned" value={session.earnedPoints == null || session.availablePoints == null ? 'Not recorded' : `${session.earnedPoints}/${session.availablePoints}`}/>
        <Metric label="Required checkpoints" value={session.requiredCheckpointsCompleted == null ? 'Not recorded' : `${session.requiredCheckpointsCompleted}/${session.requiredCheckpointCount}`}/><Metric label="Learning time" value={time(sessions.reduce((sum,item) => sum+item.timeSpentSeconds,0))}/><Metric label="Attempts at lesson" value={String(sessions.length)}/>
      </div>
      <div className="space-y-2"><Progress label="Checkpoints complete" value={session.totalCheckpointCount ? (session.completedCheckpointCount || 0)/session.totalCheckpointCount*100 : undefined}/><Progress label="Video watched" value={session.watchPercent}/></div>
      <div className="flex flex-wrap gap-4 text-xs"><span>First-try accuracy: <strong>{percent(summary.firstTryAccuracy)}</strong></span><span>Latest-answer accuracy: <strong>{percent(summary.latestAccuracy)}</strong></span><span>Retry submissions: <strong>{summary.retries}</strong></span></div>
      {summary.checkpoints.length > 0 && <details><summary className="cursor-pointer text-sm font-semibold">Progress and accuracy charts</summary><div className="mt-3"><InteractionCharts checkpoints={summary.checkpoints}/></div></details>}
      <h4 className="text-sm font-bold">Checkpoints and attempts</h4>
      <p className="text-xs text-slate-600">Checkpoints needing attention appear first. Saved progress uses the latest lesson session; answer history follows the active report filters.</p>
      {!checkpoints.length && <p className="text-xs">No checkpoint records available.</p>}
      {checkpoints.map(item => <details key={item.id} className={`rounded-lg border p-3 ${item.attention ? 'border-amber-300 bg-amber-50' : 'bg-white'}`}>
        <summary className="cursor-pointer text-xs"><strong>{item.title}</strong><span className="mt-1 block">{item.status} &middot; {item.progress ? item.progress.graded ? `Graded: ${item.progress.points} points` : 'Ungraded: 0 points' : 'Grading not recorded'} &middot; {item.progress?.attempts ?? item.history.length} attempts</span></summary>
        <ol className="mt-3 space-y-2">{item.history.map(answer => <li key={answer.id} className="rounded-lg bg-slate-100 p-2 text-xs"><p>Attempt {answer.attemptNumber || 'not recorded'} &middot; {answer.correct===true ? 'Correct' : answer.correct===false ? 'Incorrect' : 'Ungraded'} &middot; {date(answer.recordedAt)}</p><p>Learner answer: {answer.revision?.learnerAnswer || answer.revision?.options?.filter(option => option.selected).map(option => option.text).join(', ') || 'Not recorded'}</p><p>Correct answer: {answer.revision?.correctAnswer || answer.revision?.options?.filter(option => option.correct).map(option => option.text).join(', ') || 'Not recorded'}</p><p>Answer time: {answer.answerSeconds == null ? 'Not recorded' : `${answer.answerSeconds}s`}</p></li>)}</ol>
        {!item.history.length && <p className="mt-2 text-xs">No answer history is available for these filters.</p>}
      </details>)}
      <details><summary className="cursor-pointer text-sm font-semibold">Activity timeline</summary><ol className="mt-2 space-y-2 text-xs">{sessions.map(item => <li key={item.sessionId}>Lesson started: {date(item.startedAt)} {lessonComplete(item) && <> &middot; Completed: {date(item.completedAt)}{item.completedAtEstimated ? ' (estimated)' : ''}</>}</li>)}{[...events].sort((a,b) => Number(a.recordedAt || 0)-Number(b.recordedAt || 0)).map(item => <li key={item.id}>{date(item.recordedAt)} &middot; {item.revision?.question || item.revision?.title || item.interactionType || 'Checkpoint'} &middot; {item.event === 'presented' ? 'Presented' : item.event==='completed' ? `Answered (${item.correct===true ? 'correct' : item.correct===false ? 'incorrect' : 'ungraded'})` : item.event}</li>)}</ol></details>
    </div>
  </details>;
}
function Metric({label,value}:{label:string;value:string}) { return <div className="rounded-lg bg-white p-2"><p className="text-slate-600">{label}</p><strong>{value}</strong></div>; }
function Progress({label,value}:{label:string;value?:number}) { return <div className="text-xs"><p>{label}: {percent(value)}</p><div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value == null ? undefined : Math.round(value)} aria-valuetext={value == null ? 'Not recorded' : undefined} className="mt-1 h-2 rounded bg-slate-200"><div className="h-2 rounded bg-emerald-600" style={{width:`${Math.max(0,Math.min(100,value || 0))}%`}}/></div></div>; }
