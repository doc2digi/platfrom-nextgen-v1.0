import { useState } from 'react';
import { ArrowRight, Building2, BookOpen, Check, GraduationCap, Loader2 } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { UserPersona } from '../../../../../packages/domain/src/project/types';
import './first-login-setup.css';

const creatorOptions = [
  { id: 'individual', title: 'Create lessons', description: 'Turn your videos into interactive lessons in a personal workspace.', action: 'Continue as creator', icon: GraduationCap },
  { id: 'organization', title: 'Set up a team', description: 'Set up a shared space for your school, organization or team.', action: 'Set up a team', icon: Building2 },
] as const;
type SetupChoice = 'learner' | typeof creatorOptions[number]['id'];

export function FirstLoginSetupScreen() {
  const { displayName, setPersona, completeOnboarding } = useAuth();
  const { navigate } = useRouter();
  const [selected, setSelected] = useState<SetupChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = async (id: SetupChoice) => {
    if (selected) return;
    setSelected(id);
    setError(null);
    try {
      const selectedPersona: UserPersona = id === 'learner' ? 'student' : 'educator';
      await setPersona(selectedPersona);
      // Team setup finishes when /api/org/onboard creates the workspace and
      // saves its membership. Choosing the wizard alone does not complete it.
      if (id !== 'organization') await completeOnboarding(selectedPersona);
      navigate(id === 'organization' ? '/app/org/onboard' : id === 'learner' ? '/app/learn' : '/app/home');
    } catch (reason) {
      setSelected(null);
      setError(reason instanceof Error ? reason.message : 'We could not save your workspace choice. Please try again.');
    }
  };
  const busy = selected !== null;
  return (
    <main className="vlearn-setup" data-testid="first-login-setup-screen">
      <div className="vlearn-setup__content">
        <header className="vlearn-setup__header">
          <p className="vlearn-setup__eyebrow">Welcome{displayName ? ', ' + displayName.split(' ')[0] : ''}</p>
          <h1>What brings you to VLearn?</h1>
          <p>Start learning, create lessons, or bring your team together.</p>
        </header>
        {error && <p role="alert" className="vlearn-setup__error">{error}</p>}
        <section aria-label="Start learning" aria-busy={selected === 'learner'}>
          <button type="button" className="vlearn-setup__learner" disabled={busy} onClick={() => void choose('learner')} aria-labelledby="setup-learner-title setup-learner-action" aria-describedby="setup-learner-description">
            <div className="vlearn-setup__learner-content">
              <div className="vlearn-setup__learner-top"><span className="vlearn-setup__icon"><BookOpen size={23} aria-hidden="true" /></span><span className="vlearn-setup__badge">For learners</span></div>
              <h2 id="setup-learner-title">Start learning</h2>
              <p id="setup-learner-description">Watch interactive video lessons, answer questions as you go, and pick up where you left off.</p>
              <ul className="vlearn-setup__benefits">{['Explore video lessons', 'Practise at checkpoints', 'Track your progress'].map(text => <li key={text}><Check size={16} aria-hidden="true" />{text}</li>)}</ul>
              <span id="setup-learner-action" className="vlearn-setup__primary">{selected === 'learner' ? <><Loader2 size={17} className="animate-spin" aria-hidden="true" />Opening your learning space...</> : <>Continue as learner <ArrowRight size={17} aria-hidden="true" /></>}</span>
            </div>
            <div className="vlearn-setup__journey" aria-hidden="true">
              <div className="vlearn-setup__preview"><BookOpen size={33} /><span>Your next lesson</span><div className="vlearn-setup__preview-track"><span /></div></div>
              <div className="vlearn-setup__journey-steps"><span>Watch</span><span>Answer</span><span>Learn</span></div>
            </div>
          </button>
        </section>
        <section className="vlearn-setup__creators" aria-labelledby="setup-creator-title">
          <h2 id="setup-creator-title">Here to teach or create?</h2>
          <div className="vlearn-setup__creator-grid">{creatorOptions.map(item => {
            const Icon = item.icon;
            const isSelected = selected === item.id;
            return <button key={item.id} type="button" className="vlearn-setup__creator" disabled={busy} onClick={() => void choose(item.id)} aria-labelledby={`setup-${item.id}-title setup-${item.id}-action`} aria-describedby={`setup-${item.id}-description`} aria-busy={isSelected}>
              <Icon size={22} aria-hidden="true" />
              <div><h3 id={`setup-${item.id}-title`}>{item.title}</h3><p id={`setup-${item.id}-description`}>{item.description}</p><span id={`setup-${item.id}-action`}>{isSelected ? <><Loader2 size={15} className="animate-spin" aria-hidden="true" /> Setting up...</> : <>{item.action}<ArrowRight size={15} aria-hidden="true" /></>}</span></div>
            </button>;
          })}</div>
        </section>
        <p className="vlearn-setup__invitation"><Building2 size={16} aria-hidden="true" /><span>Invited by a school or team? Use the email address your invitation was sent to.</span></p>
        {busy && <p role="status" className="sr-only">{selected === 'learner' ? 'Opening your learning space.' : 'Setting up your workspace.'}</p>}
      </div>
    </main>
  );
}
