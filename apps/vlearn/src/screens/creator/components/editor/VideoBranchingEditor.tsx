import { useState } from 'react';
import type { AnyInteraction, Bookmark } from '../../../../../../../packages/domain/src/project/types';
import { resolveVideoBranch, supportsVideoBranching, validateVideoBranches, type VideoBranchingConfig, type VideoBranchRoute } from '../../../../../../../packages/domain/src/project/videoBranching';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';

interface Props {
  interaction: AnyInteraction;
  interactions: AnyInteraction[];
  bookmarks?: Bookmark[];
  duration: number;
  value?: VideoBranchingConfig;
  onChange: (value: VideoBranchingConfig) => void;
}
export function VideoBranchingEditor({ interaction, interactions, bookmarks = [], duration, value, onChange }: Props) {
  const config = value || { enabled:false, routes:[] };
  const [preview, setPreview] = useState('incorrect');
  const update = (routeId: string, patch: Partial<VideoBranchRoute>) => onChange({ ...config, routes:config.routes.map(route => route.id === routeId ? { ...route, ...patch } : route) });
  const source = { ...interaction, videoBranching:config } as AnyInteraction;
  const issues = validateVideoBranches([...interactions.filter(item => item.id !== source.id), source], duration).filter(issue => issue.interactionId === source.id);
  const options = source.type === 'true-false' ? [{id:'true',text:'True'},{id:'false',text:'False'}] : source.type === 'multiple-choice' || source.type === 'confidence-answer' ? source.options : [];
  const perAnswer = !(source.type === 'multiple-choice' && source.allowMultiple) && options.length > 0;
  const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm';
  const timeField = (route: VideoBranchRoute, key: 'startTime' | 'endTime' | 'returnTime', label: string) => <label className="block text-xs font-bold text-slate-700">{label}
    <input aria-label={`${label} for route ${config.routes.indexOf(route) + 1}`} type="number" min={0} max={duration} step="0.1" value={route[key] ?? ''} onChange={event => update(route.id, { [key]:event.target.value === '' ? undefined : Number(event.target.value) })} className={field} />
    {bookmarks.length > 0 && <select aria-label={`${label} chapter for route ${config.routes.indexOf(route) + 1}`} value="" onChange={event => { if (event.target.value !== '') update(route.id, { [key]:Number(event.target.value) }); }} className={field}><option value="">Choose chapter…</option>{bookmarks.map(bookmark => <option key={bookmark.id} value={bookmark.timestamp}>{bookmark.label} · {formatTime(bookmark.timestamp)}</option>)}</select>}
  </label>;
  const previewRoute = preview.startsWith('option:') ? config.routes.find(route => route.condition === 'option' && route.optionId === preview.slice(7)) || (() => {
    const id = preview.slice(7);
    const response = source.type === 'true-false' ? { booleanAnswer:id === 'true' } : { selectedOptionId:id };
    return resolveVideoBranch(source, { response });
  })() : config.routes.find(route => route.condition === preview);
  const routeSummary = (route?: VideoBranchRoute) => !route || route.action === 'continue' ? 'Continue lesson' : route.action === 'jump' ? `Jump to ${formatTime(route.startTime || 0)}` : `Review ${formatTime(route.startTime || 0)}–${formatTime(route.endTime || 0)} → ${route.retryInteractionId ? `Retry: ${interactions.find(item => item.id === route.retryInteractionId)?.title || 'Choose question'} → ` : ''}Return to ${formatTime(route.returnTime || 0)}`;
  return <section aria-label="Adaptive video branching" className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/50 p-4">
    <h3 className="font-bold text-violet-950">Adaptive Video Branching</h3>
    <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-violet-950"><input type="checkbox" checked={config.enabled} onChange={event => onChange({ ...config, enabled:event.target.checked })} />Enable video branching</label>
    {config.enabled && <>
      <p className="text-xs leading-relaxed text-slate-600">Connect an answer to a review clip, a fresh question, and a return point. Answer-specific routes take priority over correct/incorrect routes. Answers without a route continue the lesson. A retry is shown once and belongs only to its selected path.</p>
      <div className="rounded-xl border border-violet-200 bg-white p-3 text-center text-sm font-bold text-violet-950">{interaction.title || 'This checkpoint'} · {formatTime(interaction.timestamp)}</div>
      <div className="grid gap-3 lg:grid-cols-2" aria-label="Branch paths">
        {config.routes.map((route, index) => <fieldset key={route.id} className="min-w-0 space-y-3 rounded-xl border border-violet-200 bg-white p-3">
          <legend className="px-2 text-xs font-bold text-violet-900">↓ Path {index + 1}</legend>
          <label className="block text-xs font-bold">Answer condition<select aria-label={`Condition for route ${index + 1}`} className={field} value={route.condition === 'option' ? `option:${route.optionId || ''}` : route.condition} onChange={event => update(route.id, event.target.value.startsWith('option:') ? {condition:'option',optionId:event.target.value.slice(7)} : {condition:event.target.value as 'correct' | 'incorrect',optionId:undefined})}><option value="correct">Correct answer</option><option value="incorrect">Incorrect answer</option>{perAnswer && options.map(option => <option key={option.id} value={`option:${option.id}`}>Selected: {option.text || option.id}</option>)}</select></label>
          <div aria-hidden="true" className="text-center text-violet-500">↓</div>
          <label className="block text-xs font-bold">Next step<select aria-label={`Action for route ${index + 1}`} className={field} value={route.action} onChange={event => update(route.id, {action:event.target.value as VideoBranchRoute['action']})}><option value="continue">Continue lesson</option><option value="review">Review clip → retry → return</option><option value="jump">Jump forward</option></select></label>
          {route.action !== 'continue' && timeField(route, 'startTime', route.action === 'review' ? 'Review starts (seconds)' : 'Jump destination (seconds)')}
          {route.action === 'review' && <>
            {timeField(route, 'endTime', 'Review ends (seconds)')}
            <div aria-hidden="true" className="text-center text-violet-500">↓</div>
            <label className="block text-xs font-bold">Retry question<select aria-label={`Retry question for route ${index + 1}`} value={route.retryInteractionId || ''} onChange={event => update(route.id,{retryInteractionId:event.target.value || undefined})} className={field}><option value="">No retry — return after review</option>{interactions.filter(item => item.id !== source.id && item.active !== false && supportsVideoBranching(item)).map(item => <option key={item.id} value={item.id}>{item.title} · {formatTime(item.timestamp)}</option>)}</select></label>
            <p className="text-xs text-slate-500">Create a separate question in Interactions Studio, then select it here. Retry questions are removed from the main timeline and required only on paths that use them. A correct retry can satisfy the original checkpoint without adding extra score weight.</p>
            <div aria-hidden="true" className="text-center text-violet-500">↓</div>
            {timeField(route, 'returnTime', 'Return to lesson (seconds)')}
          </>}
          {route.action === 'review' && <label className="block text-xs font-bold">Review message<input maxLength={300} className={field} value={route.message || ''} onChange={event => update(route.id,{message:event.target.value})} placeholder="Let’s review this concept, then try again." /></label>}
          <p className="rounded-lg bg-violet-50 p-2 text-xs leading-relaxed text-violet-950">{routeSummary(route)}</p>
          <button type="button" className="min-h-11 text-xs font-bold text-rose-700" onClick={() => onChange({ ...config, routes:config.routes.filter(item => item.id !== route.id) })}>Remove path {index + 1}</button>
        </fieldset>)}
      </div>
      <button type="button" disabled={config.routes.length >= 10} className="min-h-11 rounded-lg bg-violet-700 px-4 text-sm font-bold text-white disabled:opacity-50" onClick={() => onChange({ ...config, routes:[...config.routes, {id:crypto.randomUUID(),condition:config.routes.some(r => r.condition === 'incorrect') ? 'correct' : 'incorrect',action:'review',startTime:Math.max(0,interaction.timestamp - 20),endTime:Math.max(1,interaction.timestamp - 1),returnTime:Math.min(duration - 0.1,interaction.timestamp + 0.1)}] })}>Add answer path</button>
      <div aria-label="Branch preview" className="rounded-xl border border-violet-200 bg-white p-3">
        <label className="block text-xs font-bold">Simulate answer<select className={field} value={preview} onChange={event => setPreview(event.target.value)}><option value="incorrect">Incorrect answer (default route)</option><option value="correct">Correct answer (default route)</option>{perAnswer && options.map(option => <option key={option.id} value={`option:${option.id}`}>{option.text || option.id}</option>)}</select></label>
        <p role="status" className="mt-3 text-sm font-semibold text-violet-950">Checkpoint → {routeSummary(previewRoute)}</p>
      </div>
      <div aria-label="Path validation" className={`rounded-xl p-3 text-xs ${issues.length ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-900'}`}><strong>{issues.length ? 'Fix these paths before saving or publishing:' : 'Paths validated: destinations, retry questions, return points, and required checkpoints.'}</strong>{issues.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-4">{issues.map((issue,index) => <li key={index}>{issue.message}</li>)}</ul>}</div>
    </>}
  </section>;
}
