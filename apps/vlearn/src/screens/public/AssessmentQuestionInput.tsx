export type LearnerAssessmentQuestion = {
  id: string; type: string; question: string; scenario?: string;
  options?: Array<{ id: string; text: string }>;
  items?: Array<{ id: string; text: string }>;
  pairs?: Array<{ id: string; left: string }>;
  matchingOptions?: Array<{ id: string; text: string }>;
  bloomLevel?: string; points?: number;
};
export type AssessmentResponse = string | string[] | Record<string, string>;
export function AssessmentQuestionInput({ question, value, onChange, index, theme = 'dark' }: { question: LearnerAssessmentQuestion; value?: AssessmentResponse; onChange: (value: AssessmentResponse) => void; index: number; theme?: 'light' | 'dark' }) {
  const light = theme === 'light';
  const input = `mt-2 w-full rounded-xl border-2 p-3 text-sm focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/25 ${light ? 'border-slate-400 bg-white text-slate-900' : 'border-white/35 bg-[#1b2622] text-white'}`;
  const muted = light ? 'text-slate-600' : 'text-white/60';
  const border = light ? 'border-slate-300 bg-white' : 'border-white/35';
  const accent = light ? 'text-emerald-700' : 'text-emerald-200';
  if (question.type === 'ordering') {
    const order = Array.isArray(value) ? value : (question.items || []).map(item => item.id);
    const move = (position: number, step: number) => { const next = [...order]; [next[position], next[position + step]] = [next[position + step], next[position]]; onChange(next); };
    return <div className="mt-3 space-y-2"><p className={`text-xs ${muted}`}>Move steps into the correct order.</p>{order.map((id, position) => <div key={id} className={`flex items-center gap-2 rounded-xl border ${border} p-3`}><span className={`text-xs ${muted}`}>{position + 1}</span><span className="flex-1 text-sm">{question.items?.find(item => item.id === id)?.text}</span><button type="button" aria-label={`Move step ${position + 1} up`} disabled={position === 0} onClick={() => move(position, -1)} className="min-h-10 px-2 disabled:opacity-30">↑</button><button type="button" aria-label={`Move step ${position + 1} down`} disabled={position === order.length - 1} onClick={() => move(position, 1)} className="min-h-10 px-2 disabled:opacity-30">↓</button></div>)}<button type="button" onClick={() => onChange([...order])} className={`min-h-11 rounded-xl border ${border} px-3 text-xs font-bold ${accent}`}>Confirm this order</button></div>;
  }
  if (question.type === 'matching') {
    const matches = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return <div className="mt-3 grid gap-3">{question.pairs?.map(pair => <label key={pair.id} className="text-sm">{pair.left}<select aria-label={`Match ${pair.left}`} value={matches[pair.id] || ''} onChange={event => onChange({ ...matches, [pair.id]: event.target.value })} className={input}><option value="">Choose a match</option>{question.matchingOptions?.map(option => <option key={option.id} value={option.id}>{option.text}</option>)}</select></label>)}</div>;
  }
  if (question.options) return <div className="mt-2 grid gap-2">{question.type === 'multi-select' && <p className={`text-xs ${muted}`}>Select all correct answers.</p>}{question.options.map(option => { const checked = question.type === 'multi-select' ? Array.isArray(value) && value.includes(option.id) : value === option.id; return <label key={option.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 p-3 text-sm focus-within:ring-2 focus-within:ring-emerald-500/30 ${light ? 'text-slate-900' : 'text-white/80'} ${checked ? (light ? 'border-emerald-600 bg-emerald-50' : 'border-emerald-400/50 bg-emerald-400/10') : border}`}><input className="h-4 w-4 accent-emerald-600" type={question.type === 'multi-select' ? 'checkbox' : 'radio'} name={question.id} checked={checked} onChange={() => { if (question.type === 'multi-select') { const selected = Array.isArray(value) ? value : []; onChange(checked ? selected.filter(id => id !== option.id) : [...selected, option.id]); } else onChange(option.id); }} />{option.text}</label>; })}</div>;
  return <textarea aria-label={`Answer question ${index + 1}`} maxLength={3000} rows={question.type === 'case-analysis' ? 5 : 3} value={typeof value === 'string' ? value : ''} onChange={event => onChange(event.target.value)} className={input} />;
}
