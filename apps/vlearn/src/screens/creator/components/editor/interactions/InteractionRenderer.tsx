import { checkpointGrading } from '../../../../../../../../packages/domain/src/project/checkpointGrading';
import { StructuredInteractionView } from './StructuredInteractionView';
import { isStructuredInteraction } from '../../../../../../../../packages/domain/src/project/structuredInteractions';
import { MistakeImage } from './MistakeImage';
import { InteractionMediaView } from './InteractionMediaView';
import { aiAppCheckHeaders } from '../../../../../../../../packages/infrastructure/src/client/aiAppCheck';
import { AdaptivePractice } from './AdaptivePractice';
import { supportsAdaptivePractice, conceptTags } from '../../../../../../../../packages/domain/src/project/adaptivePractice';
import { lazy, Suspense } from 'react';
import { createCodingWorkspace, type CodingWorkspaceDocument } from '../../../../../../../../packages/domain/src/coding/types';
const CodingWorkspace = lazy(() => import('../../../../../../../academy/src/coding/CodingWorkspace').then(m => ({ default: m.CodingWorkspace })));
import { useRouter, type AppRoute } from '../../../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import type { ConfidenceAnswerInteraction, ConceptCheckInteraction, FillBlankInteraction, MultipleChoiceInteraction, PredictionPauseInteraction, SpotTheMistakeInteraction, TrueFalseInteraction, PopupTextInteraction, StickyNoteInteraction, CodeSandboxInteraction } from '../../../../../../../../packages/domain/src/project/types';
import { InteractionShell } from './InteractionShell';
import type { InteractionContentProps, InteractionStatus } from './types';

const confidenceValue = (value: number): 'low' | 'medium' | 'high' => value < 35 ? 'low' : value < 70 ? 'medium' : 'high';
const confidenceLabel = (value: number) => value < 35 ? 'Guessing' : value < 70 ? 'Somewhat sure' : 'Very sure';

export function InteractionRenderer(props: InteractionContentProps) {
  const key = props.interaction.id;
  const adaptive = props.mode === 'learner' && conceptTags(props.interaction.conceptTags).length > 0 && supportsAdaptivePractice(props.interaction);
  const grading = checkpointGrading(props.interaction);
  return <>
    <p aria-label="Checkpoint grading" className="mb-3 rounded-lg border border-current/20 px-3 py-2 text-xs font-semibold">
      {grading.graded ? `Graded / ${grading.points} ${grading.points === 1 ? 'point' : 'points'}` : 'Practice / Does not affect your score'}
    </p>
    {adaptive ? <AdaptivePractice key={key} props={props} render={content => <InteractionBody key={content.interaction.id} {...content} />} /> : <InteractionBody key={key} {...props} />}
  </>;

}

function InteractionBody(props: InteractionContentProps) {
  const { interaction } = props;
  if (isStructuredInteraction(interaction)) return <StructuredInteractionView {...props} interaction={interaction} />;
  switch (interaction.type) {
    case 'multiple-choice': return <ChoiceInteraction {...props} interaction={interaction} />;
    case 'prediction-pause': return <PredictionInteraction {...props} interaction={interaction} />;
    case 'confidence-answer': return <ConfidenceInteraction {...props} interaction={interaction} />;
    case 'spot-the-mistake': return <MistakeInteraction {...props} interaction={interaction} />;
    case 'fill-blank': return <FillBlank {...props} interaction={interaction} />;
    case 'true-false': return <TrueFalse {...props} interaction={interaction} />;
    case 'popup-text': return <PopupText {...props} interaction={interaction} />;
    case 'concept-check': return <ConceptCheck {...props} interaction={interaction} />;
    case 'code': return <CodeSandbox {...props} interaction={interaction} />;
    case 'sticky-note': return <StickyNote {...props} interaction={interaction} />;
    case 'hotspot': return null;
  }
}

function ChoiceRows({ options, selected, submitted, allowMultiple, onChange }: { options: MultipleChoiceInteraction['options']; selected: string[]; submitted: boolean; allowMultiple?: boolean; onChange: (id: string) => void }) {
  return <fieldset className="iv-options"><legend className="iv-sr-only">Choose {allowMultiple ? 'all answers that apply' : 'one answer'}</legend>{options.map((option, index) => {
    const chosen = selected.includes(option.id); const correct = submitted && option.isCorrect; const wrong = submitted && chosen && !option.isCorrect;
    return <label key={option.id} className={`iv-option ${chosen ? 'iv-option--selected' : ''} ${correct ? 'iv-option--correct' : ''} ${wrong ? 'iv-option--incorrect' : ''}`}>
      <input type={allowMultiple ? 'checkbox' : 'radio'} name="iv-answer" checked={chosen} disabled={submitted} onChange={() => onChange(option.id)} />
      <span className="iv-option__marker">{String.fromCharCode(65 + index)}</span><span className="min-w-0 flex-1"><span>{option.text}</span><InteractionMediaView media={option.media} compact /></span>
    </label>;
  })}</fieldset>;
}

function ChoiceInteraction({ interaction, onComplete, onRetryAnswer, onPracticeAnswer }: InteractionContentProps & { interaction: MultipleChoiceInteraction }) {
  const [selected, setSelected] = useState<string[]>([]); const [status, setStatus] = useState<InteractionStatus>('answering');
  const correct = status === 'correct'; const submitted = correct || status === 'incorrect';
  const submit = () => { const expected = interaction.options.filter(x => x.isCorrect).map(x => x.id); const ok = selected.length === expected.length && selected.every(x => expected.includes(x)); onPracticeAnswer?.({ selectedOptionIds: selected }); setStatus(ok ? 'correct' : 'incorrect'); };
  const toggle = (id: string) => setSelected(old => interaction.allowMultiple ? old.includes(id) ? old.filter(x => x !== id) : [...old, id] : [id]);
  return <InteractionShell media={interaction.media} eyebrow="Knowledge check" title={interaction.question} hint={interaction.allowMultiple ? 'Select all answers that apply.' : 'Choose one answer.'} required={interaction.required} status={status} feedback={<><strong>{correct ? 'Correct.' : 'Not quite.'}</strong><p>{interaction.explanation || interaction.options.find(x => selected.includes(x.id))?.feedback || 'Review the explanation and try again.'}</p></>} secondaryLabel={submitted && !correct ? 'Try again' : undefined} onSecondary={() => { onRetryAnswer?.({selectedOptionId: selected[0], selectedOptionIds: selected}); setSelected([]); setStatus('answering'); }} primaryLabel={submitted ? 'Continue' : 'Submit answer'} primaryDisabled={!selected.length} onPrimary={submitted ? () => onComplete?.(correct, { selectedOptionId: selected[0], selectedOptionIds: selected, mediaTime: interaction.timestamp }) : submit}>
    <ChoiceRows options={interaction.options} selected={selected} submitted={submitted} allowMultiple={interaction.allowMultiple} onChange={toggle} />
  </InteractionShell>;
}

function PredictionInteraction({ interaction, onComplete }: InteractionContentProps & { interaction: PredictionPauseInteraction }) {
  const [selected, setSelected] = useState<string[]>([]); const [confidence, setConfidence] = useState(50); const [locked, setLocked] = useState(false);
  const chosen = interaction.options.find(x => selected.includes(x.id));
  return <InteractionShell media={interaction.media} eyebrow="Prediction pause" title={interaction.prompt} hint="Predict first. Your response is saved but not graded." required={interaction.required} status={locked ? 'correct' : 'answering'} feedback={locked ? <><strong>Prediction submitted.</strong><p>{interaction.revealMessage || 'Continue to compare your prediction with what happens next.'}</p></> : undefined} primaryLabel={locked ? 'Continue watching' : 'Submit prediction'} primaryDisabled={!selected.length} onPrimary={locked ? () => onComplete?.(true, { selectedOptionId: selected[0], confidence: confidenceValue(confidence), matchedExpectedOutcome: Boolean(chosen?.isExpectedOutcome), mediaTime: interaction.timestamp }) : () => setLocked(true)}>
    <ChoiceRows options={interaction.options.map(x => ({ ...x, isCorrect: Boolean(x.isExpectedOutcome) }))} selected={selected} submitted={false} onChange={id => setSelected([id])} />
    {interaction.allowConfidence && <ConfidencePicker value={confidence} onChange={setConfidence} />}
  </InteractionShell>;
}

function ConfidencePicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <div className="iv-confidence"><div><strong>How confident are you?</strong><span>{confidenceLabel(value)}</span></div><input aria-label="Confidence" type="range" min="0" max="100" value={value} onChange={e => onChange(Number(e.target.value))} /><small>Confidence personalizes review; it does not change marks.</small></div>;
}

function ConfidenceInteraction({ interaction, onComplete }: InteractionContentProps & { interaction: ConfidenceAnswerInteraction }) {
  const [selected, setSelected] = useState<string[]>([]); const [confidence, setConfidence] = useState(50); const [status, setStatus] = useState<InteractionStatus>('answering'); const submitted = status === 'correct' || status === 'incorrect';
  const submit = () => { const option = interaction.options.find(x => x.id === selected[0]); setStatus(option?.isCorrect ? 'correct' : 'incorrect'); };
  return <InteractionShell media={interaction.media} eyebrow="Confidence + answer" title={interaction.question} hint="Rate your confidence, then choose an answer." required={interaction.required} status={status} feedback={<><strong>{status === 'correct' ? 'Correct.' : 'Review this one.'}</strong><p>{interaction.options.find(x => x.id === selected[0])?.feedback || interaction.explanation || 'Compare your confidence with the result.'}</p></>} primaryLabel={submitted ? 'Continue' : 'Submit'} primaryDisabled={!selected.length} onPrimary={submitted ? () => onComplete?.(status === 'correct', { selectedOptionId: selected[0], confidence: confidenceValue(confidence), mediaTime: interaction.timestamp }) : submit}>
    <ConfidencePicker value={confidence} onChange={setConfidence} /><ChoiceRows options={interaction.options} selected={selected} submitted={submitted} onChange={id => setSelected([id])} />
  </InteractionShell>;
}

function MistakeInteraction({ interaction, onComplete, onRetryAnswer }: InteractionContentProps & { interaction: SpotTheMistakeInteraction }) {
  const [selected, setSelected] = useState<string[]>([]); const [status, setStatus] = useState<InteractionStatus>('answering'); const submitted = status === 'correct' || status === 'incorrect';
  const submit = () => { const expected = interaction.hotspots.filter(x => x.correct).map(x => x.id).sort(); const answer = [...selected].sort(); setStatus(expected.length === answer.length && expected.every((x, i) => x === answer[i]) ? 'correct' : 'incorrect'); };
  return <InteractionShell eyebrow="Spot the mistake" title={interaction.instruction} hint="Select all regions containing a mistake." required={interaction.required} status={status} feedback={<><strong>{status === 'correct' ? 'Well spotted.' : 'That is not the complete mistake.'}</strong><p>{interaction.hotspots.find(x => selected.includes(x.id))?.feedback}</p></>} secondaryLabel={submitted && status === 'incorrect' ? 'Try again' : undefined} onSecondary={() => { onRetryAnswer?.({selectedHotspotIds: [...selected]}); setSelected([]); setStatus('answering'); }} primaryLabel={submitted ? 'Continue' : 'Check selection'} primaryDisabled={!selected.length} onPrimary={submitted ? () => onComplete?.(status === 'correct', { selectedHotspotIds: [...selected], mediaTime: interaction.timestamp }) : submit}>
    {interaction.media?.kind === 'image' ? <MistakeImage media={interaction.media} spots={interaction.hotspots} selected={selected} submitted={submitted} onToggle={id=>setSelected(current=>current.includes(id) ? current.filter(item=>item !== id) : [...current,id])} /> : <div className="iv-options">{interaction.hotspots.map((spot, i) => <button type="button" key={spot.id} disabled={submitted} onClick={() => setSelected(current => current.includes(spot.id) ? current.filter(id => id !== spot.id) : [...current, spot.id])} className={`iv-option ${selected.includes(spot.id) ? 'iv-option--selected' : ''} ${submitted && spot.correct ? 'iv-option--correct' : ''}`}><span className="iv-option__marker">{i + 1}</span><span>{spot.feedback || `Marked area ${i + 1}`}</span></button>)}</div>}
  </InteractionShell>;
}

function FillBlank({ interaction, onComplete, onRetryAnswer, onPracticeAnswer }: InteractionContentProps & { interaction: FillBlankInteraction }) {
  const answers = useMemo(() => interaction.correctAnswers?.length ? interaction.correctAnswers : interaction.correctAnswer ? [interaction.correctAnswer] : [], [interaction]); const [value, setValue] = useState(''); const [status, setStatus] = useState<InteractionStatus>('answering'); const submitted = status === 'correct' || status === 'incorrect';
  const submit = () => { onPracticeAnswer?.({ text: value }); const normal = (x: string) => interaction.caseSensitive ? x.trim() : x.trim().toLocaleLowerCase(); setStatus(answers.some(x => normal(x) === normal(value)) ? 'correct' : 'incorrect'); };
  return <InteractionShell media={interaction.media} eyebrow="Fill in the blank" title={interaction.question || interaction.prompt || interaction.title} hint="Type the missing word or phrase." required={interaction.required} status={status} feedback={<><strong>{status === 'correct' ? 'Correct.' : 'Not quite.'}</strong><p>{interaction.explanation || (answers.length ? `Accepted answer: ${answers[0]}` : 'Review the relevant moment.')}</p></>} secondaryLabel={submitted && status === 'incorrect' ? 'Try again' : undefined} onSecondary={() => { onRetryAnswer?.({textAnswer: value}); setValue(''); setStatus('answering'); }} primaryLabel={submitted ? 'Continue' : 'Check answer'} primaryDisabled={!value.trim()} onPrimary={submitted ? () => onComplete?.(status === 'correct', { textAnswer: value, mediaTime: interaction.timestamp }) : submit}>
    {interaction.templateText && <div className="iv-code-context">{interaction.templateText.replace(/\[[^\]]+\]/g, '[_____]')}</div>}<label className="iv-field-label">Your answer<input className="iv-field iv-field--fill-blank" value={value} disabled={submitted} onChange={e => setValue(e.target.value)} autoComplete="off" /></label>
  </InteractionShell>;
}

function TrueFalse({ interaction, onComplete, onPracticeAnswer }: InteractionContentProps & { interaction: TrueFalseInteraction }) {
  const [selection, setSelection] = useState<boolean | null>(null); const [status, setStatus] = useState<InteractionStatus>('answering'); const submitted = status === 'correct' || status === 'incorrect'; const choose = (value: boolean) => { onPracticeAnswer?.({ boolean: value }); setSelection(value); setStatus(value === interaction.isTrue ? 'correct' : 'incorrect'); };
  return <InteractionShell media={interaction.media} eyebrow="True or false" title={interaction.statement || interaction.question || interaction.title} hint="Choose one answer." required={interaction.required} status={status} feedback={<><strong>{status === 'correct' ? 'Correct.' : 'Not quite.'}</strong><p>{interaction.explanation}</p></>} primaryLabel={submitted ? 'Continue' : undefined} onPrimary={() => onComplete?.(status === 'correct', { booleanAnswer: selection ?? undefined, mediaTime: interaction.timestamp })}>
    <div className="iv-true-false"><button type="button" disabled={submitted} className={selection === true ? 'is-selected' : ''} onClick={() => choose(true)}>True</button><button type="button" disabled={submitted} className={selection === false ? 'is-selected' : ''} onClick={() => choose(false)}>False</button></div>
  </InteractionShell>;
}

function PopupText({ interaction, onComplete, onResumeVideo }: InteractionContentProps & { interaction: PopupTextInteraction }) {
  return <InteractionShell media={interaction.media} eyebrow="Key idea" title={interaction.title} hint="Pause and connect this idea to what you just watched." required={interaction.required} primaryLabel={interaction.buttonText || 'Got it'} onPrimary={() => { onComplete?.(true, { mediaTime: interaction.timestamp }); onResumeVideo?.(); }}>
    <div className="iv-information">{interaction.body || interaction.content}</div>{(interaction.linkUrl || interaction.targetUrl) && <a className="iv-link" href={interaction.linkUrl || interaction.targetUrl} target="_blank" rel="noreferrer">{interaction.linkLabel || 'Open resource'}</a>}
  </InteractionShell>;
}

function ConceptCheck({ interaction, onComplete, onSeek, transcript, videoTitle, aiProjectId, aiDeploymentId, preparedAIPreview }: InteractionContentProps & { interaction: ConceptCheckInteraction }) {
  const { navigate } = useRouter();
  const { user } = useAuth(); const [answer, setAnswer] = useState(''); const [loading, setLoading] = useState(false); const [error, setError] = useState(''); const [evaluation, setEvaluation] = useState<{ isCorrect?: boolean; feedback?: string; missedConcepts?: string[]; revisitTimestamp?: number } | null>(null);
  const evaluate = async () => { if (!answer.trim() || loading || preparedAIPreview) return; setLoading(true); setError(''); try { const token = user ? await user.getIdToken() : ''; const response = await fetch('/api/concept-check/evaluate', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(await aiAppCheckHeaders()), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ projectId: aiProjectId, deploymentId: aiDeploymentId, interactionId: interaction.id, learnerAnswer: answer }) }); const data = await response.json(); if (!response.ok) throw new Error(data?.error || 'Unable to evaluate this response.'); setEvaluation(data); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to evaluate this response.'); } finally { setLoading(false); } };
  if (preparedAIPreview) return <InteractionShell eyebrow="Practice reflection" title={interaction.question} hint="Think through your answer, then compare it with the lesson guidance. This demo reflection is not AI graded." required={interaction.required} primaryLabel="Continue" onPrimary={() => onComplete?.(undefined, { textAnswer: answer, mediaTime: interaction.timestamp })}><label className="iv-field-label">Your explanation<textarea className="iv-field iv-field--textarea" value={answer} onChange={e => setAnswer(e.target.value)} /></label><details className="mt-3"><summary>See lesson guidance</summary><p>{interaction.evaluationHint || 'Rewatch the preceding explanation and compare it with your answer.'}</p></details></InteractionShell>;
  if (!user) return <InteractionShell eyebrow="Concept check" title={interaction.question} hint="Sign in to get AI feedback on your explanation. Your guest progress will be saved to your account." required={interaction.required} children={null} primaryLabel="Sign in for AI feedback" onPrimary={() => navigate(`/auth/sign-in?returnTo=${encodeURIComponent(window.location.pathname)}` as AppRoute)} />;
  const status: InteractionStatus = loading ? 'submitting' : evaluation ? evaluation.isCorrect ? 'correct' : 'incorrect' : 'answering';
  return <InteractionShell eyebrow="Concept check" title={interaction.question} hint={interaction.promptHint || 'Explain it in your own words.'} required={interaction.required} status={status} feedback={evaluation ? <><strong>{evaluation.isCorrect ? 'You have it.' : 'Review this concept.'}</strong><p>{evaluation.feedback}</p>{Number.isFinite(evaluation.revisitTimestamp) && <button className="iv-inline-action" type="button" onClick={() => onSeek?.(Number(evaluation.revisitTimestamp))}>Rewatch the key moment</button>}</> : undefined} secondaryLabel={error && !loading && answer.trim() ? 'Submit for review & continue' : undefined} onSecondary={() => onComplete?.(undefined, { textAnswer: answer.trim(), reviewStatus: 'pending', mediaTime: interaction.timestamp })} primaryLabel={evaluation ? 'Continue' : error ? 'Retry AI feedback' : 'Check understanding'} primaryDisabled={!answer.trim()} onPrimary={evaluation ? () => onComplete?.(Boolean(evaluation.isCorrect), { textAnswer: answer.trim(), mediaTime: interaction.timestamp }) : () => void evaluate()}>
    <label className="iv-field-label">Your explanation<textarea className="iv-field iv-field--textarea" value={answer} disabled={Boolean(evaluation)} onChange={e => setAnswer(e.target.value)} /></label>{error && <p className="iv-error" role="alert">{error} Your answer is still here. Retry or submit it for review without an AI grade.</p>}
  </InteractionShell>;
}

function StickyNote({ interaction, onComplete, onSaveNote }: InteractionContentProps & { interaction: StickyNoteInteraction }) {
  const storageKey = `vlearn:sticky-note:${interaction.id}`; const [note, setNote] = useState(() => localStorage.getItem(storageKey) ?? interaction.content ?? ''); const [saved, setSaved] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => localStorage.setItem(storageKey, note), 300); return () => window.clearTimeout(timer); }, [note, storageKey]);
  const time = `${Math.floor(interaction.timestamp / 60)}:${String(Math.floor(interaction.timestamp % 60)).padStart(2, '0')}`;
  return <InteractionShell eyebrow="Sticky note" title={interaction.title || 'Capture this moment'} hint={`Attached to ${time} · Draft autosaved`} required={interaction.required} primaryLabel={saved ? 'Continue' : 'Save note'} primaryDisabled={!note.trim()} onPrimary={async () => { if (!saved) { localStorage.setItem(storageKey, note.trim()); await onSaveNote?.({ text: note.trim(), timestamp: interaction.timestamp, tag: 'interaction' }); setSaved(true); } else onComplete?.(true, { mediaTime: interaction.timestamp }); }}>
    <label className="iv-field-label">Your note<textarea className="iv-field iv-field--textarea iv-note" value={note} onChange={e => { setNote(e.target.value); setSaved(false); }} /></label>{saved && <p className="iv-saved"><Save size={15} /> Saved to Notes</p>}
  </InteractionShell>;
}

function CodeSandbox({ interaction, onComplete }: InteractionContentProps & { interaction: CodeSandboxInteraction }) {
  const [work, setWork] = useState<CodingWorkspaceDocument>(() => structuredClone(interaction.workspace || createCodingWorkspace(interaction.codeLanguage, interaction.codeSnippet)));
  return <InteractionShell eyebrow="Coding practice" title={interaction.title} hint={interaction.description || 'Edit and run without leaving the lesson.'} required={interaction.required} primaryLabel="Submit practice & continue" primaryDisabled={!work.files[work.language].trim()} onPrimary={() => onComplete?.(undefined, { mediaTime: interaction.timestamp, workspace: work })}>
    <Suspense fallback={<p>Loading Coding Workspace...</p>}><CodingWorkspace compact value={work} onChange={setWork} enabledLanguages={interaction.workspace ? undefined : [interaction.codeLanguage]} /></Suspense>
  </InteractionShell>;
}
