import { useState } from 'react';
import { Sparkles, RefreshCw, Check, X, AlertCircle } from 'lucide-react';
import { auth } from '../../../../packages/infrastructure/src/client/firebase';
import { aiAppCheckHeaders } from '../../../../packages/infrastructure/src/client/aiAppCheck';
import { type Block, type Course, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { type AssistantAction, type AssistantResult } from './assistantContract';
import { registry } from '../../../../packages/runtimes/learning/src/blockRegistry';

type Suggestion = { title: string; body: string; question?: string; options?: string[]; answer?: number; hint?: string; kind: string };
const activityKinds = new Set(['prediction', 'explanation-response']);
const practiceKinds = new Set(['practice', 'concept-check']);
const textKinds = new Set(['rich-text', 'heading', 'callout', 'takeaway', 'fact', 'code', 'math', 'interactive']);

/** Uses the existing, authenticated Gemini Studio endpoint. Suggestions are never applied automatically. */
export function BlockAIAssistant({ uid, course, page, block, saved, apply, close }: {
  uid: string; course: Course; page: CourseNode; block: Block; saved: boolean;
  apply: (next: Block) => void; close: () => void;
}) {
  const [guidance, setGuidance] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [picked, setPicked] = useState(0);
  const [baseRevision, setBaseRevision] = useState<number | null>(null);
  const [sourceFields, setSourceFields] = useState('');
  const action: AssistantAction = activityKinds.has(block.kind) ? 'activity' : practiceKinds.has(block.kind) ? 'practice' : 'page';
  const canPopulate = textKinds.has(block.kind) || activityKinds.has(block.kind) || practiceKinds.has(block.kind);
  const label = registry[block.kind]?.label ?? block.kind;
  const stale = baseRevision !== null && (course.revision !== baseRevision || JSON.stringify(block.fields) !== sourceFields);

  async function generate() {
    setBusy(true); setError(''); setSuggestions([]);
    try {
      const user = auth.currentUser;
      if (!user || user.uid !== uid) throw new Error('Please sign in again.');
      const response = await fetch('/api/studio/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}`, ...await aiAppCheckHeaders() },
        body: JSON.stringify({ courseId: course.id, revision: course.revision, pageId: page.id, blockId: block.id, action, guidance }),
      });
      const result = await response.json() as AssistantResult & { message?: string };
      if (!response.ok) throw new Error(result.message || 'Could not generate content.');
      if (!('blocks' in result) || !result.blocks?.length) throw new Error('AI returned no usable content.');
      const matches = result.blocks.filter(item => {
        if (activityKinds.has(block.kind)) return item.kind === block.kind;
        if (practiceKinds.has(block.kind)) return item.kind === 'practice';
        return true;
      });
      if (!matches.length) throw new Error('No compatible suggestion was generated. Try a different instruction.');
      setSuggestions(matches); setPicked(0); setBaseRevision(course.revision); setSourceFields(JSON.stringify(block.fields));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Generation failed.'); }
    finally { setBusy(false); }
  }
  function accept() {
    const suggestion = suggestions[picked];
    if (!suggestion || stale) return;
    const fields = { ...block.fields };
    if ('title' in fields) fields.title = suggestion.title;
    if ('body' in fields) fields.body = suggestion.body || suggestion.title;
    if ('question' in fields) fields.question = suggestion.question || suggestion.body || suggestion.title;
    if ('options' in fields && suggestion.options?.length) fields.options = suggestion.options.join('\n');
    if ('answer' in fields && suggestion.answer) fields.answer = String(suggestion.answer);
    if ('hint' in fields) fields.hint = suggestion.hint || '';
    apply({ ...block, fields, updatedAt: Date.now() }); close();
  }
  return <section className="studio-block-ai" aria-label={`AI content for ${label}`}>
    <div className="studio-block-ai-head"><Sparkles size={17}/><strong>Generate with AI</strong><button type="button" onClick={close} aria-label="Close AI assistant"><X size={16}/></button></div>
    <p>Improve this <strong>{label}</strong> for your learners. You review everything before applying.</p>
    {!canPopulate && <p className="studio-ai-note"><AlertCircle size={15}/> AI can suggest text for this block. Media URLs and layout settings must still be configured manually.</p>}
    <label>What should AI create or improve?
      <textarea rows={3} maxLength={240} value={guidance} onChange={event => setGuidance(event.target.value)} placeholder="E.g. Explain with an everyday example, simple language and a misconception to avoid" />
    </label>
    <div className="studio-ai-chips">{['Make it simpler', 'Add a real-life example', 'Make it engaging'].map(value =>
      <button type="button" key={value} onClick={() => setGuidance(value)}>{value}</button>)}</div>
    {!saved && <p className="studio-ai-note">Save the current course before requesting AI content.</p>}
    <button type="button" className="studio-ai-generate" disabled={!saved || busy} onClick={() => void generate()}><Sparkles size={15}/>{busy ? 'Generating…' : suggestions.length ? 'Regenerate' : 'Generate suggestion'}</button>
    {error && <p role="alert" className="studio-ai-error">{error}</p>}
    {suggestions.length > 0 && <div className="studio-ai-results">
      <div className="studio-ai-results-heading"><strong>Review suggestion</strong><span>{suggestions.length} option{suggestions.length === 1 ? '' : 's'}</span></div>
      {suggestions.length > 1 && <div className="studio-ai-choices">{suggestions.map((_, index) => <button type="button" key={index} aria-pressed={picked === index} onClick={() => setPicked(index)}>Option {index + 1}</button>)}</div>}
      <h4>{suggestions[picked]?.title}</h4><p>{suggestions[picked]?.body}</p>
      {suggestions[picked]?.question && <p><strong>Question:</strong> {suggestions[picked].question}</p>}
      {suggestions[picked]?.options?.length ? <ol>{suggestions[picked].options.map((item, index) => <li key={index}>{item}</li>)}</ol> : null}
      {stale && <p className="studio-ai-error">The block or saved course has changed. Regenerate before applying.</p>}
      <div className="studio-ai-result-actions"><button type="button" disabled={stale} onClick={accept}><Check size={15}/> Apply to block</button><button type="button" onClick={() => void generate()} disabled={!saved || busy}><RefreshCw size={15}/> Try again</button></div>
    </div>}
    <small>AI content can be inaccurate. Check facts, answers and curriculum alignment before publishing.</small>
  </section>;
}
