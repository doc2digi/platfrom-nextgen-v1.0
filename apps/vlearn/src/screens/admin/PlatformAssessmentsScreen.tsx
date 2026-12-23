import { ClipboardCheck, ShieldCheck } from 'lucide-react';
import { AssessmentRecordsPanel } from './AssessmentRecordsPanel';

export function PlatformAssessmentsScreen() {
  return <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="rounded-[2rem] bg-[#17231f] p-6 text-white shadow-xl sm:p-8">
        <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#a8ded1]"><ShieldCheck size={13}/>Platform administration</span>
        <h1 className="mt-3 flex items-center gap-3 text-3xl font-black tracking-tight"><ClipboardCheck size={28}/>Assessment reporting</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/65">Review every certification assessment taken by individual and organization learners, including responses, outcomes, and issued certificates.</p>
      </header>
      <AssessmentRecordsPanel />
    </div>
  </main>;
}
