import { ArrowRight, BookOpen, CheckCircle2, FileText, Layers, LoaderCircle, MousePointer2, Plus, Share2, Sparkles } from 'lucide-react';
import './workspace-welcome.css';

const content = {
  studio: {
    name: 'Academy Studio', eyebrow: 'A SPACE FOR EDUCATORS & CREATORS', title: 'Your ideas.', emphasis: 'Their next discovery.',
    description: 'Turn what you know into something others can explore. Build courses, shape lessons, and give every idea a place to grow.',
    note: 'New to Academy? Choose Teacher during setup to create lessons.',
    features: [
      { icon: Layers, title: 'Give your course a clear shape', text: 'Organise your ideas into courses and lesson pages that are easy to follow.' },
      { icon: Sparkles, title: 'Make room for active learning', text: 'Bring explanations, questions, flashcards, and activities into your lessons.' },
      { icon: Share2, title: 'Share the next step', text: 'Prepare your lessons, preview the experience, and share learning with others.' },
    ],
    steps: ['Start with a course', 'Build your lesson', 'Share the experience'],
  },
} as const;

function StudioPreview() {
  return <div className="workspace-preview workspace-preview--studio" aria-hidden="true">
    <div className="workspace-preview__bar"><span><Sparkles size={16}/> Academy Studio</span><small>ILLUSTRATION</small></div>
    <div className="studio-welcome-canvas"><div className="studio-welcome-outline"><span>MY COURSE</span><strong>Little discoveries</strong><div className="is-active"><FileText size={14}/>A fresh perspective</div><div><FileText size={14}/>Try it yourself</div><div><Plus size={14}/>Add a lesson</div></div>
      <div className="studio-welcome-page"><span>LESSON 01</span><h2>A fresh perspective</h2><p>Every great question opens a new door.</p><div className="studio-welcome-concept"><BookOpen size={24}/><span>Explore a new idea</span></div><div className="studio-welcome-question"><small>PAUSE & THINK</small><strong>What would you try first?</strong><i/><i/></div></div>
    </div><div className="workspace-preview__foot"><CheckCircle2 size={14}/>Your lesson, thoughtfully put together.<MousePointer2 size={17}/></div>
  </div>;
}

export function AcademyWorkspaceWelcome({ variant, onSignIn, busy, error }: {
  variant: 'studio'; onSignIn: () => void; busy: boolean; error: string;
}) {
  const page = content[variant];
  return <main className={`academy-workspace-welcome academy-workspace-welcome--${variant}`} aria-labelledby="workspace-welcome-title">
    <section className="workspace-welcome-hero"><div className="workspace-welcome-copy">
      <p className="academy-eyebrow">{page.eyebrow}</p><h1 id="workspace-welcome-title">{page.title}<br/><em>{page.emphasis}</em></h1>
      <p className="workspace-welcome-description">{page.description}</p>
      <div className="workspace-welcome-actions"><button type="button" className="academy-button" disabled={busy} aria-busy={busy} onClick={onSignIn}>{busy ? <><LoaderCircle size={17} className="academy-loading-icon" aria-hidden="true"/>Opening sign-in…</> : <>Sign in to open {page.name === 'Academy Studio' ? 'Studio' : page.name}<ArrowRight size={17} aria-hidden="true"/></>}</button><a href="/app/courses">Explore courses<ArrowRight size={15} aria-hidden="true"/></a></div>
      <p className="workspace-welcome-note">{page.note}</p>
      {error && <p className="workspace-welcome-error" role="alert">{error}</p>}
    </div><StudioPreview/></section>
    <section className="workspace-welcome-features" aria-label={`What you can do in ${page.name}`}>{page.features.map(({ icon: Icon, title, text }) => <article key={title}><span><Icon size={22} aria-hidden="true"/></span><h2>{title}</h2><p>{text}</p></article>)}</section>
    <section className="workspace-welcome-path" aria-label="Getting started"><div><p className="academy-eyebrow">A SIMPLE WAY TO BEGIN</p><h2>From an idea to a learning experience.</h2></div><ol>{page.steps.map((step, index) => <li key={step}><span>0{index + 1}</span>{step}</li>)}</ol></section>
  </main>;
}
