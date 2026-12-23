import { LandingDemoSection } from './components/LandingDemoSection';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Code2,
  GraduationCap,
  Layers,
  Link2,
  Lock,
  Play,
  Rocket,
  Share2,
  ShieldCheck,
  Sparkles,
  Video,
  Wand2
} from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { PublicHeader } from '../../components/navigation/PublicHeader';
import { BrandAssetsModal } from '../../../../../packages/legacy-shared/src/components/brand/BrandAssetsModal';
import { ProductFooter } from '../../components/navigation/ProductFooter';
import { listDemoDeployments } from '../../../../../packages/infrastructure/src/client/deploymentService';
import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import { DemoLessonHook } from './components/DemoLessonHook';

type PersonaType = 'educators' | 'corporate' | 'creators';

type LearningAnswer = {
  text: string;
  correct?: boolean;
};

const learningAnswers: LearningAnswer[] = [
  { text: 'It creates more ecological pathways for recovery.', correct: true },
  { text: 'It makes every species respond in exactly the same way.' },
  { text: 'It removes the need for environmental adaptation.' },
];

const personaContent = {
  educators: {
    eyebrow: 'Education',
    title: 'Make every lecture teach actively.',
    description:
      'Turn recorded lectures and explainer videos into guided learning experiences with checkpoints, contextual support, and signals that show where understanding breaks down.',
    icon: GraduationCap,
    bullets: [
      'Adapt practice with concept tags, hints, and follow-up questions',
      'Configure lesson-grounded AI Q&A for your teaching approach',
      'Review completion, attempts, and difficult learning moments',
    ],
    statLabel: 'Learning signal',
    statValue: '4 learners need review',
    insight: 'Concept: ecosystem resilience · 08:42',
  },
  corporate: {
    eyebrow: 'Enterprise learning',
    title: 'Turn required watching into verified understanding.',
    description:
      'Build structured training that can require key checkpoints, document learner progress, and fit the LMS workflows your organization already operates.',
    icon: ShieldCheck,
    bullets: [
      'Use required checkpoints and controlled forward seeking',
      'Package lessons for SCORM-compatible LMS environments',
      'Give admins a clearer view of learner completion and friction',
    ],
    statLabel: 'Compliance signal',
    statValue: '92% complete',
    insight: '7 learners have one required checkpoint left',
  },
  creators: {
    eyebrow: 'Independent creators',
    title: 'Make your expertise interactive, not just watchable.',
    description:
      'Add a learning layer to the videos you already create. Guide attention, answer questions in context, and understand how learners engage with your teaching.',
    icon: Video,
    bullets: [
      'Create reusable interaction patterns around your content',
      'Share directly or embed the experience where learners already are',
      'Use learner signals to improve the next version of your lesson',
    ],
    statLabel: 'Creator signal',
    statValue: 'Most replayed moment',
    insight: '06:18 · “How the feedback loop works”',
  },
};

const capabilityCards = [
  {
    icon: CircleHelp,
    eyebrow: 'Checkpoints',
    title: 'Ask at the moment that matters.',
    description:
      'Place questions directly on the timeline so learners stop, think, answer, and continue with context still fresh.',
    className: 'landing-screen__bento-card--checkpoint',
  },
  {
    icon: Bot,
    eyebrow: 'AI tutor',
    title: 'A lesson tutor you can shape.',
    description:
      'Choose direct explanations or guided hints, answer language and length, and your own conversation starters. Answers stay grounded in lesson content watched so far.',
    className: 'landing-screen__bento-card--tutor',
  },
  {
    icon: Layers,
    eyebrow: 'Personalized practice',
    title: 'Give learners a useful next step.',
    description:
      'Tag concepts and offer optional follow-ups at beginner, intermediate, and advanced levels. Use answer-specific video paths to review, retry, and return to the lesson.',
    className: 'landing-screen__bento-card--structure',
  },
  {
    icon: Lock,
    eyebrow: 'Controls',
    title: 'Require the moments that cannot be skipped.',
    description:
      'Use checkpoint rules and playback controls when training requires verified participation—not just a play event.',
    className: 'landing-screen__bento-card--controls',
  },
  {
    icon: Code2,
    eyebrow: 'Distribution',
    title: 'Publish beyond VLearn.',
    description:
      'Share a responsive lesson, embed it into an existing experience, or package learning for supported LMS workflows.',
    className: 'landing-screen__bento-card--distribution',
  },
];

export function LandingScreen() {
  const { navigate } = useRouter();
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [activePersona, setActivePersona] = useState<PersonaType>('educators');
  const [showBrandAssets, setShowBrandAssets] = useState(false);
  const [demosLoading, setDemosLoading] = useState(true);
  const [demosFailed, setDemosFailed] = useState(false);
  const [demoLessons, setDemoLessons] = useState<PublishedDeployment[]>([]);

  useEffect(() => {
    void listDemoDeployments().then(setDemoLessons).catch(() => setDemosFailed(true)).finally(() => setDemosLoading(false));
  }, []);


  const persona = personaContent[activePersona];
  const PersonaIcon = persona.icon;

  return (
    <div className="landing-screen" data-testid="landing-screen">
      <PublicHeader />

      <main>
        <section className="vlearn-hero" aria-labelledby="landing-title">
          <div className="vlearn-hero__ambient vlearn-hero__ambient--warm" aria-hidden="true" />
          <div className="vlearn-hero__shell">
            <div className="vlearn-hero__grid">
              <div className="vlearn-hero__copy">
                {/* <div className="vlearn-hero__eyebrow">
                  <span className="vlearn-hero__eyebrow-dot" />
                  AI-assisted interactive video learning Platform
                </div> */}

                <h1 id="landing-title" className="vlearn-hero__title">
                  Turn every video into an <span>active learning experience.</span>
                </h1>

                <p className="vlearn-hero__description">
                  Turn the videos you already have into lessons with personalized practice, adaptive video paths,
                  and AI Q&A you can configure. Help learners understand the next concept, with no code required.
                </p>

                <div className="vlearn-hero__actions">
                  <button
                    type="button"
                    className="vlearn-hero__button vlearn-hero__button--primary"
                    onClick={() => navigate('/auth/register')}
                  >
                    <Rocket size={17} aria-hidden="true" />
                    Create your first lesson
                  </button>
                  <button
                    type="button"
                    className="vlearn-hero__button vlearn-hero__button--secondary"
                    onClick={() => document.getElementById('try-demo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    <Play size={16} aria-hidden="true" fill="currentColor" />
                    Try an interactive demo
                  </button>
                  {/* <DemoLessonHook lessons={demoLessons} label="Try a real demo" /> */}
                </div>

                <div className="vlearn-hero__trust" aria-label="Product benefits">
                  <span><Check size={14} aria-hidden="true" />No credit card</span>
                  <span><Check size={14} aria-hidden="true" />Works with existing video</span>
                  <span><Check size={14} aria-hidden="true" />Share, embed, or publish</span>
                </div>
              </div>

              <div id="product" className="vlearn-hero__demo" aria-label="VLearn interactive lesson preview">
                <div className="vlearn-hero__demo-glow" aria-hidden="true" />

                <div className="vlearn-hero__player">
                  <div className="vlearn-hero__player-topbar">
                    <div className="vlearn-hero__window-controls" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="vlearn-hero__lesson-title">
                      <span>Marine ecosystems</span>
                      <small>Interactive lesson</small>
                    </div>
                    <div className="vlearn-hero__live-status">
                      <span /> Live checkpoint
                    </div>
                  </div>

                  <div className="vlearn-hero__lesson-canvas">
                    <div className="vlearn-hero__scene" aria-hidden="true">
                      <div className="vlearn-hero__scene-sky" />
                      <div className="vlearn-hero__scene-horizon" />
                      <div className="vlearn-hero__reef vlearn-hero__reef--one" />
                      <div className="vlearn-hero__reef vlearn-hero__reef--two" />
                      <span className="vlearn-hero__fish vlearn-hero__fish--one">◀</span>
                      <span className="vlearn-hero__fish vlearn-hero__fish--two">◀</span>
                      <span className="vlearn-hero__fish vlearn-hero__fish--three">◀</span>
                      <div className="vlearn-hero__scene-caption">
                        <span>08:42</span>
                        Biodiversity &amp; resilience
                      </div>
                    </div>

                    <div className="vlearn-hero__checkpoint">
                      <div className="vlearn-hero__checkpoint-meta">
                        <span><CircleHelp size={14} aria-hidden="true" />Knowledge check</span>
                        <small>Required</small>
                      </div>
                      <h2>Why can biodiversity make an ecosystem more resilient?</h2>

                      <div className="vlearn-hero__answers">
                        {learningAnswers.map((answer, index) => {
                          const isSelected = selectedAnswer === index;
                          const isCorrect = isSelected && answer.correct;
                          const isIncorrect = isSelected && !answer.correct;

                          return (
                            <button
                              type="button"
                              key={answer.text}
                              className={`vlearn-hero__answer ${isCorrect ? 'is-correct' : ''} ${isIncorrect ? 'is-incorrect' : ''}`}
                              onClick={() => setSelectedAnswer(index)}
                            >
                              <span className="vlearn-hero__answer-marker">
                                {isSelected ? (answer.correct ? '✓' : '×') : String.fromCharCode(65 + index)}
                              </span>
                              <span>{answer.text}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="vlearn-hero__feedback" aria-live="polite">
                        {selectedAnswer === null ? (
                          <span>Choose an answer to continue.</span>
                        ) : learningAnswers[selectedAnswer].correct ? (
                          <span className="is-positive">Correct — different species can support recovery in different ways.</span>
                        ) : (
                          <span>Not quite. Revisit the idea of different ecological roles.</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="vlearn-hero__timeline">
                    <span>08:42</span>
                    <div className="vlearn-hero__timeline-track">
                      <div className="vlearn-hero__timeline-progress" />
                      <span className="vlearn-hero__timeline-marker vlearn-hero__timeline-marker--one" />
                      <span className="vlearn-hero__timeline-marker vlearn-hero__timeline-marker--two" />
                      <span className="vlearn-hero__timeline-marker vlearn-hero__timeline-marker--three" />
                    </div>
                    <span>14:18</span>
                  </div>
                </div>

                <div className="vlearn-hero__float-card vlearn-hero__float-card--tutor">
                  <div className="vlearn-hero__float-icon"><Bot size={16} aria-hidden="true" /></div>
                  <div>
                    <span className="vlearn-hero__float-label">AI tutor</span>
                    <p>Can you summarize the key points we have learned so far?</p>
                  </div>
                </div>

                <div className="vlearn-hero__float-card vlearn-hero__float-card--signal">
                  <div className="vlearn-hero__signal-topline">
                    <span className="vlearn-hero__float-label">Learning signal</span>
                    <Sparkles size={14} aria-hidden="true" />
                  </div>
                  <strong>12 learners paused here</strong>
                  <div className="vlearn-hero__signal-bars" aria-hidden="true">
                    <span style={{ width: '72%' }} />
                    <span style={{ width: '46%' }} />
                    <span style={{ width: '28%' }} />
                  </div>
                </div>
              </div>
            </div>

            {/* <div className="vlearn-hero__proof">
              <span className="vlearn-hero__proof-label">One learning layer across</span>
              <div className="vlearn-hero__proof-items">
                <span>Recorded lectures</span>
                <span>Training videos</span>
                <span>Masterclasses</span>
                <span>Explainers</span>
                <span>LMS content</span>
              </div>
            </div> */}
            <div className="vlearn-hero__proof" aria-label="One learning layer across different video formats">
              <span className="vlearn-hero__proof-label">
                One learning layer across
              </span>

              <div className="vlearn-hero__proof-marquee">
                <div className="vlearn-hero__proof-track">
                  {[
                    'Recorded lectures',
                    'Training videos',
                    'Masterclasses',
                    'Explainers',
                    'LMS content',
                  ].map((item) => (
                    <span className="vlearn-hero__proof-chip" key={`first-${item}`}>
                      {item}
                    </span>
                  ))}

                  {[
                    'Recorded lectures',
                    'Training videos',
                    'Masterclasses',
                    'Explainers',
                    'LMS content',
                  ].map((item) => (
                    <span
                      className="vlearn-hero__proof-chip"
                      key={`second-${item}`}
                      aria-hidden="true"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <LandingDemoSection lessons={demoLessons} loading={demosLoading} failed={demosFailed} />

        <section id="learning-signals" className="landing-screen__problem-section">
          <div className="landing-screen__section-shell landing-screen__problem-grid">
            <div>
              {/* <span className="landing-screen__section-kicker">The gap in video learning</span> */}
              <h2>Completion tells you a video played. It does not tell you learning happened.</h2>
            </div>
            <div className="landing-screen__problem-copy">
              <p>
                Most video platforms stop at views, watch time, and completion. VLearn adds the missing learning layer: what was asked, what the learner answered, where they replayed, and when they needed help.
              </p>
              <a href="#how-it-works">
                See how the learning loop works <ChevronRight size={16} />
              </a>
            </div>
          </div>

          <div className="landing-screen__section-shell landing-screen__signal-strip">
            <div className="landing-screen__signal-metric">
              <span>01</span>
              <strong>Attention</strong>
              <p>Place interactions inside the video timeline.</p>
            </div>
            <div className="landing-screen__signal-arrow"><ArrowRight size={18} /></div>
            <div className="landing-screen__signal-metric">
              <span>02</span>
              <strong>Understanding</strong>
              <p>Capture answers, retries, and requests for help.</p>
            </div>
            <div className="landing-screen__signal-arrow"><ArrowRight size={18} /></div>
            <div className="landing-screen__signal-metric">
              <span>03</span>
              <strong>Insight</strong>
              <p>See the learning moments that deserve attention.</p>
            </div>
          </div>
        </section>

        <section id="capabilities" className="landing-screen__capabilities-section">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__section-heading landing-screen__section-heading--wide">
              {/* <span className="landing-screen__section-kicker">One video. A complete learning layer.</span> */}
              <h2>Design the learning experience around the content you already have.</h2>
              <p>
                VLearn keeps the video at the center and adds just enough interaction, intelligence, and structure to make it teach more effectively.
              </p>
            </div>

            <div className="landing-screen__bento-grid">
              {capabilityCards.map((card) => {
                const Icon = card.icon;
                return (
                  <article key={card.title} className={`landing-screen__bento-card ${card.className}`}>
                    <div className="landing-screen__bento-icon"><Icon size={19} /></div>
                    <span>{card.eyebrow}</span>
                    <h3>{card.title}</h3>
                    <p>{card.description}</p>
                    {card.eyebrow === 'Checkpoints' && (
                      <div className="landing-screen__mini-checkpoint" aria-hidden="true">
                        <div><span>02:45</span><small>Checkpoint</small></div>
                        <strong>What changed in the system?</strong>
                        <span className="landing-screen__mini-option is-active">A &nbsp; Feedback increased</span>
                        <span className="landing-screen__mini-option">B &nbsp; Nothing changed</span>
                      </div>
                    )}
                    {card.eyebrow === 'AI tutor' && (
                      <div className="landing-screen__mini-chat" aria-hidden="true">
                        <p>Why does this matter?</p>
                        <div><Bot size={13} /> Because this moment connects the example to the core principle introduced at 03:12.</div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="for-creators" className="landing-screen__creator-section" aria-labelledby="creator-title">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__creator-intro">
              <div><span className="landing-screen__section-kicker"><Wand2 size={15} /> For creators</span><h2 id="creator-title">Your video is the starting point. Your teaching is the product.</h2></div>
              <p>Whether you publish courses, coach clients, or share expertise with a community, VLearn gives you a simple creator workflow for turning passive watching into meaningful practice.</p>
            </div>
            <div className="landing-screen__creator-grid">
              <article><span className="landing-screen__creator-number">01</span><Video size={21} /><h3>Bring your video</h3><p>Upload a transcript or connect the video you already made. Keep your voice, pacing, and visual style.</p></article>
              <article><span className="landing-screen__creator-number">02</span><CircleHelp size={21} /><h3>Add moments that teach</h3><p>Drop in quizzes, fill-in-the-blanks, notes, chapters, and AI support exactly where learners need them.</p></article>
              <article><span className="landing-screen__creator-number">03</span><Share2 size={21} /><h3>Publish and learn</h3><p>Share a link, embed the lesson, or publish it for a cohort. Use learner signals to improve your next version.</p></article>
            </div>
            <div className="landing-screen__creator-footer"><span><CheckCircle2 size={17} /> No coding required</span><span><CheckCircle2 size={17} /> Reusable lesson templates</span><span><CheckCircle2 size={17} /> Learner analytics included</span><button type="button" onClick={() => navigate('/auth/register')}>Start creating <ArrowRight size={16} /></button></div>
          </div>
        </section>

        <section id="interactions" className="landing-screen__interaction-section" aria-labelledby="interaction-title">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__interaction-heading">
              <span className="landing-screen__section-kicker"><Sparkles size={15} /> Interaction platform</span>
              <h2 id="interaction-title">More than a video player. A complete interaction toolkit.</h2>
              <p>Choose the right learning moment for every concept, from a quick knowledge check to a guided reflection or hands-on activity.</p>
            </div>
            <div className="landing-screen__interaction-layout">
              <div className="landing-screen__interaction-types" aria-label="Available interaction types">
                {['Multiple choice', 'True or false', 'Fill in the blank', 'Confidence + answer', 'Prediction pause', 'Concept check', 'Hotspot', 'Code sandbox', 'Notes & chapters'].map((item) => <span key={item}><Check size={14} />{item}</span>)}
              </div>
              <div className="landing-screen__ai-cards">
                <article className="landing-screen__ai-card landing-screen__ai-card--auto"><div className="landing-screen__ai-card-icon"><Wand2 size={20} /></div><span>Auto AI interaction creation</span><h3>Turn a transcript into teaching moments in seconds.</h3><p>VLearn can scan your transcript, identify important concepts, and draft timestamped questions, answers, explanations, and checkpoints for review.</p><button type="button" onClick={() => navigate('/auth/register')}>Generate a lesson <ArrowRight size={15} /></button></article>
                <article className="landing-screen__ai-card"><div className="landing-screen__ai-card-icon"><Bot size={20} /></div><span>AI creator assistant</span><h3>Draft the next question, then make it your own.</h3><p>Use AI Write to draft a checkpoint or six follow-up practice questions with hints and explanations. Review the content, edit the answers, and choose how it fits your lesson.</p><button type="button" onClick={() => navigate('/auth/register')}>Try the creator tools <ArrowRight size={15} /></button></article>
              </div>
            </div>
          </div>
        </section>

        <section id="personalized-learning" className="landing-screen__interaction-section" aria-labelledby="personalization-title">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__interaction-heading">
              <span className="landing-screen__section-kicker"><Layers size={15} /> Personalization &amp; AI Q&amp;A</span>
              <h2 id="personalization-title">Different learners. A helpful next step for each.</h2>
              <p>Configure the support around your lesson: practice that adjusts as learners answer, video paths for specific misconceptions, and a tutor that follows your teaching preferences.</p>
            </div>
            <div className="landing-screen__ai-cards mt-8">
              <article className="landing-screen__ai-card landing-screen__ai-card--auto">
                <div className="landing-screen__ai-card-icon"><Layers size={20} /></div>
                <span>Adaptive practice &amp; video branching</span>
                <h3>Review the idea. Try it again. Keep learning.</h3>
                <p>Offer optional, ungraded practice that moves between easier and harder questions based on answers and hint use. For video branching, connect specific answers to a review clip, a fresh retry, and an automatic return point.</p>
                <ul className="mt-5 space-y-3 text-sm">
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Six AI-drafted follow-ups across three difficulty levels</li>
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Visual path editing with chapter destinations and validation</li>
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Completion follows the learner’s assigned path</li>
                </ul>
                <div className="mt-6 rounded-2xl border border-current/20 p-4" aria-label="Example authored recovery path">
                  <span className="text-xs font-semibold">Example recovery path</span>
                  <ol className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                    <li className="rounded-xl bg-white/15 px-3 py-3"><strong className="block text-xs opacity-70">01 · REVIEW</strong>Revisit the explanation</li>
                    <li className="rounded-xl bg-white/15 px-3 py-3"><strong className="block text-xs opacity-70">02 · RETRY</strong>Answer a fresh question</li>
                    <li className="rounded-xl bg-white/15 px-3 py-3"><strong className="block text-xs opacity-70">03 · RETURN</strong>Continue the lesson</li>
                  </ol>
                </div>
                <button type="button" onClick={() => navigate('/auth/register')}>Build a personalized lesson <ArrowRight size={15} /></button>
              </article>
              <article className="landing-screen__ai-card">
                <div className="landing-screen__ai-card-icon"><Bot size={20} /></div>
                <span>Configurable AI Q&amp;A</span>
                <h3>Your lesson. Your tutor’s teaching approach.</h3>
                <p>Give your tutor a name and welcome message. Choose direct explanations or guided hints, set the answer length and language, and write suggested questions that invite learners into the core topic.</p>
                <ul className="mt-5 space-y-3 text-sm">
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Answers grounded in lesson content watched so far</li>
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Optional timestamp references and read-aloud answers</li>
                  <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0" />Shared configuration in AI Q&amp;A and Learner settings</li>
                </ul>
                <div className="mt-6 rounded-2xl border border-white/20 bg-white/10 p-4" aria-label="Illustrative tutor setup">
                  <span className="text-xs font-semibold opacity-70">Example tutor setup</span>
                  <h4 className="mt-2 text-base font-bold">Concept coach</h4>
                  <blockquote className="mt-2 text-sm leading-relaxed">“Let’s explore the ideas covered so far. Would a hint or a short explanation help?”</blockquote>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-white/10 px-3 py-2">Guided hints</span><span className="rounded-full bg-white/10 px-3 py-2">Brief answers</span><span className="rounded-full bg-white/10 px-3 py-2">Learner’s language</span></div>
                </div>
                <button type="button" onClick={() => navigate('/auth/register')}>Shape your lesson tutor <ArrowRight size={15} /></button>
              </article>
            </div>
          </div>
        </section>

        <section id="integrations" className="landing-screen__integration-section" aria-labelledby="integration-title">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__integration-heading"><span className="landing-screen__section-kicker"><Link2 size={15} /> Integrations</span><h2 id="integration-title">Bring interactive lessons into the LMS your team already uses.</h2><p>Publish once in VLearn, then deliver through the learning environment your learners already know. Choose the integration path that fits your workflow.</p></div>
            <div className="landing-screen__integration-grid">
              <article><div className="landing-screen__integration-mark">SCORM</div><h3>SCORM package delivery</h3><p>Export lessons for SCORM-compatible LMS platforms such as Moodle, Canvas, Blackboard, and other enterprise systems.</p><span>Progress and completion ready</span></article>
              <article><div className="landing-screen__integration-mark">LTI</div><h3>LTI-ready learning flows</h3><p>Connect lessons to an LMS course or assignment flow while keeping learners in a familiar learning environment.</p><span>Designed for course workflows</span></article>
              <article><div className="landing-screen__integration-mark">LINK</div><h3>Share or embed anywhere</h3><p>For teams that do not need an LMS package, publish a secure link or embed the interactive lesson in an existing portal.</p><span>Fastest route to launch</span></article>
            </div>
            <div className="landing-screen__lms-list" aria-label="Popular LMS platforms supported through SCORM or LTI">
              <p>Works with popular LMS platforms</p>
              <div className="landing-screen__lms-logos">
                {[['C', 'Canvas'], ['M', 'Moodle'], ['B', 'Blackboard'], ['T', 'TalentLMS'], ['D', 'Docebo'], ['L', 'LearnUpon']].map(([mark, name]) => <div className="landing-screen__lms-logo" key={name}><span>{mark}</span><strong>{name}</strong></div>)}
              </div>
              <small>Delivery depends on your LMS configuration and enabled SCORM/LTI capabilities.</small>
            </div>
            <div className="landing-screen__integration-note"><ShieldCheck size={18} /><span><strong>Built for flexible rollout.</strong> Start with a share link, move to SCORM or LTI when your program needs reporting and centralized access.</span><button type="button" onClick={() => navigate('/auth/register')}>Explore integrations <ArrowRight size={15} /></button></div>
          </div>
        </section>

        <section id="workflows" className="landing-screen__persona-section">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__section-heading">
              {/* <span className="landing-screen__section-kicker">Built around real learning workflows</span> */}
              <h2>One product, different teaching contexts.</h2>
            </div>

            <div className="landing-screen__persona-layout">
              <div className="landing-screen__persona-tabs" role="tablist" aria-label="Choose a workflow">
                {(Object.keys(personaContent) as PersonaType[]).map((key) => {
                  const item = personaContent[key];
                  const Icon = item.icon;
                  return (
                    <button
                      type="button"
                      key={key}
                      role="tab"
                      aria-selected={activePersona === key}
                      className={activePersona === key ? 'is-active' : ''}
                      onClick={() => setActivePersona(key)}
                    >
                      <span className="landing-screen__persona-tab-icon"><Icon size={18} /></span>
                      <span>
                        <strong>{item.eyebrow}</strong>
                        <small>{key === 'educators' ? 'Schools & higher education' : key === 'corporate' ? 'Training & compliance' : 'Courses & coaching'}</small>
                      </span>
                      <ChevronRight size={17} />
                    </button>
                  );
                })}
              </div>

              <article className="landing-screen__persona-panel">
                <div className="landing-screen__persona-copy">
                  <div className="landing-screen__persona-icon"><PersonaIcon size={21} /></div>
                  <span className="landing-screen__section-kicker">{persona.eyebrow}</span>
                  <h3>{persona.title}</h3>
                  <p>{persona.description}</p>
                  <ul>
                    {persona.bullets.map((bullet) => (
                      <li key={bullet}><CheckCircle2 size={17} /><span>{bullet}</span></li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="landing-screen__inline-action"
                    onClick={() => navigate('/auth/register')}
                  >
                    Explore this workflow <ArrowRight size={16} />
                  </button>
                </div>

                <div className="landing-screen__persona-visual">
                  <div className="landing-screen__persona-window">
                    <div className="landing-screen__persona-window-head">
                      <span>Learning overview</span>
                      <span className="landing-screen__persona-status">Live</span>
                    </div>
                    <div className="landing-screen__persona-stat">
                      <small>{persona.statLabel}</small>
                      <strong>{persona.statValue}</strong>
                      <p>{persona.insight}</p>
                    </div>
                    <div className="landing-screen__persona-chart" aria-hidden="true">
                      {[34, 48, 39, 68, 55, 82, 64, 74, 91, 76].map((height, index) => (
                        <span key={`${height}-${index}`} style={{ height: `${height}%` }} />
                      ))}
                    </div>
                    <div className="landing-screen__persona-insight">
                      <Sparkles size={15} />
                      <span>
                        <strong>VLearn insight</strong>
                        Review this moment before the next lesson.
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="landing-screen__dark-section">
          <div className="landing-screen__dark-orb landing-screen__dark-orb--one" />
          <div className="landing-screen__dark-orb landing-screen__dark-orb--two" />
          <div className="landing-screen__section-shell landing-screen__dark-grid">
            <div className="landing-screen__dark-copy">
              {/* <span className="landing-screen__section-kicker landing-screen__section-kicker--dark">Learning intelligence</span> */}
              <h2>Know where learning breaks down.</h2>
              <p>
                Not just views. Not just completion. See the moments learners answer incorrectly, replay, pause on, and ask for help with—then improve the lesson where it matters.
              </p>
              <DemoLessonHook lessons={demoLessons} label="See learning intelligence in action" />
            </div>

            <div className="landing-screen__intelligence-card">
              <div className="landing-screen__intelligence-head">
                <div>
                  <small>Lesson intelligence</small>
                  <strong>Systems thinking · Cohort A</strong>
                </div>
                <span><Sparkles size={14} /> AI-assisted</span>
              </div>

              <div className="landing-screen__heatmap" aria-label="Illustrative learning difficulty heatmap">
                {[32, 46, 38, 58, 86, 72, 44, 39, 63, 78, 54, 34].map((value, index) => (
                  <div key={`${value}-${index}`} className={value > 75 ? 'is-hot' : value > 55 ? 'is-warm' : ''}>
                    <span style={{ height: `${value}%` }} />
                  </div>
                ))}
              </div>

              <div className="landing-screen__intelligence-note">
                <div className="landing-screen__intelligence-note-icon"><Wand2 size={16} /></div>
                <div>
                  <small>Suggested review</small>
                  <strong>Clarify the feedback-loop example at 06:18.</strong>
                  <p>Learners replayed this section and requested help more often than the surrounding lesson.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="landing-screen__workflow-section">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__section-heading">
              {/* <span className="landing-screen__section-kicker">Your first lesson</span> */}
              <h2>Three steps from passive video to active learning.</h2>
              <p className="text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                ">Keep the content you already trust. VLearn adds the teaching layer around it, then shows you what learners need next.</p>
            </div>

            {/* <div className="landing-screen__workflow-grid">
              <article>
                <span className="landing-screen__workflow-number">01</span>
                <div className="landing-screen__workflow-icon"><Link2 size={19} /></div>
                <h3>Bring the video</h3>
                <p>Start with the teaching content you already have instead of rebuilding a course from a blank canvas.</p>
              </article>
              <article>
                <span className="landing-screen__workflow-number">02</span>
                <div className="landing-screen__workflow-icon"><Wand2 size={19} /></div>
                <h3>Shape the learning</h3>
                <p>Generate and edit checkpoints, questions, chapters, notes, and learner guidance around the timeline.</p>
              </article>
              <article>
                <span className="landing-screen__workflow-number">03</span>
                <div className="landing-screen__workflow-icon"><Share2 size={19} /></div>
                <h3>Publish & learn</h3>
                <p>Share the lesson, observe learner signals, and improve the moments that need stronger teaching.</p>
              </article>
            </div> */}
            <div className="landing-screen__workflow-grid">
              <article>
                <span className="landing-screen__workflow-number">01</span>
                <div className="landing-screen__workflow-icon"><Link2 size={19} /></div>
                <span className="landing-screen__workflow-label">Start here</span>
                <h3>Bring your video</h3>
                <p>
                  Start with a video you already have. No need to rebuild your course or create new content from scratch.
                </p>
              </article>

              <article>
                <span className="landing-screen__workflow-number">02</span>
                <div className="landing-screen__workflow-icon"><Wand2 size={19} /></div>
                <span className="landing-screen__workflow-label">Add the learning layer</span>
                <h3>Make it interactive</h3>
                <p>
                  Use AI to add checkpoints, questions, chapters, active recall, and lesson-aware guidance at the right moments.
                </p>
              </article>

              <article>
                <span className="landing-screen__workflow-number">03</span>
                <div className="landing-screen__workflow-icon"><Share2 size={19} /></div>
                <span className="landing-screen__workflow-label">Keep improving</span>
                <h3>Publish & measure</h3>
                <p>
                  Share with learners, track their progress, and discover where they understand, struggle, or need more help.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="landing-screen__organization-section">
          <div className="landing-screen__section-shell landing-screen__organization-grid">
            <div className="landing-screen__organization-copy">
              {/* <span className="landing-screen__section-kicker">Ready for teams</span> */}
              <h2>Designed for the people around learning—not just the video editor.</h2>
              <p>
                Give creators the tools to build, learners a focused learning experience, and organizations the controls they need to manage people, usage, and outcomes.
              </p>

              <div className="landing-screen__role-chips">
                <span>Creator</span>
                <span>Learner</span>
                <span>Organization admin</span>
                <span>Platform controls</span>
              </div>
            </div>

            <div className="landing-screen__organization-card">
              <div className="landing-screen__org-head">
                <div>
                  <small>Organization workspace</small>
                  <strong>Northstar Learning</strong>
                </div>
                <ShieldCheck size={19} />
              </div>
              <div className="landing-screen__org-stats">
                <div><strong>42</strong><span>Learners</span></div>
                <div><strong>6</strong><span>Creators</span></div>
                <div><strong>18</strong><span>Lessons</span></div>
              </div>
              <div className="landing-screen__org-progress">
                <div><span>Lesson completion</span><strong>82%</strong></div>
                <div className="landing-screen__org-track"><span /></div>
              </div>
              <div className="landing-screen__org-note">
                <span className="landing-screen__org-note-icon"><Sparkles size={14} /></span>
                <span><strong>4 learners</strong> may need support this week.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-screen__cta-section">
          <div className="landing-screen__section-shell">
            <div className="landing-screen__cta-card">
              <div className="landing-screen__cta-glow" />
              <div>
                {/* <span className="landing-screen__section-kicker landing-screen__section-kicker--dark">Your next video can teach back.</span> */}
                <h2>Turn one video into an active learning experience.</h2>
                <p>Start with the content you already have. Add the learning layer in VLearn Studio.</p>
              </div>
              <div className="landing-screen__cta-actions">
                <button
                  type="button"
                  className="landing-screen__button landing-screen__button--primary landing-screen__button--large"
                  onClick={() => navigate('/auth/register')}
                >
                  Start creating
                  <ArrowRight size={17} />
                </button>
                <DemoLessonHook lessons={demoLessons} label="Try an interactive demo" />

              </div>
            </div>
          </div>
        </section>
      </main>

      <ProductFooter
        onOpenBrandAssets={() => setShowBrandAssets(true)}
        onSelectPersona={(persona) => setActivePersona(persona)}
      />

      <BrandAssetsModal isOpen={showBrandAssets} onClose={() => setShowBrandAssets(false)} />
    </div>
  );
}
