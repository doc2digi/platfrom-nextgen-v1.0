import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { gradePracticeAnswer, nextPracticeQuestion, verifiedPracticeOutcomes, type PracticeAnswer, type PracticeAttempt, type PracticeQuestion } from '../../../../../../../../packages/domain/src/project/adaptivePractice';
import type { CompletionResponse, InteractionContentProps } from './types';

export function AdaptivePractice({ props, render }: { props: InteractionContentProps; render: (props: InteractionContentProps) => ReactNode }) {
  const original = props.interaction;
  const [question, setQuestion] = useState<PracticeQuestion | null>(null);
  const [branch, setBranch] = useState<ReturnType<typeof nextPracticeQuestion>>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const firstAnswer = useRef<PracticeAnswer | null>(null);
  const firstHint = useRef(false);
  const attempts = useRef<PracticeAttempt[]>([]);
  const baseResult = useRef<{ correct?: boolean; response?: CompletionResponse }>({});
  const hint = question?.hint || (!question ? original.adaptivePractice?.hint : undefined);
  const current: AnyInteraction = question ? { ...original, media:undefined, id: question.id, type: 'multiple-choice', question: question.question, options: question.options, allowMultiple: false, explanation: question.explanation, required: false, contributesToScore: false, points: 0, adaptivePractice: undefined } : original;
  const finish = () => props.onComplete?.(baseResult.current.correct, { ...baseResult.current.response, adaptivePractice: { attempts: attempts.current } });
  const complete = (correct?: boolean, response?: CompletionResponse) => {
    if (!question) baseResult.current = { correct, response };
    if (firstAnswer.current) attempts.current.push({ questionId: question?.id || 'base', answer: firstAnswer.current, hintUsed: firstHint.current });
    const next = nextPracticeQuestion(original, verifiedPracticeOutcomes(original, attempts.current));
    if (next) setBranch(next); else finish();
  };
  return <div>
    {!branch && (original.adaptivePractice?.enabled || hint) && (
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        {original.adaptivePractice?.enabled && <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">Adaptive practice enabled</span>}
        {hint && <button type="button" className="min-h-10 cursor-pointer text-xs font-semibold text-emerald-300 underline" aria-expanded={hintOpen} onClick={() => { setHintUsed(true); setHintOpen(open => !open); }}>{hintOpen ? 'Hide hint' : 'Show hint'}</button>}
      </div>
    )}
    {branch ? <section className="rounded-xl border bg-white p-4 text-sm"><p>{branch.reason}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" className="min-h-10 rounded-lg bg-emerald-700 px-3 font-bold text-white" onClick={() => { setQuestion(branch.question); firstAnswer.current = null; setHintUsed(false); setHintOpen(false); setBranch(null); }}>Try {branch.question.difficulty} practice</button><button type="button" className="min-h-10 rounded-lg border px-3 font-bold" onClick={finish}>Continue lesson</button></div></section> : <>
      {hint && hintOpen && <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">{hint}</p>}
      {render({ ...props, interaction: current, onPracticeAnswer: answer => { if (!firstAnswer.current && gradePracticeAnswer(question || original, answer) !== undefined) { firstAnswer.current = answer; firstHint.current = hintUsed; } }, onComplete: complete })}
    </>}
  </div>;
}
