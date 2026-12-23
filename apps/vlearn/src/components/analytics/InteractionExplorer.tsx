import { useState } from 'react';
import type { InteractionEvent } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
const formatDate = (value: number) => value ? new Date(value).toLocaleString() : 'Not recorded';
function Empty() { return <p className="p-5 text-sm text-slate-600">No analytics data matches the selected filters.</p>; }
export function Interactions({ events }: { events: InteractionEvent[] }) {
  const [result, setResult] = useState('all');
  const submissions = events.filter(item => item.event === 'completed');
  const matches = submissions.filter(item =>
    (result === 'all' || (result === 'correct' ? item.correct === true : item.correct === false)));
  const lessons = new Map<string, { title: string; events: InteractionEvent[] }>();
  matches.forEach(item => {
    const key = item.projectId ? `project:${item.projectId}` : item.deploymentId ? `deployment:${item.deploymentId}` : `unknown:${item.id}`;
    const lesson = lessons.get(key) || { title: item.lessonTitle || 'Unavailable lesson', events: [] };
    lesson.events.push(item); lessons.set(key, lesson);
  });
  return <section className="overflow-hidden rounded-3xl border bg-white">
    <div className="space-y-3 border-b p-5">
      <h2 className="text-lg font-black">Checkpoint submissions</h2>
      <p className="text-sm text-[#56635d]">{matches.length} matching submissions &middot; {matches.filter(item => item.correct === false).length} incorrect</p>
      <div className="flex flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm">Result<select aria-label="Filter interaction results" value={result} onChange={event => setResult(event.target.value)} className="rounded-xl border bg-white px-3 py-2"><option value="all">All results</option><option value="correct">Correct</option><option value="incorrect">Incorrect</option></select></label>
      </div>
    </div>
    <div className="divide-y">{lessons.size ? [...lessons.entries()].map(([key, lesson]) => <LessonInteractions key={JSON.stringify([key, result])} title={lesson.title} events={lesson.events}/>) : <Empty/>}</div>
  </section>;
}

function interactionAccuracy(events: InteractionEvent[]) {
  const graded = events.filter(item => typeof item.correct === 'boolean');
  return graded.length ? `${Math.round(graded.filter(item => item.correct).length / graded.length * 100)}% accuracy` : 'No graded results';
}

function LessonInteractions({ title, events }: { title: string; events: InteractionEvent[] }) {
  const [page, setPage] = useState(0);
  const learners = new Map<string, { name: string; email: string; events: InteractionEvent[] }>();
  events.forEach(item => {
    const key = item.learnerId || item.learnerEmail || item.sessionId || item.id;
    const learner = learners.get(key) || { name: item.learnerName || item.learnerEmail || 'Learner', email: item.learnerEmail || '', events: [] };
    learner.events.push(item); learners.set(key, learner);
  });
  const rows = [...learners.entries()].sort((a,b) => a[1].name.localeCompare(b[1].name) || a[0].localeCompare(b[0]));
  const pages = Math.ceil(rows.length / 20);
  const current = Math.min(page, Math.max(0, pages - 1));
  return <details className="p-4">
    <summary className="cursor-pointer rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"><h3 className="inline font-bold">{title}</h3><p className="text-sm text-[#56635d]">{rows.length} learners &middot; {events.length} submissions &middot; {interactionAccuracy(events)}</p></summary>
    <div className="mt-3 space-y-2">{rows.slice(current * 20, (current + 1) * 20).map(([key, learner]) => <details key={key} className="rounded-xl border bg-[#fbfaf7] p-3">
      <summary className="cursor-pointer"><h4 className="inline font-semibold">{learner.name}</h4><p className="text-xs text-[#56635d]">{learner.email && <>{learner.email} &middot; </>}{new Set(learner.events.map(item => item.interactionId)).size} checkpoints &middot; {learner.events.length} submissions &middot; {interactionAccuracy(learner.events)}</p></summary>
      <div className="mt-2 divide-y rounded-xl border bg-white">{[...learner.events].sort((a,b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0)).map(item => <InteractionAttempt key={item.id} item={item}/>)}</div>
    </details>)}</div>
    {pages > 1 && <nav aria-label={`Learner pages for ${title}`} className="mt-3 flex items-center justify-between gap-3 text-sm"><button disabled={current === 0} onClick={() => setPage(current - 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><span>Page {current + 1} of {pages} &middot; {current * 20 + 1}&ndash;{Math.min((current + 1) * 20, rows.length)} of {rows.length} learners</span><button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></nav>}
  </details>;
}

function InteractionAttempt({ item }: { item: InteractionEvent }) {
      const selected = item.revision?.learnerAnswer || item.revision?.options?.filter(option => option.selected).map(option => option.text).join(', ');
      const correct = item.revision?.correctAnswer || item.revision?.options?.filter(option => option.correct).map(option => option.text).join(', ');
      const result = item.correct === false ? 'Incorrect' : item.correct === true ? 'Correct' : 'Result not recorded';
      return <details key={item.id} className="p-4 text-sm">
        <summary className="cursor-pointer">
          <strong>{item.revision?.question || item.revision?.title || item.interactionType?.replaceAll('-', ' ') || 'Checkpoint'}</strong>
          <span className="mt-1 block text-xs text-[#56635d]">{item.learnerName || item.learnerEmail || 'Learner'} &middot; {result} &middot; Attempt {item.attemptNumber || 'not recorded'} &middot; {formatDate(item.recordedAt || 0)}</span>
        </summary>
        <dl className="mt-3 grid gap-2 break-words sm:grid-cols-3">
          <div><dt className="font-semibold">Learner answer</dt><dd>{selected || 'Unavailable'}</dd></div>
          <div><dt className="font-semibold">Correct answer</dt><dd>{correct || 'Unavailable'}</dd></div>
          <div><dt className="font-semibold">Answer time</dt><dd>{typeof item.answerSeconds === 'number' ? `${item.answerSeconds} seconds` : 'Not recorded'}</dd></div>
        </dl>
      </details>;

}
