import { InteractionCharts } from './InteractionCharts';
import { useMemo } from 'react';
import { aggregateInteractions, type InteractionEvent } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
const accuracy = (value: number | null) => value === null ? 'Not recorded' : `${value}%`;
const duration = (value: number | null) => value === null ? 'Not recorded' : `${value}s`;

export function LessonInteractionSummary({ events, loading = false, error = '' }: { events: InteractionEvent[]; loading?: boolean; error?: string }) {
  const summary = useMemo(() => aggregateInteractions(events), [events]);
  return <section aria-label="Lesson interaction performance" className="space-y-4 rounded-xl border bg-white p-4">
    <h2 className="font-bold">Interaction performance across learners</h2>
    {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : loading ? <p role="status">Loading interaction performance...</p> : <>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {[['Participating learners', summary.learners], ['Recorded checkpoints', summary.checkpoints.length], ['Submissions', summary.submissions], ['First-try accuracy', accuracy(summary.firstTryAccuracy)], ['Latest-answer accuracy', accuracy(summary.latestAccuracy)], ['Average answer time', duration(summary.averageSeconds)], ['Retry submissions', summary.retries]].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-600">{label}</p><strong>{value}</strong></div>)}
      </div>
      <p className="text-xs text-slate-600">Accuracy includes graded results only. Latest-answer accuracy counts each learner once per checkpoint. First-try accuracy uses recorded attempt 1 results. Counts reflect the selected filters.</p>
      {!summary.checkpoints.length ? <p className="text-sm text-slate-600">No checkpoint activity recorded for this lesson.</p> : <>
        <InteractionCharts checkpoints={summary.checkpoints}/>
        <h3 className="text-sm font-bold">Checkpoints to review</h3>
        <p className="text-xs text-slate-600">Checkpoints with the most learners still answering incorrectly appear first. Unanswered means presented with no recorded submission.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-xs"><thead><tr>{['Checkpoint', 'Learners answered', 'First-try accuracy', 'Latest accuracy', 'Still incorrect', 'Retries', 'Avg. time', 'Unanswered'].map(label => <th key={label} className="border-b p-2">{label}</th>)}</tr></thead><tbody>{summary.checkpoints.map(item => <tr key={item.id}><th scope="row" className="max-w-sm border-b p-2 font-semibold">{item.question}</th><td className="border-b p-2">{item.learners}</td><td className="border-b p-2">{accuracy(item.firstTryAccuracy)}</td><td className="border-b p-2">{accuracy(item.latestAccuracy)}</td><td className="border-b p-2">{item.latestIncorrect}</td><td className="border-b p-2">{item.retries}</td><td className="border-b p-2">{duration(item.averageSeconds)}</td><td className="border-b p-2">{item.unanswered}</td></tr>)}</tbody></table></div>
      </>}
    </>}
  </section>;
}
