import { useState } from 'react';
import { AlignLeft, ArrowRight, Bot, Check, CheckCircle2, ChevronRight, CircleHelp, Code2, GraduationCap, Layers, Link2, Lock, Play, Rocket, Share2, ShieldCheck, Video, Wand2 } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { BrandAssetsModal } from '../../../../../packages/legacy-shared/src/components/brand/BrandAssetsModal';
import { ProductFooter } from '../../components/navigation/ProductFooter';

type PersonaType = 'educators' | 'corporate' | 'creators';

export function LandingScreen() {
  const { navigate } = useRouter();

  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(0);
  const [activePersona, setActivePersona] = useState<PersonaType>('educators');
  const [showBrandAssets, setShowBrandAssets] = useState(false);

  const quizOptions = [
    { text: 'Dynamic Equilibrium Feedback Loop', isCorrect: true },
    { text: 'Static Linear Progression', isCorrect: false },
    { text: 'Single Variable Interruption', isCorrect: false },
  ];

  const features = [
    {
      icon: CircleHelp,
      title: 'AI Auto-Quiz Generator',
      desc: 'Analyze video transcripts to automatically extract timestamped multiple-choice & true/false questions.',
    },
    {
      icon: Bot,
      title: 'On-Demand AI Video Tutor',
      desc: 'Learners can pause anytime to ask questions answered strictly from the video transcript context.',
    },
    {
      icon: AlignLeft,
      title: 'Fill-in-the-Blanks & Notes',
      desc: 'Active recall exercises and auto-structured markdown study notes generated at key timestamps.',
    },
    {
      icon: Lock,
      title: 'No-Skip Compliance Gating',
      desc: 'Lock forward seeking until students answer checkpoints. Ideal for corporate safety & compliance.',
    },
    {
      icon: Layers,
      title: 'Smart Semantic Chapters',
      desc: 'Break long masterclasses into semantic chapters with thumbnail previews and searchable indices.',
    },
    {
      icon: Code2,
      title: '1-Click LMS & SCORM Embeds',
      desc: 'Export to SCORM 1.2 / 2004 packages or embed responsive iframes directly into Canvas, Moodle, and Blackboard.',
    },
  ];

  const personas = {
    educators: {
      title: 'Higher Education & K-12',
      subtitle: 'Transform passive lecture recordings into active, gradeable assessments with automatic scoring.',
      icon: GraduationCap,
      highlights: [
        'Generate 10+ question checkpoints from a 15-minute lecture in seconds',
        'Automatic scoring and grade sync with LMS gradebooks',
        'Adaptive review loops that replay key moments upon incorrect answers',
      ],
    },
    corporate: {
      title: 'Corporate Training & Compliance',
      subtitle: 'Ensure 100% video engagement, verifiable comprehension, and auditable compliance certificates.',
      icon: ShieldCheck,
      highlights: [
        'Strict no-skip player controls with verified timestamp completion',
        'SCORM 1.2 & 2004 packages compatible with all major LMS portals',
        'Real-time employee telemetry and drop-off analytics',
      ],
    },
    creators: {
      title: 'Course Creators & Coaches',
      subtitle: 'Monetize interactive masterclasses with higher completion rates and built-in conversion checkpoints.',
      icon: Video,
      highlights: [
        'Embed custom CTA buttons, lead magnets, and download triggers',
        'Contextual AI tutor that answers student queries 24/7 in your voice',
        'Share via custom subdomains or embed seamlessly anywhere',
      ],
    },
  };

  return (
    <div className="landing-screen" data-testid="landing-screen">
      {/* 1. Header Navigation */}
      <header className="landing-screen__header">
        <div className="row">
          <button type="button" className="landing-screen__brand" onClick={() => navigate('/')}>
            <VLearnLogo size={28} />
            <span className="landing-screen__brand-title"> VLearn Studio</span>
          </button>

          <nav className="landing-screen__nav">
            <a href="#features">Features</a>
            <a href="#personas">Workflows</a>
            <a href="#demo">Live Demo</a>
            <a href="#loop">How it works</a>
          </nav>
        </div>

        <div className="landing-screen__header-actions">
          {/* <a className="landing-screen__btn landing-screen__btn--secondary" href="#loop">How it works</a> */}
          <button
            type="button"
            className="landing-screen__btn landing-screen__btn--secondary"
            onClick={() => navigate('/auth/sign-in')}
          >
            Sign In
          </button>
          <button
            type="button"
            className="landing-screen__btn landing-screen__btn--primary"
            onClick={() => navigate('/auth/register')}
          >
            Start Free
          </button>
        </div>
      </header>

      {/* 2. Main Content Container */}
      <main className="landing-screen__content">
        {/* Hero Section */}
        <section className="landing-screen__hero">
          <div className="landing-screen__hero-copy">
            {/* <span className="landing-screen__badge">
              <Sparkles size={13} aria-hidden="true" />
              <span>AI-assisted video learning studio</span>
            </span> */}

            <h1 className="landing-screen__hero-title">
              Turn every video into an <span>active learning experience.</span>
            </h1>

            <p className="landing-screen__hero-desc">
              Turn any video into a learning layer with checkpoints, active recall, and a tutor grounded in the lesson in 60 seconds using AI. See where learners get stuck, improve the moment, and measure whether learning improved.
            </p>

            <div className="landing-screen__hero-actions">
              <button
                type="button"
                className="landing-screen__btn landing-screen__btn--primary"
                onClick={() => navigate('/auth/register')}
              >
                <Rocket size={16} />
                <span>Create your first video</span>
              </button>

              <button
                type="button"
                className="landing-screen__btn landing-screen__btn--secondary"
                onClick={() => navigate('/examples')}
              >
                <Play size={16} fill="#fc7303" color="#fc7303" />
                <span>See the learner experience</span>
              </button>
            </div>

            <div className="landing-screen__trust-row">
              <span className="landing-screen__trust-item">
                <Check size={14} strokeWidth={3} />
                No credit card required
              </span>
              <span className="landing-screen__trust-item">
                <Check size={14} strokeWidth={3} />
                Publish to LMS or share anywhere
              </span>
              <span className="landing-screen__trust-item">
                <Check size={14} strokeWidth={3} />
                Secure AI Call
              </span>
            </div>
          </div>

          {/* Interactive Player Mockup */}
          <div id="demo" className="landing-screen__player-shell" aria-label="Interactive video learning demo">
            <div className="landing-screen__player-bar">
              <div className="landing-screen__player-dots">
                <span />
                <span />
                <span />
              </div>
              <span style={{ color: '#fc7303', fontWeight: 700 }}>
                Checkpoint Active
              </span>
            </div>

            <div className="landing-screen__video-frame">
              <img
                src="https://images.unsplash.com/photo-1544551763-46a013bb70d5?auto=format&fit=crop&w=1000&q=80"
                alt="Marine Biology"
                className="landing-screen__video-bg"
              />

              <div className="landing-screen__video-overlay">
                <div className="landing-screen__quiz-card">
                  <div className="landing-screen__quiz-head">
                    <span className="row" style={{ gap: 4 }}>
                      <CircleHelp size={14} />
                      Checkpoint Quiz • 02:45
                    </span>
                    <span style={{ opacity: 0.8 }}>Required</span>
                  </div>

                  <p className="landing-screen__quiz-prompt">
                    What is the primary mechanism demonstrated in this marine biology segment?
                  </p>

                  <div className="landing-screen__quiz-options">
                    {quizOptions.map((opt, idx) => {
                      const isSelected = selectedAnswer === idx;
                      return (
                        <button
                          key={opt.text}
                          type="button"
                          onClick={() => setSelectedAnswer(idx)}
                          className={`landing-screen__quiz-option ${
                            isSelected ? (opt.isCorrect ? 'is-correct' : 'is-incorrect') : ''
                          }`}
                        >
                          <div className="row" style={{ gap: 8 }}>
                            <span className="landing-screen__option-bullet">
                              {isSelected ? (opt.isCorrect ? '✓' : '✕') : String.fromCharCode(65 + idx)}
                            </span>
                            <span>{opt.text}</span>
                          </div>
                          {isSelected && (
                            <span style={{ fontSize: 11 }}>
                              {opt.isCorrect ? 'Correct!' : 'Try Again'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="landing-screen__player-footer">
              <span style={{ fontFamily: 'monospace', color: '#fc7303', fontWeight: 700 }}>02:45</span>
              <div className="landing-screen__progress-track">
                <div className="landing-screen__progress-fill" />
              </div>
              <span style={{ fontFamily: 'monospace', opacity: 0.6 }}>12:00</span>
              <button
                type="button"
                className="row"
                style={{ border: 0, background: 'transparent', color: '#fc7303', fontWeight: 700, cursor: 'pointer', gap: 2, padding: 0 }}
                onClick={() => navigate('/examples')}
              >
                <span>Full Demo</span>
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="landing-screen__metrics-bar">
              <div className="landing-screen__metric-item">
                <strong>94%</strong>
                <span>Retention</span>
              </div>
              <div className="landing-screen__metric-item" style={{ borderLeft: '1px solid var(--border-subtle)', borderRight: '1px solid var(--border-subtle)' }}>
                <strong>2.8x</strong>
                <span>Completions</span>
              </div>
              <div className="landing-screen__metric-item">
                <strong>24/7</strong>
                <span>AI Tutor</span>
              </div>
            </div>
          </div>
        </section>

        {/* Personas Section */}
        <section id="personas" className="landing-screen__section">
          <div className="landing-screen__section-head">
            <span className="landing-screen__badge" style={{ alignSelf: 'center', marginBottom: 6 }}>Workflows</span>
            <h2>Built for 3 Core Personas</h2>
            <p>Whether you are grading university students, training employees, or publishing masterclasses.</p>

            {/* Mobile Tab switcher */}
            <div className="landing-screen__persona-tabs">
              {(['educators', 'corporate', 'creators'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActivePersona(key)}
                  className={`landing-screen__persona-tab ${activePersona === key ? 'is-active' : ''}`}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>

          <div className="landing-screen__grid landing-screen__grid--3">
            {(Object.entries(personas) as [PersonaType, typeof personas.educators][]).map(([key, data], idx) => {
              const Icon = data.icon;
              const isHiddenOnMobile = activePersona !== key;
              const iconModifier = idx === 1 ? 'landing-screen__card-icon--teal' : idx === 2 ? 'landing-screen__card-icon--gold' : '';

              return (
                <div
                  key={key}
                  className="landing-screen__card"
                  style={{ display: isHiddenOnMobile ? undefined : 'flex' }}
                >
                  <div>
                    <div className={`landing-screen__card-icon ${iconModifier}`}>
                      <Icon size={20} />
                    </div>
                    <h3>{data.title}</h3>
                    <p>{data.subtitle}</p>

                    <ul className="landing-screen__bullet-list">
                      {data.highlights.map((item) => (
                        <li key={item}>
                          <CheckCircle2 size={16} />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div style={{ paddingTop: 20 }}>
                    <button
                      type="button"
                      className="landing-screen__btn landing-screen__btn--secondary landing-screen__btn--full"
                      onClick={() => navigate('/auth/register')}
                    >
                      <span>Explore Flow</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="landing-screen__section">
          <div className="landing-screen__section-head">
            <span className="landing-screen__badge" style={{ alignSelf: 'center', marginBottom: 6 }}>Capabilities</span>
            <h2>Everything You Need to Author, Grade & Share</h2>
            <p>Built-in AI automation, synchronous video playback checkpoints, and universal LMS packaging.</p>
          </div>

          <div className="landing-screen__grid landing-screen__grid--3">
            {features.map((feat, idx) => {
              const Icon = feat.icon;
              const iconModifier = idx % 3 === 1 ? 'landing-screen__card-icon--teal' : idx % 3 === 2 ? 'landing-screen__card-icon--gold' : '';
              return (
                <div key={feat.title} className="landing-screen__card">
                  <div>
                    <div className={`landing-screen__card-icon ${iconModifier}`}>
                      <Icon size={20} />
                    </div>
                    <h3>{feat.title}</h3>
                    <p>{feat.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section id="loop" className="landing-screen__section landing-screen__section--workflow">
          <div className="landing-screen__section-head">
            <span className="landing-screen__badge" style={{ alignSelf: 'center', marginBottom: 6 }}>Your first project</span>
            <h2>From source video to ready-to-share lesson in three moves.</h2>
            <p>Start with the media you already have. VLearn handles the interactive layer.</p>
          </div>

          <div className="landing-screen__workflow-grid">
            <article className="landing-screen__workflow-step">
              <span className="landing-screen__workflow-number">01</span>
              <div className="landing-screen__workflow-icon"><Link2 size={20} /></div>
              <h3>Bring your video</h3>
              <p>Paste a YouTube link or add a direct video URL. Your source remains the center of the lesson.</p>
            </article>
            <article className="landing-screen__workflow-step">
              <span className="landing-screen__workflow-number">02</span>
              <div className="landing-screen__workflow-icon"><Wand2 size={20} /></div>
              <h3>Shape the learning</h3>
              <p>Generate checkpoints with AI, then tune every prompt, timestamp, and learner instruction.</p>
            </article>
            <article className="landing-screen__workflow-step">
              <span className="landing-screen__workflow-number">03</span>
              <div className="landing-screen__workflow-icon"><Share2 size={20} /></div>
              <h3>Publish with confidence</h3>
              <p>Share a responsive link or package the experience for the LMS your learners already use.</p>
            </article>
          </div>
        </section>

        {/* CTA Banner */}
        <section className="landing-screen__final-cta">
          <div className="landing-screen__cta-banner">
            <span className="landing-screen__cta-kicker">Your next lesson can do more</span>
            <h2>Ready to make your first interactive video?</h2>
            <p>Start with 20 free credits. No credit card, no new LMS, no blank-canvas anxiety.</p>
            <div className="row" style={{ gap: 10 }}>
              <button
                type="button"
                className="landing-screen__btn landing-screen__btn--primary"
                onClick={() => navigate('/auth/register')}
              >
                <span>Start Free (20 Credits)</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Enterprise-Grade Product Company Footer */}
      <ProductFooter
        onOpenBrandAssets={() => setShowBrandAssets(true)}
        onSelectPersona={(persona) => setActivePersona(persona)}
      />

      {/* Brand Assets Export & Download Modal */}
      <BrandAssetsModal isOpen={showBrandAssets} onClose={() => setShowBrandAssets(false)} />
    </div>
  );
}
