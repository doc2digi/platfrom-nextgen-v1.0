import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Briefcase, Check, CheckCircle2, ChevronRight, Download, GraduationCap, LogOut, Palette, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { UserPersona } from '../../../../../packages/domain/src/project/types';
import { BrandAssetsModal } from '../../../../../packages/legacy-shared/src/components/brand/BrandAssetsModal';
import { AccountDetailsForm } from '../../../../../packages/legacy-shared/src/components/AccountDetailsForm';

const card = 'rounded-2xl border border-[#e5e1d9] bg-white p-4 sm:p-5';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500';
const sections = [{ id: 'profile', label: 'Profile' }, { id: 'preferences', label: 'Preferences' }, { id: 'workspace', label: 'Workspace' }] as const;
const personas: Array<{ id: UserPersona; title: string; description: string; Icon: typeof GraduationCap }> = [
  { id: 'educator', title: 'Educator / Professor', description: 'Lessons and learning checkpoints for students.', Icon: GraduationCap },
  { id: 'corporate', title: 'Corporate Trainer / L&D', description: 'Training, compliance, and onboarding for teams.', Icon: Briefcase },
];

export function CreatorAccountScreen() {
  const { displayName, email, photoURL, persona, credits, accountAccess, userProfile, setPersona, signOut } = useAuth();
  const { navigate } = useRouter();
  const [activeSection, setActiveSection] = useState<(typeof sections)[number]['id']>('profile');
  const [selectedPersona, setSelectedPersona] = useState<UserPersona>(persona);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [brandAssetsOpen, setBrandAssetsOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setSelectedPersona(persona), [persona]);
  const handleSave = async () => {
    if (selectedPersona === persona) return;
    setSaving(true); setError(''); setSaved(false);
    try { await setPersona(selectedPersona); setSaved(true); }
    catch { setError('Unable to save your creator preferences. Please try again.'); }
    finally { setSaving(false); }
  };
  const handleSignOut = async () => {
    setSigningOut(true); setError('');
    try { await signOut(); navigate('/'); } catch { setError('Unable to sign out. Please try again.'); setSigningOut(false); }
  };
  const workspace = accountAccess.scope === 'platform' ? 'Platform workspace' : accountAccess.scope === 'organization' ? 'Organization workspace' : 'Personal workspace';
  const role = accountAccess.effectiveRole.replaceAll('_', ' ');

  return <section className="mx-auto w-full max-w-4xl space-y-4 px-4 py-5 text-[#17231f] sm:px-6 sm:py-6" data-testid="account-screen">
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div><h1 className="!m-0 text-xl font-bold tracking-tight sm:text-2xl">Account settings</h1><p className="mt-1 text-sm text-[#68736d]">Your profile, preferences, and workspace.</p></div>
      <button type="button" aria-label="My lessons" onClick={() => navigate('/app/projects')} className={`${button} border border-[#e5e1d9] bg-white text-[#40554d] hover:bg-[#f7f5ef]`}><BookOpen size={17} className="sm:hidden" /><span className="hidden sm:inline">My lessons</span><ArrowRight size={15} className="hidden sm:block" /></button>
    </header>
    <div className={`${card} flex min-w-0 items-center gap-3 sm:gap-4`}>
      {photoURL ? <img src={photoURL} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" /> : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fff0e6] text-xl font-bold text-[#c35a23]">{(displayName || 'C').charAt(0).toUpperCase()}</span>}
      <div className="min-w-0 flex-1"><h2 className="!m-0 break-words text-base font-bold">{displayName || 'Your profile'}</h2><p className="mt-0.5 break-all text-xs text-[#68736d]">{email || 'No email available'}</p><span className="mt-1 inline-block rounded-md bg-[#f4f5f2] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#526b60]">{role}</span></div>
      <button type="button" onClick={() => setActiveSection('workspace')} className="hidden min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#f7f5ef] px-3 text-xs text-[#526b60] hover:bg-[#efede5] sm:flex"><Sparkles size={15} /><strong className="tabular-nums">{(credits ?? 0).toLocaleString()}</strong> AI credits<ChevronRight size={14} /></button>
    </div>
    <div role="tablist" aria-label="Account sections" className="grid grid-cols-3 gap-1 rounded-xl border border-[#e5e1d9] bg-white p-1">
      {sections.map((section, index) => <button key={section.id} id={`account-tab-${section.id}`} type="button" role="tab" aria-selected={activeSection === section.id} aria-controls={`account-panel-${section.id}`} tabIndex={activeSection === section.id ? 0 : -1} onClick={() => setActiveSection(section.id)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % sections.length : event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1 : null;
        if (next === null) return; event.preventDefault(); setActiveSection(sections[next].id); document.getElementById(`account-tab-${sections[next].id}`)?.focus();
      }} className={`min-h-11 min-w-0 rounded-lg px-1 !text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-orange-500 sm:px-2 sm:!text-sm ${activeSection === section.id ? 'bg-[#17372f] text-white' : 'text-[#68736d] hover:bg-[#f7f5ef]'}`}>{section.label}</button>)}
    </div>
    <div role="tabpanel" id={`account-panel-${activeSection}`} aria-labelledby={`account-tab-${activeSection}`} tabIndex={0} className="space-y-4 rounded-xl focus-visible:outline-2 focus-visible:outline-orange-500">
      <div hidden={activeSection !== 'profile'} className="space-y-4">
        <AccountDetailsForm compact />
        <div className="flex items-start gap-2 rounded-xl bg-[#f0f6f2] p-3 text-xs leading-5 text-[#526b60]"><ShieldCheck size={16} className="mt-0.5 shrink-0" /><p className="!m-0">Sign in with the same email to keep your lessons and workspace access together.</p></div>
      </div>
      {activeSection === 'preferences' && <section className={card}>
        <div className="flex items-center gap-2"><Palette size={18} className="text-[#c35a23]" /><h2 className="text-base font-bold">Creator focus</h2></div>
        <p className="mt-1 text-sm leading-5 text-[#68736d]">Tailor workspace language and recommendations to your work. This does not change your access or permissions.</p>
        <div role="group" aria-label="Creator focus" className="mt-4 grid gap-3 sm:grid-cols-2">{personas.map(({ id, title, description, Icon }) => <button key={id} type="button" aria-pressed={selectedPersona === id} disabled={saving} onClick={() => { setSelectedPersona(id); setSaved(false); }} className={`flex min-w-0 items-start gap-3 rounded-xl border p-4 text-left focus-visible:outline-2 focus-visible:outline-orange-500 ${selectedPersona === id ? 'border-[#fc7303] bg-[#fff4ec]' : 'border-[#e5e1d9] hover:bg-[#f7f5ef]'}`}><Icon size={20} className="mt-0.5 shrink-0 text-[#c35a23]" /><span className="min-w-0 flex-1"><strong className="block text-sm">{title}</strong><span className="mt-1 block text-xs leading-5 text-[#68736d]">{description}</span></span>{selectedPersona === id && <Check size={16} className="shrink-0 text-[#fc7303]" />}</button>)}</div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#efebe5] pt-4"><p className="text-xs text-[#68736d]">{selectedPersona !== persona ? 'You have unsaved changes.' : 'Your current focus is saved.'}</p><button type="button" disabled={saving || selectedPersona === persona} onClick={() => void handleSave()} className={`${button} w-full bg-[#17372f] text-white hover:bg-[#245448] disabled:opacity-50 sm:w-auto`}>{saving ? 'Saving?' : 'Save creator focus'}</button></div>
        {saved && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-emerald-800"><CheckCircle2 size={16} />Creator preferences saved.</p>}
      </section>}
      {activeSection === 'workspace' && <>
        <section className={card}><h2 className="flex items-center gap-2 text-base font-bold"><ShieldCheck size={18} className="text-[#16766a]" />Workspace access</h2><dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">{[{label:'Workspace',value:workspace},{label:'Access level',value:role},{label:'Plan',value:userProfile?.subscriptionTier || 'Free'}].map(item => <div key={item.label} className="rounded-xl bg-[#f7f5ef] p-3"><dt className="text-xs text-[#68736d]">{item.label}</dt><dd className="mt-1 break-words text-sm font-semibold capitalize">{item.value}</dd></div>)}</dl>{accountAccess.scope === 'organization' && <p className="mt-3 text-xs leading-5 text-[#68736d]">Your organization administrator manages workspace access.</p>}</section>
        <section className={`${card} flex flex-wrap items-center justify-between gap-3`}><div><h2 className="flex items-center gap-2 text-base font-bold"><Sparkles size={18} className="text-[#c35a23]" />AI credits</h2><p className="mt-2 text-sm text-[#68736d]"><strong className="mr-1 text-2xl font-bold tabular-nums text-[#17231f]">{(credits ?? 0).toLocaleString()}</strong> credits available</p></div>{accountAccess.permissions.canManageBilling ? <button type="button" onClick={() => navigate('/app/account/billing')} className={`${button} border border-[#e5e1d9] hover:bg-[#f7f5ef]`}>Manage credits<ArrowRight size={15} /></button> : <p className="text-xs text-[#68736d]">Your workspace manages credits and billing.</p>}</section>
        <button type="button" onClick={() => setBrandAssetsOpen(true)} className={`${card} flex min-h-16 w-full items-center gap-3 text-left hover:bg-[#f7f5ef] focus-visible:outline-2 focus-visible:outline-orange-500`}><Download size={18} className="shrink-0 text-[#526b60]" /><span className="min-w-0 flex-1"><strong className="block text-sm">Brand assets</strong><span className="mt-0.5 block text-xs text-[#68736d]">VLearn logos for lessons and presentations</span></span><ChevronRight size={16} className="shrink-0" /></button>
      </>}
    </div>
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e1d9] pt-3"><div className="flex flex-wrap gap-4 text-xs text-[#68736d]"><a href="/privacy" className="inline-flex min-h-11 items-center hover:underline">Privacy policy</a><a href="/terms" className="inline-flex min-h-11 items-center hover:underline">Terms of use</a></div><button type="button" onClick={() => void handleSignOut()} disabled={signingOut} className={`${button} text-rose-700 hover:bg-rose-50 disabled:opacity-50`}><LogOut size={15} />{signingOut ? 'Signing out?' : 'Sign out'}</button></footer>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <BrandAssetsModal isOpen={brandAssetsOpen} onClose={() => setBrandAssetsOpen(false)} />
  </section>;
}
