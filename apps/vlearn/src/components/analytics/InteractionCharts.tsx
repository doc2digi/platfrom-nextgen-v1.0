import { useState } from 'react';
import type { aggregateInteractions } from '../../../../../packages/domain/src/analytics/interactionAnalytics';
type Checkpoint = ReturnType<typeof aggregateInteractions>['checkpoints'][number];
const outcomeSeries = [
  { key:'latestCorrect', label:'Correct', color:'bg-emerald-600' },
  { key:'latestIncorrect', label:'Incorrect', color:'bg-rose-500' },
  { key:'ungraded', label:'Ungraded', color:'bg-slate-400' },
  { key:'unanswered', label:'Unanswered', color:'bg-amber-500' },
] as const;

export function InteractionCharts({ checkpoints }: { checkpoints: Checkpoint[] }) {
  const [sort, setSort] = useState('review');
  const rows = [...checkpoints].sort((a,b) => sort === 'accuracy' ? (a.latestAccuracy ?? 101) - (b.latestAccuracy ?? 101) : sort === 'participation' ? b.learners - a.learners : 0);
  const maxLearners = Math.max(1, ...rows.map(item => item.learners + item.unanswered));
  return <section aria-label="Interaction performance charts" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">Performance at a glance</h3><label className="text-xs">Chart order <select aria-label="Chart order" value={sort} onChange={event => setSort(event.target.value)} className="ml-2 rounded-lg border bg-white p-2"><option value="review">Needs review first</option><option value="accuracy">Lowest accuracy first</option><option value="participation">Most learners first</option></select></label></div>
    <div className="grid gap-4 xl:grid-cols-2">
      <figure aria-label="Checkpoint accuracy chart" className="min-w-0 rounded-xl border bg-slate-50 p-3">
        <figcaption className="text-sm font-bold">First try vs. latest answer</figcaption>
        <p className="mt-1 text-xs text-slate-600">Compare accuracy before and after retries. Ungraded answers are excluded.</p>
        <div className="mt-2 flex flex-wrap gap-3 text-xs"><Legend color="bg-indigo-500" label="First try"/><Legend color="bg-emerald-600" label="Latest answer"/></div>
        <div className="mt-3 flex justify-between text-[10px] text-slate-500"><span>0%</span><span>50%</span><span>100%</span></div>
        <div className="max-h-96 space-y-4 overflow-y-auto pr-1">{rows.map(item => <div key={item.id} className="space-y-1.5 border-t border-slate-200 pt-2">
          <p className="break-words text-xs font-semibold">{item.question}</p>
          <AccuracyBar label="First try" value={item.firstTryAccuracy} color="bg-indigo-500"/>
          <AccuracyBar label="Latest answer" value={item.latestAccuracy} color="bg-emerald-600"/>
        </div>)}</div>
      </figure>
      <figure aria-label="Checkpoint learner outcomes chart" className="min-w-0 rounded-xl border bg-slate-50 p-3">
        <figcaption className="text-sm font-bold">Learner outcomes by checkpoint</figcaption>
        <p className="mt-1 text-xs text-slate-600">Each learner counts once per checkpoint, using their latest answer. Unanswered means presented without a submission.</p>
        <div className="mt-2 flex flex-wrap gap-3 text-xs">{outcomeSeries.map(series => <Legend key={series.key} color={series.color} label={series.label}/>)}</div>
        <div className="mt-3 flex justify-between text-[10px] text-slate-500"><span>0 learners</span><span>{maxLearners} learners</span></div>
        <div className="max-h-96 space-y-4 overflow-y-auto pr-1">{rows.map(item => <div key={item.id} className="space-y-2 border-t border-slate-200 pt-2">
          <p className="break-words text-xs font-semibold">{item.question}</p>
          <div role="img" aria-label={`${item.question}: ${outcomeSeries.map(series => `${item[series.key]} ${series.label.toLowerCase()}`).join(', ')}`} className="flex h-5 overflow-hidden rounded bg-slate-200">
            {outcomeSeries.map(series => <span key={series.key} className={series.color} style={{width:`${item[series.key] / maxLearners * 100}%`}} title={`${series.label}: ${item[series.key]}`}/>) }
          </div>
          <p className="text-[10px] text-slate-600">{outcomeSeries.map(series => `${series.label}: ${item[series.key]}`).join(' / ')}</p>
        </div>)}</div>
      </figure>
    </div>
  </section>;
}
function Legend({color,label}:{color:string;label:string}) { return <span className="inline-flex items-center gap-1"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${color}`}/>{label}</span>; }
function AccuracyBar({label,value,color}:{label:string;value:number|null;color:string}) {
  return <div className="flex items-center gap-2 text-[10px]"><span className="w-20 shrink-0 text-slate-600">{label}</span><div role="img" aria-label={`${label}: ${value === null ? 'not recorded' : `${value}%`}`} className="h-2.5 min-w-0 flex-1 overflow-hidden rounded bg-slate-200"><div className={`h-full rounded ${color}`} style={{width:`${value ?? 0}%`}}/></div><span className="w-20 shrink-0 text-right font-semibold">{value === null ? 'Not recorded' : `${value}%`}</span></div>;
}
