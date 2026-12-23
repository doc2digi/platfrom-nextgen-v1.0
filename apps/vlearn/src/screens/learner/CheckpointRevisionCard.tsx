import { Check, Clock3 } from 'lucide-react';
import type { LearnerInteractionEvent } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { formatTime } from '../../../../../packages/domain/src/shared/helpers';

export function CheckpointRevisionCard({ event, index, attempts = [] }: { event: LearnerInteractionEvent; index: number; attempts?: LearnerInteractionEvent[] }) {
  const revision = event.revision;
  return <article className="rounded-2xl border border-[#dfe5d8] bg-[#fcfdf9] p-5" aria-label={`Revision checkpoint ${index + 1}`}>
    <div className="mb-3 flex flex-wrap items-center gap-3 text-[10px] font-semibold uppercase tracking-wide text-[#87917f]"><span>Checkpoint {index + 1}</span><span className="inline-flex items-center gap-1"><Clock3 size={12} />{formatTime(event.mediaTime || 0)}</span><span>{event.interactionType?.replaceAll('-', ' ') || 'Learning checkpoint'}</span></div>
    <h3 className="whitespace-pre-wrap break-words text-base font-bold leading-7 text-[#253626]">{revision?.question || revision?.title || 'Earlier checkpoint'}</h3>
    {attempts.length > 0 && <details className="mt-3">
      <summary className="cursor-pointer text-sm font-semibold">{attempts.length} recorded attempts ? {attempts.filter(attempt => attempt.correct === false).length} incorrect</summary>
      <ol className="mt-2 space-y-2 text-sm">
        {attempts.map((attempt, i) => <li key={attempt.id}>
          Attempt {attempt.attemptNumber || i + 1} ? {attempt.correct === true ? 'Correct' : attempt.correct === false ? 'Incorrect' : 'Result unavailable'} ? {attempt.answerSeconds === undefined ? 'Time not recorded' : formatTime(attempt.answerSeconds)}
          <p>Answer: {attempt.revision?.learnerAnswer || attempt.revision?.options?.filter(option => option.selected).map(option => option.text).join(', ') || 'Answer not recorded'}</p>
        </li>)}
      </ol>
    </details>}
    {!revision ? <p className="mt-3 text-sm text-[#7a8671]">Revision content is not available for this earlier checkpoint.</p> : <>
      {revision.options?.length ? <ul className="mt-4 space-y-2" aria-label="Answer choices">{revision.options.map((option, optionIndex) => <li key={optionIndex} className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${option.correct ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-[#e6eadf] bg-white text-[#68795f]'}`}><span aria-hidden="true" className="mt-0.5 shrink-0">{option.correct ? <Check size={15} /> : `${String.fromCharCode(65 + optionIndex)}.`}</span><span className="min-w-0 whitespace-pre-wrap break-words">{option.text}{option.correct && <span className="ml-2 text-[10px] font-bold uppercase">Correct answer</span>}{option.selected && <span className="ml-2 text-[10px] font-bold uppercase text-[#a66d28]">Your choice</span>}</span></li>)}</ul> : null}
      {revision.learnerAnswer && <div className="mt-4"><p className="text-xs font-bold text-[#87917f]">Your answer</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#536740]">{revision.learnerAnswer}</p></div>}
      {revision.correctAnswer && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3"><p className="text-xs font-bold text-emerald-800">{event.interactionType === 'prediction-pause' ? 'Expected outcome' : 'Correct answer'}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-emerald-900">{revision.correctAnswer}</p></div>}
      {revision.explanation && <div className="mt-4"><p className="text-xs font-bold text-[#87917f]">Explanation</p><p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-[#68795f]">{revision.explanation}</p></div>}
      {revision.answerNote && <p className="mt-4 rounded-lg bg-[#f1f4eb] px-3 py-2.5 text-xs leading-5 text-[#7a8671]">{revision.answerNote}</p>}
    </>}
  </article>;
}
