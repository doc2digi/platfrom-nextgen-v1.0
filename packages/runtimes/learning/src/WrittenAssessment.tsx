import { useEffect, useState } from 'react';
import { auth } from '../../../infrastructure/src/client/firebase';
import { aiAppCheckHeaders } from '../../../infrastructure/src/client/aiAppCheck';
import { assessmentFromFields, publicAssessment, type AssessmentState, type PublicAssessment, type QuestionFeedback } from './writtenAssessmentModel';
import type { Block } from '../../../domain/src/course/courseModel';

export type AssessmentAddress = { authorId: string; courseId: string; pageId: string };

async function send(address: AssessmentAddress, blockId: string, data?: object): Promise<AssessmentState> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to submit your assessment.');
  const details = { ...address, blockId };
  const response = await fetch('/api/studio/assessment?' + new URLSearchParams(details), {
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json',
      ...(data ? await aiAppCheckHeaders() : {}) },
    ...(data && { method: 'POST', body: JSON.stringify({ ...details, ...data }) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Assessment service is unavailable.');
  return result;
}
function Feedback({ feedback, prompt }: { feedback: QuestionFeedback; prompt?: string }) {
  return <div className="cv-assessment-feedback">
    {prompt && <p><strong>{prompt}</strong></p>}
    <strong>{feedback.earned} / {feedback.marks} marks</strong>
    <p>{feedback.feedback}</p>
    <details><summary>Model answer</summary><p>{feedback.modelAnswer}</p></details>
  </div>;
}
export function WrittenAssessment({ block, address }: { block: Block; address?: AssessmentAddress }) {
  const [state, setState] = useState<AssessmentState>({});
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [revisionAnswer, setRevisionAnswer] = useState('');
  const [busy, setBusy] = useState(!!address);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(!address);
  const [requestVersion, retry] = useState(0);
  const [review, setReview] = useState(false);
  const assessmentSource = block.fields.assessmentPublic || block.fields.assessment;
  let model: PublicAssessment | undefined;
  try {
    model = block.fields.assessmentPublic ? JSON.parse(block.fields.assessmentPublic) : publicAssessment(assessmentFromFields(block.fields));
  } catch { /* Drafts can be incomplete. */ }
  useEffect(() => {
    if (!address || !assessmentSource) return;
    let active = true;
    setBusy(true);
    setReady(false);
    setError('');
    void send(address, block.id).then(result => {
      if (active) { setState(result); setReady(true); }
    }).catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [address?.authorId, address?.courseId, address?.pageId, block.id, assessmentSource, requestVersion]);

  async function submit(data: object) {
    if (!address || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await send(address, block.id, data);
      if (result.revision?.id !== state.revision?.id) setRevisionAnswer('');
      setState(result);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  const revision = state.revision;
  const original = model?.sections.flatMap(section => section.questions) ?? [];
  return <div className="cv-written-assessment">
    <h3>{block.fields.title || 'Assessment'}</h3>
    {block.fields.body && <p>{block.fields.body}</p>}
    {!model ? <p>This assessment is still being prepared.</p> : <>
      <p>{model.totalMarks} marks · {original.length} written questions</p>
      {!address && <p>Preview questions. Learner submissions are available on shared lesson pages.</p>}
      {error && <div role="alert">{error} {!ready && <button type="button" onClick={() => retry(value => value + 1)}>Retry loading</button>}</div>}
      {address && busy && <p role="status">{ready ? 'Updating assessment…' : 'Loading assessment…'}</p>}
      {state.result ? <>
        <p><strong>Original assessment score {state.result.earned} / {state.result.total}</strong></p>
        <button type="button" aria-expanded={review} onClick={() => setReview(!review)}>{review ? 'Hide assessment feedback' : 'Review original answers'}</button>
        {review && state.result.questions.map(item => <Feedback key={item.id} feedback={item} prompt={original.find(question => question.id === item.id)?.prompt}/>)}
        {state.previous && <div><h4>Last revision feedback</h4><Feedback feedback={state.previous}/></div>}
        {revision ? <form onSubmit={event => {
          event.preventDefault();
          void submit({ action: 'revise', questionId: revision.id, answer: revisionAnswer });
        }}>
          <h4>Revision question {revision.index} of {revision.count}</h4>
          <label>{revision.prompt} ({revision.marks} marks)<textarea rows={3} maxLength={1800} value={revisionAnswer}
            onChange={event => setRevisionAnswer(event.target.value)} required disabled={busy}/></label>
          {revision.hint && <p>Hint used. {revision.hint}</p>}
          <div className="studio-actions">
            {revision.hintAvailable && !revision.hintUsed && <button type="button" disabled={busy}
              onClick={() => void submit({ action: 'hint', questionId: revision.id })}>Show hint</button>}
            <button type="submit" disabled={busy || !revisionAnswer.trim()}>Check answer and continue</button>
          </div>
        </form> : state.complete && <p role="status">Revision complete.</p>}
      </> : ready && <form onSubmit={event => {
        event.preventDefault();
        void submit({ action: 'submit', answers: responses });
      }}>
        {model.sections.map((section, index) => <fieldset key={index}><legend>{section.title}</legend>
          {section.questions.map(question => <label key={question.id}>{question.prompt} ({question.marks} marks)
            {address && <textarea rows={3} maxLength={1800} value={responses[question.id] ?? ''} disabled={busy}
              onChange={event => setResponses({ ...responses, [question.id]: event.target.value })}/>}</label>)}
        </fieldset>)}
        {address && <button type="submit" disabled={busy}>Submit assessment</button>}
      </form>}
    </>}
  </div>;
}
