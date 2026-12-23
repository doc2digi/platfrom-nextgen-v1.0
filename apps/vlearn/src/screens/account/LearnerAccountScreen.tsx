import { AccountDetailsForm } from '../../../../../packages/legacy-shared/src/components/AccountDetailsForm';
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useState } from 'react';
import { ArrowRight, Award, BookOpen, CheckCircle2, Clock3, Download, GraduationCap, Loader2, LogOut, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getLearnerLibrary, type LearnerLibrary } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { getLearnerCertificates, type LearnerCertificate } from '../../../../../packages/infrastructure/src/client/learnerCertificateService';
import { downloadCertificatePdf } from '../../../../../packages/legacy-shared/src/utils/certificatePdf';

const card = 'rounded-2xl border border-[#e5e1d9] bg-white p-4 sm:p-5';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#16766a]';

function CertificateLibrary() {
  const [certificates, setCertificates] = useState<LearnerCertificate[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setCertificates(null);
    setError('');
    void getLearnerCertificates().then((items) => { if (!cancelled) setCertificates(items); }).catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'Unable to load your certificates.'); });
    return () => { cancelled = true; };
  }, [retry]);
  if (!certificates && !error) return <section className={`${card} flex min-h-56 items-center justify-center gap-2 text-sm text-[#68736d]`}><Loader2 size={17} className="animate-spin" /> Loading certificates…</section>;
  if (error) return <section className={`${card} text-center`}><Award size={23} className="mx-auto text-[#c35a23]" /><h2 className="mt-3 text-base font-extrabold">Certificates are unavailable</h2><p className="mt-2 text-sm text-[#68736d]">{error}</p><button type="button" onClick={() => setRetry((value) => value + 1)} className={`${button} mt-4 border border-[#e5e1d9] hover:bg-[#f7f5ef]`}>Try again</button></section>;
  if (!certificates?.length) return <section className={`${card} text-center`}><Award size={26} className="mx-auto text-[#c35a23]" /><h2 className="mt-3 text-base font-extrabold">No certificates yet</h2><p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#68736d]">Pass a certification assessment after completing a lesson and your certificate will be saved here.</p><button type="button" onClick={() => history.back()} className={`${button} mt-5 bg-[#17231f] text-white hover:bg-[#293b34]`}>Back to learning</button></section>;
  return <section className="space-y-4"><div className="rounded-3xl bg-[#17231f] p-6 text-white"><span className="text-[10px] font-black uppercase tracking-[0.16em] text-[#a8ded1]">Your achievements</span><h2 className="mt-2 text-2xl font-black">Certificates</h2><p className="mt-2 text-sm text-white/65">Your verified certificates are always available here to download again.</p></div><div className="grid gap-4 sm:grid-cols-2">{certificates.map((certificate) => <article key={certificate.certificateId} className={`${card} flex flex-col`}><div className="flex items-start justify-between gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8f3ed] text-[#16766a]"><Award size={20} /></span><span className="rounded-full bg-[#f7ead1] px-2.5 py-1 text-[10px] font-black text-[#765321]">Score {certificate.score}%</span></div><h3 className="mt-5 text-base font-extrabold leading-snug">{certificate.lessonTitle}</h3><p className="mt-2 text-xs text-[#68736d]">Issued {new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(certificate.issuedAt))}{certificate.versionLabel ? ` · Version ${certificate.versionLabel}` : ''}</p><div className="mt-5 flex gap-2"><button type="button" onClick={() => downloadCertificatePdf(certificate)} className={`${button} flex-1 bg-[#16766a] text-white hover:bg-[#126456]`}><Download size={15} />Download PDF</button><a href={`/certificates/${encodeURIComponent(certificate.certificateId)}`} className={`${button} border border-[#e5e1d9] text-[#40554d] hover:bg-[#f7f5ef]`}>View</a></div></article>)}</div></section>;
}

export function LearnerAccountScreen() {
  const { displayName, email, photoURL, user, credits, accountAccess, signOut } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);
  const { navigate } = useRouter();
  const [library, setLibrary] = useState<LearnerLibrary | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'profile' | 'certificates'>('profile');
  const organization = accountAccess.scope === 'organization';

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    setLibrary(null);
    void getLearnerLibrary().then((value) => { if (!cancelled) setLibrary(value); })
      .catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [user?.uid, retry]);

  const enrolled = library?.enrolled || [];
  const passed = enrolled.filter((lesson) => lesson.status === 'Passed').length;
  const minutes = Math.round(enrolled.reduce((total, lesson) => total + (lesson.timeSpentSeconds || 0), 0) / 60);
  const providers = user?.providerData.map((provider) => provider.providerId === 'google.com' ? 'Google' : provider.providerId === 'password' ? 'Passwordless email' : provider.providerId).join(', ');

  const handleSignOut = async () => {
    setSigningOut(true);
    setError('');
    try { await signOut(); navigate('/'); }
    catch { setError('Unable to sign out. Please try again.'); setSigningOut(false); }
  };

  return (
    <section className="mx-auto w-full max-w-4xl space-y-4 px-4 py-5 text-[#17231f] sm:px-6 sm:py-6" data-testid="account-screen">
      <header>
        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#c35a23]">Your learning space</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Profile & settings</h1>
        <p className="mt-1 text-sm leading-relaxed text-[#68736d]">Your account, your progress, and everything you need to keep learning.</p>
      </header>

      <div className="flex w-fit rounded-xl border border-[#e5e1d9] bg-white p-1" role="tablist" aria-label="Learner account sections"><button type="button" role="tab" aria-selected={activeTab === 'profile'} onClick={() => setActiveTab('profile')} className={`min-h-9 rounded-lg px-3 text-xs font-extrabold ${activeTab === 'profile' ? 'bg-[#17231f] text-white' : 'text-[#68736d]'}`}>Profile</button><button type="button" role="tab" aria-selected={activeTab === 'certificates'} onClick={() => setActiveTab('certificates')} className={`min-h-9 rounded-lg px-3 text-xs font-extrabold ${activeTab === 'certificates' ? 'bg-[#17231f] text-white' : 'text-[#68736d]'}`}>Certificates</button></div>

      {activeTab === 'certificates' ? <CertificateLibrary /> : <>

      <div className="flex flex-col gap-3 rounded-2xl bg-[#17231f] p-4 text-white sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-4">
          {photoURL ? <img src={photoURL} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" /> : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#d8eee5] text-2xl font-black text-[#17231f]">{(displayName || 'L').charAt(0).toUpperCase()}</span>}
          <div className="min-w-0"><span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#a8ded1]"><GraduationCap size={14} />Learner</span><h2 className="mt-1 break-words text-base font-bold">{displayName || 'Your profile'}</h2><p className="mt-1 break-all text-sm text-white/75">{email || 'No email available'}</p></div>
        </div>
        <button onClick={() => navigate(workspaceRoutes.learn)} className={`${button} shrink-0 bg-[#fc7303] text-white hover:bg-[#df6500]`} type="button">Learning library <ArrowRight size={15} /></button>
      </div>

      <AccountDetailsForm compact />

      <section className={card} aria-labelledby="learning-summary">
        <div className="flex items-center gap-2"><BookOpen size={18} className="text-[#16766a]" /><h2 id="learning-summary" className="text-base font-extrabold">Your learning so far</h2></div>
        <p className="mt-1 text-xs leading-relaxed text-[#68736d]">Progress across the published lessons in your library.</p>
        {loadError ? <div role="alert" className="mt-4 rounded-xl bg-[#fff5e9] p-4 text-sm">Your progress couldn't be loaded. <button type="button" onClick={() => setRetry((value) => value + 1)} className="min-h-11 font-bold underline">Try again</button></div> : !library ? <p role="status" className="py-6 text-sm text-[#68736d]">Loading your learning progress…</p> : <>
          <dl className="mt-4 grid grid-cols-3 gap-2">{[
            { label: 'Lessons started', value: enrolled.length, Icon: BookOpen },
            { label: 'Lessons passed', value: passed, Icon: CheckCircle2 },
            { label: 'Minutes learning', value: minutes, Icon: Clock3 },
          ].map(({ label, value, Icon }) => <div key={label} className="rounded-xl bg-[#f7f5ef] p-3"><dt className="flex items-center gap-2 text-xs font-bold text-[#68736d]"><Icon size={15} />{label}</dt><dd className="mt-2 text-2xl font-bold tabular-nums">{value.toLocaleString()}</dd></div>)}</dl>
          {!enrolled.length && <p className="mt-4 text-xs text-[#68736d]">Start a lesson from your library and your progress will appear here.</p>}
        </>}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={card}>
          <h2 className="flex items-center gap-2 text-base font-extrabold"><ShieldCheck size={18} className="text-[#16766a]" />Account details</h2>
          <dl className="mt-5 space-y-4 text-sm">
            <div><dt className="text-xs font-bold text-[#68736d]">Email for lesson invitations</dt><dd className="mt-1 break-all font-semibold">{email || 'Not available'}</dd></div>
            <div><dt className="text-xs font-bold text-[#68736d]">Workspace</dt><dd className="mt-1 font-semibold">{organization ? 'Organization learner' : 'Personal learner account'}</dd></div>
            <div><dt className="text-xs font-bold text-[#68736d]">Sign-in method</dt><dd className="mt-1 font-semibold">{providers || 'Secure lesson access'}</dd></div>
          </dl>
          <p className="mt-5 rounded-xl bg-[#f4faf7] p-3 text-xs leading-relaxed text-[#526b60]">Ask your instructor to send invitations to the email shown above. Sign in with this same account to return to your lessons.</p>
        </section>
        <section className={card}>
          <h2 className="flex items-center gap-2 text-base font-extrabold"><Sparkles size={18} className="text-[#c35a23]" />Learning with AI</h2>
          {accountAccess.permissions.canManageBilling ? <><p className="mt-1 text-sm leading-relaxed text-[#68736d]">View your personal AI credit balance and manage purchases.</p><p className="mt-5"><span className="text-4xl font-black tabular-nums">{credits.toLocaleString()}</span><span className="ml-2 text-sm text-[#68736d]">credits available</span></p><button type="button" onClick={() => navigate('/app/account/billing')} className={`${button} mt-5 border border-[#e5e1d9] hover:bg-[#f7f5ef]`}>Manage AI credits <ArrowRight size={15} /></button></> : <p className="mt-1 text-sm leading-relaxed text-[#68736d]">{organization ? 'Your organization manages AI access and credits. Contact your workspace administrator for help with your allowance.' : 'AI credit management is not available for this account.'}</p>}
        </section>
      </div>

      <section className={`${card} flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between`}>
        <div><h2 className="text-base font-extrabold">Privacy & account access</h2><p className="mt-2 text-xs leading-relaxed text-[#68736d]">Using a shared device? Sign out when you finish learning.</p><div className="mt-3 flex gap-5 text-xs font-bold text-[#16766a]"><a href="/privacy" className="py-2 underline underline-offset-4">Privacy policy</a><a href="/terms" className="py-2 underline underline-offset-4">Terms of use</a></div></div>
        <button type="button" onClick={() => void handleSignOut()} disabled={signingOut} className={`${button} shrink-0 border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50`}><LogOut size={15} />{signingOut ? 'Signing out…' : 'Sign out'}</button>
      </section>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
      </>}
    </section>
  );
}
