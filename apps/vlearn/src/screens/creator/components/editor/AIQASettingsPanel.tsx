import { useEffect, useState } from 'react';
import { AI_QA_LANGUAGES, DEFAULT_AI_QA_SETTINGS, resolveAIQASettings, type AIQASettings } from '../../../../../../../packages/domain/src/project/aiQA';

export function AIQASettingsPanel({value,onChange}:{value?:Partial<AIQASettings>;onChange:(patch:Partial<AIQASettings>)=>void}) {
  const settings=resolveAIQASettings(value);
  const questionsValue=(value?.suggestedQuestions ?? DEFAULT_AI_QA_SETTINGS.suggestedQuestions).join('\n');
  const [questionsDraft,setQuestionsDraft]=useState(questionsValue);
  useEffect(()=>setQuestionsDraft(questionsValue),[questionsValue]);
  const field='mt-1 min-h-11 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-base font-normal text-slate-800 sm:text-sm';
  return <div className="mt-4 space-y-4">
    <fieldset className="grid gap-4 rounded-xl border border-emerald-200 bg-white/70 p-4 sm:grid-cols-2">
      <legend className="px-1 text-sm font-bold text-emerald-950">Tutor identity</legend>
      <label className="text-xs font-bold text-slate-700">Tutor name<input maxLength={60} value={value?.assistantName ?? DEFAULT_AI_QA_SETTINGS.assistantName} onChange={event=>onChange({assistantName:event.target.value})} className={field} /></label>
      <label className="text-xs font-bold text-slate-700 sm:col-span-2">Welcome message<textarea rows={3} maxLength={500} value={value?.welcomeMessage ?? DEFAULT_AI_QA_SETTINGS.welcomeMessage} onChange={event=>onChange({welcomeMessage:event.target.value})} className={field} /></label>
    </fieldset>
    <fieldset className="grid gap-4 rounded-xl border border-emerald-200 bg-white/70 p-4 sm:grid-cols-2">
      <legend className="px-1 text-sm font-bold text-emerald-950">Teaching preferences</legend>
      <label className="text-xs font-bold text-slate-700">Teaching style<select value={settings.teachingStyle} onChange={event=>onChange({teachingStyle:event.target.value as AIQASettings['teachingStyle']})} className={field}><option value="direct">Direct explanations</option><option value="guided">Guided hints and questions</option></select></label>
      <label className="text-xs font-bold text-slate-700">Answer length<select value={settings.answerLength} onChange={event=>onChange({answerLength:event.target.value as AIQASettings['answerLength']})} className={field}><option value="brief">Brief — up to 80 words</option><option value="standard">Standard — up to 130 words</option><option value="detailed">Detailed — up to 300 words</option></select></label>
      <label className="text-xs font-bold text-slate-700">Answer language<select value={settings.language} onChange={event=>onChange({language:event.target.value as AIQASettings['language']})} className={field}>{Object.entries(AI_QA_LANGUAGES).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <div className="space-y-2 text-xs font-semibold text-slate-700"><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={settings.showTimestamps} onChange={event=>onChange({showTimestamps:event.target.checked})} />Include timestamp references in answers</label><label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={settings.allowReadAloud} onChange={event=>onChange({allowReadAloud:event.target.checked})} />Allow read-aloud answers</label></div>
    </fieldset>
    <fieldset className="space-y-3 rounded-xl border border-emerald-200 bg-white/70 p-4">
      <legend className="px-1 text-sm font-bold text-emerald-950">Conversation starters</legend>
      <label className="flex min-h-11 items-center gap-3 text-xs font-semibold text-slate-700"><input type="checkbox" checked={settings.showSuggestedQuestions} onChange={event=>onChange({showSuggestedQuestions:event.target.checked})} />Show suggested questions</label>
      <label className="block text-xs font-bold text-slate-700">Suggested questions<textarea rows={5} maxLength={1205} value={questionsDraft} onChange={event=>setQuestionsDraft(event.target.value)} onBlur={()=>onChange({suggestedQuestions:questionsDraft.split('\n').map(question=>question.trim()).filter(Boolean).slice(0,6).map(question=>question.slice(0,200))})} className={field} /><span className="mt-1 block font-normal text-slate-500">Up to six questions, one per line. Use questions about the lesson’s core concepts; answers still depend on what the learner has watched.</span></label>
    </fieldset>
    <section aria-label="Tutor appearance preview" className="rounded-xl border border-emerald-200 bg-white p-4"><p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Learner preview</p><h3 className="mt-2 font-bold text-slate-900">{settings.assistantName}</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{settings.welcomeMessage}</p>{settings.showSuggestedQuestions && <div className="mt-3 flex flex-wrap gap-2">{questionsDraft.split('\n').map(question=>question.trim()).filter(Boolean).slice(0,6).map((question,index)=><span key={index} className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{question.slice(0,200)}</span>)}</div>}</section>
    <p className="text-xs text-slate-600">Changes save with the lesson and apply to the next publication. Answers stay limited to lesson content watched so far.</p>
  </div>;
}
