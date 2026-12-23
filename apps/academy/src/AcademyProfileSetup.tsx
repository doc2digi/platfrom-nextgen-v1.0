import { useState } from 'react';
import { ArrowRight, BookOpen, Check, GraduationCap, LoaderCircle, LogOut, Sparkles } from 'lucide-react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';

export function AcademyProfileSetup() {
  const { completeOnboarding } = useAuth();
  const [choice, setChoice] = useState<'student' | 'educator' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(profile: 'student' | 'educator') {
    if (busy) return;
    setChoice(profile); setBusy(true); setError('');
    try { await completeOnboarding(profile); }
    catch { setError('We could not save your profile. Please try again.'); }
    finally { setBusy(false); }
  }
  return <main className="academy-catalog academy-profile-setup" aria-labelledby="academy-setup-title">
    <div className="academy-setup-intro"><p className="academy-eyebrow">Your account is ready · One last step</p>
      <h1 id="academy-setup-title">Make Academy <em>your own.</em></h1>
      <p>What brings you here? Choose your main purpose and we’ll prepare the right tools for you.</p>
    </div>
    <div className="academy-setup-choices" aria-label="Choose your workspace">
      {([
        { id: 'student', title: 'I’m here to learn', label: 'Learner', icon: GraduationCap, description: 'For students, curious beginners, and anyone building new skills.', features: ['Follow guided Python lessons', 'Practise in hands-on coding labs', 'Build skills at your own pace'] },
        { id: 'educator', title: 'I’m here to teach', label: 'Teacher', icon: BookOpen, description: 'For educators and creators who want to design learning experiences.', features: ['Create lessons in Academy Studio', 'Organise activities and learning paths', 'Explore the learner tools too'] },
      ] as const).map(profile => <section className={`academy-setup-choice academy-setup-choice--${profile.id}`} key={profile.id}>
        <div className="academy-setup-choice__icon"><profile.icon size={25} aria-hidden="true"/></div>
        <p className="academy-eyebrow">{profile.label}</p><h2>{profile.title}</h2><p>{profile.description}</p>
        <ul>{profile.features.map(feature => <li key={feature}><Check size={16} aria-hidden="true"/>{feature}</li>)}</ul>
        <button className="academy-button" disabled={busy} onClick={() => void choose(profile.id)}>
          {busy && choice === profile.id ? <><LoaderCircle className="academy-loading-icon" size={17} aria-hidden="true"/>Setting up…</> : <>Continue as {profile.label.toLowerCase()}<ArrowRight size={17} aria-hidden="true"/></>}
        </button>
      </section>)}
    </div>
    {error && <p className="academy-setup-error" role="alert">{error}</p>}
    <aside className="academy-setup-help"><Sparkles size={20} aria-hidden="true"/><div><h2>Not sure which to choose?</h2><p>Choose <strong>Learner</strong> if your goal is to follow lessons and practise. Choose <strong>Teacher</strong> if you plan to create lessons for others. Both profiles can explore Academy’s learning tools.</p></div></aside>
  </main>;
}

export function AcademySetupHeader({ busy, onSignOut }: { busy: boolean; onSignOut: () => void }) {
  const { displayName, email } = useAuth();
  return <header className="academy-setup-header">
    <a className="academy-setup-brand" href="/setup"><span><BookOpen size={22} aria-hidden="true"/></span><div>CogverseAI Academy<small>YOUR LEARNING WORKSPACE</small></div></a>
    <div className="academy-setup-account"><div><strong>{displayName || 'Your account'}</strong><span>{email || 'Signed in securely'}</span></div><button type="button" disabled={busy} onClick={onSignOut}><LogOut size={16} aria-hidden="true"/>Sign out</button></div>
  </header>;
}
export function AcademyDashboard() {
  const { accountAccess, displayName } = useAuth();
  const teacher = accountAccess.permissions.canCreateLessons;
  return <main className="academy-catalog academy-dashboard"><p className="academy-eyebrow">Your Academy workspace</p><h1>Welcome, {displayName}</h1><p>{teacher ? 'Create learning experiences and explore your teaching tools.' : 'Explore learning activities and practice at your own pace.'}</p>
    <div className="academy-course-grid">
      {teacher && <article><Sparkles aria-hidden="true"/><h3>Academy Studio</h3><p>Author and manage courses and activities.</p><a href="/app/studio">Open Studio</a></article>}
      {teacher && <article><Sparkles aria-hidden="true"/><h3>Interactive Studio</h3><p>Create visual stories and hands-on learning assets.</p><a href="/app/interactive-studio">Open Interactive Studio</a></article>}
      {accountAccess.permissions.canManagePlatform && <article><h3>Platform administration</h3><a href="/admin/platform">Manage platform</a></article>}
      {accountAccess.scope === 'organization' && accountAccess.permissions.canManageOrganization && <article><h3>Organization administration</h3><a href="/app/org/admin">Manage organization</a></article>}
      <article><h3>Python Lab</h3><p>Practice programming with guided activities.</p><a href="/app/python-lab">Open Python Lab</a></article>
    </div></main>;
}
