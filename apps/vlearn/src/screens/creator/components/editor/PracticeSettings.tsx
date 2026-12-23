import { useEffect, useState } from 'react';
import { conceptTags, PRACTICE_LEVELS, type AdaptivePracticeConfig, type PracticeDifficulty, type PracticeQuestion } from '../../../../../../../packages/domain/src/project/adaptivePractice';

export interface PracticeSettingsValue { conceptTags?: string[]; difficulty?: PracticeDifficulty; adaptivePractice?: AdaptivePracticeConfig; }
export function PracticeSettings({ value, onChange, onAiWrite, generating = false }: { value: PracticeSettingsValue; onChange: (value: PracticeSettingsValue) => void; onAiWrite?: () => void; generating?: boolean }) {
  const tagsValue = (value.conceptTags || []).join(', ');
  const [tagsDraft, setTagsDraft] = useState(tagsValue);
  useEffect(() => setTagsDraft(tagsValue), [tagsValue]);
  const config = value.adaptivePractice || { enabled: false, questions: [] };
  const update = (patch: Partial<AdaptivePracticeConfig>) => onChange({ ...value, adaptivePractice: { ...config, ...patch } });
  const edit = (id: string, patch: Partial<PracticeQuestion>) => update({ questions: config.questions.map(question => question.id === id ? { ...question, ...patch } : question) });
  const field = 'mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-800';
  return <section aria-label="Practice personalization" className="my-4 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 text-sm text-slate-700">
    <h3 className="font-bold">Practice personalization</h3>
    <p className="text-xs leading-relaxed">Tag this checkpoint to track learner concept mastery. Enable adaptive practice and add follow-up questions to adjust difficulty as learners answer. Save and republish your lesson to make changes available to learners.</p>
    <label className="block">Concept tags<input className={field} aria-label="Concept tags" value={tagsDraft} onChange={event => setTagsDraft(event.target.value)} maxLength={300} placeholder="fractions, equivalent equations" onBlur={event => onChange({ ...value, conceptTags: conceptTags(event.target.value.split(',')) })} /><small>Up to five tags, separated by commas. Use consistent names across your lessons.</small></label>
    <label className="block">Starting difficulty<select className={field} value={value.difficulty || 'intermediate'} onChange={event => onChange({ ...value, difficulty: event.target.value as PracticeDifficulty })}>{PRACTICE_LEVELS.map(level => <option key={level} value={level}>{level}</option>)}</select></label>
    <label className="flex gap-2"><input type="checkbox" checked={config.enabled} onChange={event => update({ enabled: event.target.checked })} />Enable adaptive practice (ungraded)</label>
    {config.enabled && <>
      {onAiWrite && <div className="space-y-2 rounded-xl border border-emerald-200 bg-white p-3">
        <p className="text-xs leading-relaxed">AI writes six follow-ups on this checkpoint's concept: two at each difficulty, with hints and explanations. Review and edit before saving. Replaces existing follow-ups and keeps your main checkpoint unchanged.</p>
        <button type="button" disabled={generating} onClick={onAiWrite} className="min-h-11 rounded-lg bg-emerald-700 px-3 font-bold text-white disabled:opacity-50">{generating ? 'Writing follow-ups...' : 'AI Write follow-ups (1 credit)'}</button>
      </div>}
      <p className="text-xs leading-relaxed">Incorrect answers or hints lead to easier practice. Two consecutive correct answers without hints lead to a harder question. A checkpoint offers up to three optional follow-ups. Add questions at each level for your concept tags.</p>
      <label className="block">Starting hint<textarea maxLength={2000} className={field} value={config.hint || ''} onChange={event => update({ hint: event.target.value })} /></label>
      {config.questions.map((question, index) => <fieldset key={question.id} className="space-y-2 rounded-xl border bg-white p-3">
        <legend className="px-1 font-bold">Follow-up {index + 1}</legend>
        <label className="block">Concept<select className={field} value={question.concept} onChange={event => edit(question.id, { concept: event.target.value })}><option value="">Choose concept</option>{(value.conceptTags || []).map(tag => <option key={tag}>{tag}</option>)}</select></label>
        <label className="block">Difficulty<select className={field} value={question.difficulty} onChange={event => edit(question.id, { difficulty: event.target.value as PracticeDifficulty })}>{PRACTICE_LEVELS.map(level => <option key={level}>{level}</option>)}</select></label>
        <label className="block">Question<input maxLength={2000} className={field} value={question.question} onChange={event => edit(question.id, { question: event.target.value })} /></label>
        {question.options.map((option, optionIndex) => <label key={option.id} className="block">Answer {optionIndex + 1}<input maxLength={500} className={field} value={option.text} onChange={event => edit(question.id, { options: question.options.map(item => item.id === option.id ? { ...item, text: event.target.value } : item) })} /></label>)}
        <label className="block">Correct answer<select className={field} value={question.options.find(option => option.isCorrect)?.id || ''} onChange={event => edit(question.id, { options: question.options.map(option => ({ ...option, isCorrect: option.id === event.target.value })) })}>{question.options.map((option, optionIndex) => <option key={option.id} value={option.id}>Answer {optionIndex + 1}</option>)}</select></label>
        <label className="block">Hint<input maxLength={2000} className={field} value={question.hint || ''} onChange={event => edit(question.id, { hint: event.target.value })} /></label>
        <label className="block">Explanation<textarea maxLength={2000} className={field} value={question.explanation || ''} onChange={event => edit(question.id, { explanation: event.target.value })} /></label>
        <button type="button" className="min-h-10 font-bold text-rose-700" onClick={() => update({ questions: config.questions.filter(item => item.id !== question.id) })}>Remove follow-up {index + 1}</button>
      </fieldset>)}
      <button type="button" disabled={config.questions.length >= 12} className="min-h-10 rounded-lg bg-emerald-700 px-3 font-bold text-white disabled:opacity-50" onClick={() => { const id = crypto.randomUUID(); update({ questions: [...config.questions, { id, concept: value.conceptTags?.[0] || '', difficulty: 'beginner', question: '', options: [{ id: `${id}-a`, text: '', isCorrect: true }, { id: `${id}-b`, text: '', isCorrect: false }] }] }); }}>Add follow-up question</button>
    </>}
  </section>;
}
