import { CheckCircle2, PlayCircle, Sparkles } from 'lucide-react';

type AuthHeroPanelProps = {
  mode: 'sign-in' | 'register';
  product?: 'academy' | 'vlearn';
};

export function AuthHeroPanel({ mode, product = "vlearn" }: AuthHeroPanelProps) {
  const isRegister = mode === 'register';
  if (product === "academy") return <aside className="auth-screen__hero" aria-label="Academy overview"><div className="auth-screen__hero-content"><span className="auth-screen__hero-kicker"><Sparkles size={14}/>CogverseAI Academy</span><h2>Learn. Practice. Create.</h2><p>Build skills at your own pace or create engaging lessons for your students.</p><ul className="auth-screen__hero-points"><li><CheckCircle2 size={17}/>AI and Python learning</li><li><CheckCircle2 size={17}/>Hands-on coding workspaces</li><li><CheckCircle2 size={17}/>Dedicated learner and teacher tools</li></ul></div></aside>;
  return (
    <aside className="auth-screen__hero" aria-label="VLearn Studio overview">
      <div className="auth-screen__hero-orbit auth-screen__hero-orbit--one" />
      <div className="auth-screen__hero-orbit auth-screen__hero-orbit--two" />
      <div className="auth-screen__hero-content">
        <span className="auth-screen__hero-kicker"><Sparkles size={14} />VLearn Studio</span>
        <h2>{isRegister ? 'Make every video a moment of learning.' : 'Welcome back to better learning.'}</h2>
        <p>{isRegister ? 'Create interactive video lessons with questions, notes, chapters, and AI guidance—without asking learners to leave the lesson.' : 'Return to your lessons, learner signals, and the moments that make your teaching more effective.'}</p>
        <ul className="auth-screen__hero-points">
          <li><CheckCircle2 size={17} />Interactive checkpoints that keep learners active</li>
          <li><CheckCircle2 size={17} />Lesson-aware AI guidance, notes, and captions</li>
          <li><CheckCircle2 size={17} />Clear learner activity you can act on</li>
        </ul>
      </div>
      <div className="auth-screen__hero-preview" aria-hidden="true">
        <div className="auth-screen__hero-preview-top"><span /><span /><span /></div>
        <div className="auth-screen__hero-video"><div className="auth-screen__hero-play"><PlayCircle size={30} /></div><span>Interactive video lesson</span></div>
        <div className="auth-screen__hero-progress"><i /><i /><i /><i /></div>
        <div className="auth-screen__hero-question"><span>Quick check</span><strong>What concept would you apply first?</strong><div><b /><b /><b /></div></div>
      </div>
    </aside>
  );
}
