import React from "react";
import { Experience, StudioPreview, FAQ } from "./Experience";

export const pages = {
  index: {
    title: "AI Research, Technology & Interactive Learning",
    description:
      "CogverseAI Tech Private Limited is an AI research and technology company based in Kolkata, India. Explore interactive video learning with VLearn and hands-on Python lessons with CogverseAI Academy.",
  },
  products: {
    title: "Discover VLearn and Academy | Learn, Try and Create",
    description:
      "Discover interactive video lessons with VLearn and beginner-friendly coding with CogverseAI Academy. Watch, answer questions, try Python and create. Find the right tools for learning, practising Python or creating lessons.",
  },
  research: {
    title: "AI Research & Innovation",
    description:
      "Explore CogverseAI research and development directions in responsible AI, intelligent systems and learning technology.",
  },
  about: {
    title: "Our Story | CogverseAI Tech Private Limited",
    description:
      "CogverseAI Tech Private Limited is an AI research and technology company based in Kolkata, West Bengal, India, with education as its first business focus.",
  },
  careers: {
    title: "Careers at CogverseAI",
    description:
      "Explore future opportunities to build thoughtful educational technology with CogverseAI.",
  },
  "privacy-policy": {
    title: "Privacy Policy",
    description:
      "How CogverseAI handles personal information and Google account data.",
  },
  "terms-of-service": {
    title: "Terms of Service",
    description: "Terms for using CogverseAI websites and learning services.",
  },
  internships: {
    title: "Internships & Training | CogverseAI Industry Lab",
    description:
      "Explore project-based training and fee-free internship opportunities with CogverseAI Industry Lab. View published programs, eligibility and application details.",
  },
} as const;

type Page = keyof typeof pages;
const routes = {
  vlearn: "https://vlearn.cogverseai.com",
  academy: "https://academy.cogverseai.com",
  python: "https://academy.cogverseai.com/app/python-lab",
  code: "https://academy.cogverseai.com/app/python-lab",
  training: "https://training.cogverseai.com",
};
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    arrow: (
      <>
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </>
    ),
    external: (
      <>
        <path d="M7 17 17 7M9 7h8v8" />
      </>
    ),
    play: (
      <>
        <path d="m9 7 8 5-8 5z" />
      </>
    ),
    code: (
      <>
        <path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-12-2 16" />
      </>
    ),
    spark: (
      <>
        <path d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3z" />
      </>
    ),
    book: (
      <>
        <path d="M12 7c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V6c-3-1-6-1-9 1zm0 0v13" />
      </>
    ),
    layers: (
      <>
        <path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5" />
      </>
    ),
    brain: (
      <>
        <path d="M12 5c-2-3-7-2-7 2-3 1-3 5-1 6-1 3 1 6 4 6 2 3 4 1 4-1V5zm0 0c2-3 7-2 7 2 3 1 3 5 1 6 1 3-1 6-4 6-2 3-4 1-4-1V5z" />
      </>
    ),
    check: (
      <>
        <path d="m5 12 4 4L19 6" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    target: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
    terminal: (
      <>
        <rect x="2" y="3" width="20" height="18" rx="3" />
        <path d="m6 9 3 3-3 3m6 0h5" />
      </>
    ),
    video: (
      <>
        <rect x="2" y="4" width="20" height="16" rx="3" />
        <path d="m10 8 6 4-6 4z" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 3 5" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.spark}
    </svg>
  );
}
function Logo() {
  return (
    <a className="logo" href="/" aria-label="CogverseAI home">
      <img className="brand-symbol" src="/cogverse-logo.png" alt="" width="44" height="40" />
      <span>
        Cogverse<span className="logo-ai">AI</span>
      </span>
    </a>
  );
}
function Header({ page }: { page: Page }) {
  return (
    <header className="header">
      <div className="container nav-shell">
        <Logo />
        <nav className="desktop-nav" aria-label="Main navigation">
          <a href={routes.vlearn}>VLearn <Icon name="external" size={12} /></a>
          <a href={routes.academy}>Academy <Icon name="external" size={12} /></a>
          <a className={page === "products" ? "active" : ""} href="/products/">Explore</a>
          <a className={page === "research" ? "active" : ""} href="/research/">
            Research
          </a>
          <a className={page === "about" ? "active" : ""} href="/about/">
            Our Story
          </a>
          <a
            className={
              page === "careers" ? "active" : ""
            }
            href="/careers/"
          >
            Careers
          </a>
          <a className={page === "internships" ? "active" : ""} aria-current={page === "internships" ? "page" : undefined} href="/internships/">Internships</a>
        </nav>
        <a className="nav-cta" href="/#start">
          Start Learning <Icon name="arrow" size={16} />
        </a>
        <details className="mobile-nav">
          <summary aria-label="Open navigation">
            <Icon name="menu" />
          </summary>
          <nav aria-label="Mobile navigation">
            <a className="mobile-start" href="/#start">Start Learning <Icon name="arrow" size={16} /></a>
            <a href="/products/">Explore Learning</a>
            <a href="/research/">Research</a>
            <a href="/about/">Our Story</a>
            <a href="/careers/">Careers</a>
            <a href="/internships/">Internships</a>
            <a href={routes.vlearn}>VLearn</a>
            <a href={routes.academy}>Academy</a>
          </nav>
        </details>
      </div>
    </header>
  );
}
function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-top">
        <div>
          <Logo />
          <p>
            Research. Innovate. Empower. Building practical AI technology,
            beginning with accessible education for diverse languages and
            learners.
          </p>
        </div>
        <div className="footer-links">
          <div>
            <strong>Explore</strong>
            <a href="/">Home</a>
            <a href="/#start">Start Learning</a>
            <a href="/products/">Explore Learning</a>
            <a href="/research/">Research</a>
            <a href={routes.vlearn}>VLearn</a>
            <a href={routes.academy}>Academy</a>
            <a href={routes.python}>Python Lab</a>
            <a href={routes.code}>Coding Workspace</a>
            <a href={routes.training}>Industry Lab Training</a>
          </div>
          <div>
            <strong>About CogverseAI</strong>
            <a href="/about/">Our Story</a>
            <a href="/careers/">Careers</a>
            <a href="/internships/">Internships</a>
            <a href="/privacy-policy/">Privacy Policy</a>
            <a href="/terms-of-service/">Terms of Service</a>
          </div>
          <div>
            <strong>Get in touch</strong>
            <a href="mailto:contact@cogverseai.com">contact@cogverseai.com</a>
            <span>Kolkata, West Bengal, India</span>
          </div>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>
          © {new Date().getUTCFullYear()} CogverseAI Tech Private Limited. All
          rights reserved.
        </span>
        <span>Research. Innovate. Empower.</span>
      </div>
    </footer>
  );
}
function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="eyebrow">
      <span className="eyebrow-dot" />
      {children}
    </span>
  );
}
function SectionIntro({
 
  title,
  body,
  kicker,
}: {
  kicker?: string;
  title: React.ReactNode;
  body: string;
}) {
  return (
    <div className="section-intro">
      {kicker && <Eyebrow>{kicker}</Eyebrow>}
      <h2>{title}</h2>
      <p>{body}</p>
    </div>
  );
}
function Button({
  href,
  children,
  secondary = false,
  external = false,
}: {
  href: string;
  children: React.ReactNode;
  secondary?: boolean;
  external?: boolean;
}) {
  return (
    <a
      className={`button ${secondary ? "button-secondary" : "button-primary"}`}
      href={href}
    >
      {children}
      <Icon name={external ? "external" : "arrow"} size={17} />
    </a>
  );
}
function CodeWindow() {
  return (
    <div
      className="code-visual"
      aria-label="Illustration of interactive Python learning"
    >
      <div className="window-top">
        <div className="dots">
          <i />
          <i />
          <i />
        </div>
        <span>python-lab / variables.py</span>
        <span className="window-chip">LIVE LAB</span>
      </div>
      <div className="code-lines">
        <div>
          <span className="ln">01</span>
          <span className="purple">score</span> ={" "}
          <span className="yellow">10</span>
        </div>
        <div>
          <span className="ln">02</span>
          <span className="purple">bonus</span> ={" "}
          <span className="yellow">5</span>
        </div>
        <div>
          <span className="ln">03</span>
          <span className="purple">total</span> = score + bonus
        </div>
        <div>
          <span className="ln">04</span>
          <span className="blue">print</span>(total)
        </div>
      </div>
      <div className="code-output">
        <span className="output-label">OUTPUT</span>
        <span className="output-value">
          15 <span className="cursor" />
        </span>
      </div>
      <div className="floating-card card-top">
        <span className="floating-icon">✦</span>
        <div>
          <strong>Learn by doing</strong>
          <small>From concept to code</small>
        </div>
      </div>
      <div className="floating-card card-bottom">
        <span className="floating-check">
          <Icon name="check" size={15} />
        </span>
        <div>
          <strong>Nice work!</strong>
          <small>Your code ran successfully</small>
        </div>
      </div>
    </div>
  );
}
function ProductCard({
  kind,
  tag,
  title,
  desc,
  href,
  features,
}: {
  kind: string;
  tag: string;
  title: string;
  desc: string;
  href: string;
  features: string[];
}) {
  return (
    <article className={`product-card ${kind}`}>
      <div className="product-art">
        <div className="art-grid" />
        {kind === "vlearn" ? (
          <div className="video-mock">
            <div className="video-play">
              <Icon name="play" size={29} />
            </div>
            <div className="video-timeline">
              <span />
            </div>
            <div className="quiz-float">
              <span>?</span> Check your understanding
            </div>
          </div>
        ) : (
          <div className="academy-mock">
            <div className="mini-side">
              <span />
              <span />
              <span />
            </div>
            <div className="mini-code">
              <span>def learn():</span>
              <span> explore()</span>
              <span> build()</span>
              <b>✓ Ready to run</b>
            </div>
          </div>
        )}
      </div>
      <div className="product-body">
        <span className="product-tag">{tag}</span>
        <h3>{title}</h3>
        <p>{desc}</p>
        <div className="feature-pills">
          {features.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
        <a className="text-link" href={href}>
          Explore {title} <Icon name="arrow" size={18} />
        </a>
      </div>
    </article>
  );
}
function Home() {
  return (
    <>
      <section className="hero learner-home-hero">
        <div className="hero-grid-bg" />
        <div className="container learner-home-hero-inner">
          <div className="hero-copy">
            {/* <Eyebrow>AI RESEARCH & TECHNOLOGY · EDUCATION FIRST</Eyebrow> */}
            <h1>
              Don’t just watch.
              <br />
              <em>Learn by doing.</em>
            </h1>
            <p>
              Make every lesson a discovery. Watch videos that pause for your answers, explore interactive lessons, and write your first Python program. For curious learners and the educators who inspire them.
            </p>
            <div className="hero-actions">
              <Button href="#try-it">Try an interactive lesson</Button>
              <Button href="#start" secondary>
                Find my learning path
              </Button>
            </div>
            <div className="hero-proof">
              <span className="proof-icon">
                <Icon name="spark" size={18} />
              </span>
              <span>No coding experience needed to begin.</span>
            </div>
          </div>
          <div className="home-hero-experiences">
            <div className="home-experience-top">
              <span>YOUR LEARNING ADVENTURE</span>
              <span>01 / 02</span>
            </div>
            <LearnerJourney kind="video" />
            <div className="home-experience-bottom">
              <span>Watch a video</span>
              <Icon name="arrow" size={16} />
              <span>Answer a question</span>
              <Icon name="arrow" size={16} />
              <span>Learn something new</span>
            </div>
          </div>
        </div>
      </section>
      <section className="section try-section" id="try-it">
        <div className="container">
          <div className="section-intro">
            <h2>Turn watching into doing.</h2>
            <p>Two quick previews of active learning. Answer a question inside a video, then run your own code. No sign-up needed.</p>
          </div>
          <div className="try-grid">
            <div className="try-card" data-demo="vlearn" />
            <div className="try-card" data-demo="python" />
          </div>
        </div>
      </section>
      <Experience />
      <StudioPreview />
      <section className="corporate-intro">
        <div className="container corporate-intro-grid">
          <div>
            {/* <Eyebrow>WELCOME TO COGVERSEAI</Eyebrow> */}
            <h2>
              Researching what’s possible.{" "}
              <span className="accent">Building what matters.</span>
            </h2>
          </div>
          <div>
            <p>
              CogverseAI Tech Private Limited is an{" "}
              <strong>AI research and technology company</strong> based in
              Kolkata, India. We explore how artificial intelligence can make
              technology more accessible and everyday experiences more useful.
            </p>
            <p>
              <strong>We’re starting with education.</strong> VLearn and
              CogverseAI Academy bring curiosity, questions and hands-on
              practice into learning. Learners can explore and build skills;
              teachers can create lessons and activities for others.
            </p>
            <a className="text-link" href="/about/">
              Discover our story <Icon name="arrow" size={16} />
            </a>
          </div>
        </div>
      </section>
      <section className="regional-section">
        <div className="container regional-grid">
          <div>
            {/* <Eyebrow>LEARNING WITHOUT LANGUAGE BARRIERS</Eyebrow> */}
            <h2>
              Big ideas belong in{" "}
              <span className="accent">every language.</span>
            </h2>
            <p>
              Understanding comes more naturally when learning speaks your
              language. We want to make AI and technology education more
              approachable for learners across India. Python Lab offers English
              and Bengali interface options, so you can choose the setting that
              helps you get started.
            </p>
            <p className="regional-note">
              Language coverage varies by activity. We are working toward
              broader Bengali-language learning, with more lessons and
              activities planned for the future.
            </p>
            <a className="text-link" href="/products/">
              Explore our learning experiences <Icon name="arrow" size={18} />
            </a>
          </div>
          <div
            className="regional-art"
            aria-label="Regional language learning vision"
          >
            <div className="regional-bubble regional-bubble-main">
              Learn in a language
              <br />
              that feels like home.
            </div>
            <div className="regional-bubble regional-bubble-bn" lang="bn">
              বাংলায় শিখি
            </div>
            <div className="regional-bubble regional-bubble-hi" lang="bn">
              নিজের ভাষায় শেখো
            </div>
            <div className="regional-bubble regional-bubble-en">
              Learn · Explore · Create
            </div>
          </div>
        </div>
      </section>
      <section className="home-choice-section" id="start">
        <div className="container">
          <div className="home-choice-header">
            {/* <Eyebrow>WHERE WOULD YOU LIKE TO START?</Eyebrow> */}
            <h2>
              Choose How You Learn.
              <br />
              <span className="accent">Both made for curious minds.</span>
            </h2>
            <p>
              Start with videos in VLearn or hands-on practice in Academy.
              New to Academy? Choose Learner to follow lessons, or Teacher
              to create learning activities for others.
            </p>
          </div>
          <div className="home-choice-cards">
            <a
              href={routes.vlearn}
              className="home-choice-product home-choice-vlearn"
            >
              <span className="home-choice-number">01 · VLEARN</span>
              <div className="home-choice-icon">
                <Icon name="video" size={32} />
              </div>
              <h3>I love learning from videos.</h3>
              <p>
                Watch something interesting. Pause to answer a question.
                Discover what you've understood.
              </p>
              <span className="home-choice-cta">
                Explore VLearn <Icon name="arrow" size={19} />
              </span>
            </a>
            <a
              href={routes.academy}
              className="home-choice-product home-choice-academy"
            >
              <span className="home-choice-number">02 · ACADEMY</span>
              <div className="home-choice-icon">
                <Icon name="terminal" size={32} />
              </div>
              <h3>I want to try things myself.</h3>
              <p>
                Choose Learner for guided lessons and coding practice. Choose
                Teacher during account setup to create lessons in Academy Studio.
              </p>
              <span className="home-choice-cta">
                Explore Academy <Icon name="arrow" size={19} />
              </span>
            </a>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <div className="home-path-header">
            {/* <Eyebrow>NO EXPERIENCE? NO PROBLEM.</Eyebrow> */}
            <h2>
              From “I don't know”
              <br />
              to <span className="accent">“I made this!”</span>
            </h2>
            <p>
              Academy's Python Lab starts with everyday examples and helps you
              build real coding skills through practice.
            </p>
          </div>
          <div className="learner-path">
            <div className="learner-path-step">
              <span className="path-number">01</span>
              <span className="path-emoji" aria-hidden="true">
                💡
              </span>
              <h3>Understand</h3>
              <p>Learn one simple idea at a time.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">02</span>
              <span className="path-emoji" aria-hidden="true">
                🎮
              </span>
              <h3>Explore</h3>
              <p>Play with examples and see what changes.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">03</span>
              <span className="path-emoji" aria-hidden="true">
                ⌨️
              </span>
              <h3>Try</h3>
              <p>Write a few lines and run your code.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">04</span>
              <span className="path-emoji" aria-hidden="true">
                🚀
              </span>
              <h3>Create</h3>
              <p>Make something you can call your own.</p>
            </div>
          </div>
          <div className="learner-path-actions">
            <Button href={routes.python}>Start with Python</Button>
            <Button href="/products/" secondary>
              See all learning experiences
            </Button>
          </div>
        </div>
      </section>
      <section className="section section-tint">
        <div className="container">
          <SectionIntro
            kicker=""
            title={
              <>
                Learning works better{" "}
                <span className="accent">when you take part.</span>
              </>
            }
            body="Whether you're exploring something new, helping a child learn or guiding a classroom, CogverseAI makes space to ask, try and discover."
          />
          <div className="value-grid">
            <div>
              <span className="value-icon">
                <Icon name="brain" />
              </span>
              <h3>For curious learners</h3>
              <p>Turn “What does this mean?” into “Let me try it!”</p>
            </div>
            <div>
              <span className="value-icon">
                <Icon name="users" />
              </span>
              <h3>For parents and teachers</h3>
              <p>
                Give learners more ways to practise what they've been taught.
              </p>
            </div>
            <div>
              <span className="value-icon">
                <Icon name="globe" />
              </span>
              <h3>For different learning journeys</h3>
              <p>Build understanding at your own pace, with room to explore.</p>
            </div>
          </div>
        </div>
      </section>
      <FAQ />
      <CTA />
    </>
  );
}
function CTA() {
  return (
    <section className="cta-section">
      <div className="container">
        <div className="cta-box">
          <div className="cta-spark">✳</div>
          <div>
            {/* <Eyebrow>READY TO EXPLORE?</Eyebrow> */}
            <h2>Curiosity looks good on you.</h2>
            <p>Find your next learning experience with CogverseAI.</p>
          </div>
          <Button href="/products/">Explore Learning</Button>
        </div>
      </div>
    </section>
  );
}
function PageHero({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: React.ReactNode;
  body: string;
}) {
  return (
    <section className="page-hero">
      <div className="container page-hero-inner">
        <Eyebrow>{kicker}</Eyebrow>
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
    </section>
  );
}
function LearnerJourney({ kind }: { kind: "video" | "python" }) {
  return (
    <div
      className={`learner-journey journey-${kind}`}
      aria-label={
        kind === "video"
          ? "Example of learning through interactive video"
          : "Example of learning Python step by step"
      }
    >
      {kind === "video" ? (
        <>
          <div className="journey-screen">
            <div className="journey-play">
              <Icon name="play" size={32} />
            </div>
            <span className="journey-screen-caption">
              A video lesson about our solar system
            </span>
          </div>
          <div className="journey-question">
            <span className="journey-small">PAUSE & THINK</span>
            <strong>Which planet is closest to the Sun?</strong>
            <div className="journey-options">
              <span>Earth</span>
              <span className="selected">Mercury ✓</span>
              <span>Mars</span>
            </div>
            <small>Great! Now keep watching.</small>
          </div>
        </>
      ) : (
        <>
          <div className="journey-code">
            <span className="journey-small">YOUR FIRST PYTHON PROGRAM</span>
            <div>
              <span className="journey-purple">name</span> ={" "}
              <span className="journey-green">"Riya"</span>
            </div>
            <div>
              <span className="journey-purple">print</span>(
              <span className="journey-green">"Hello, "</span> + name)
            </div>
            <div className="journey-output">
              ▶ Run code <strong>Hello, Riya!</strong>
            </div>
          </div>
          <div className="journey-steps">
            <span>1. Understand</span>
            <span>2. Try it</span>
            <span>3. Make your own</span>
          </div>
        </>
      )}
    </div>
  );
}
function Products() {
  return (
    <>
      <PageHero
        kicker="FIND YOUR WAY TO LEARN"
        title={
          <>
            Learning should feel like <em>discovering something new.</em>
          </>
        }
        body="Whether you love watching videos or want to try coding for the first time, there's a place to start. No technical background needed."
      />
      <Experience />
      <section className="section try-section" id="try-it"><div className="container"><SectionIntro title="Try before you sign in." body="Explore two sample learning experiences."/><div className="try-grid"><div className="try-card" data-demo="vlearn"/><div className="try-card" data-demo="python"/></div></div></section>
      <StudioPreview />
      <section className="section">
        <div className="container">
          <SectionIntro
            kicker="CHOOSE YOUR LEARNING EXPERIENCE"
            title={
              <>
                What would you like to{" "}
                <span className="accent">try today?</span>
              </>
            }
            body="Two simple ways to make learning more interesting. Pick what feels right for you."
          />
          <div className="learner-products">
            <article className="learner-product learner-vlearn">
              <div className="learner-product-copy">
                <span className="learner-label">WATCH · THINK · DISCOVER</span>
                <h3>Love learning from videos?</h3>
                <p className="learner-lead">
                  Meet <strong>VLearn</strong> — where watching a lesson becomes
                  an adventure.
                </p>
                <p>
                  Watch a video, pause for a quick question, choose your answer
                  and discover how much you've understood. It's a more engaging
                  way to learn, one small step at a time.
                </p>
                <div className="learner-benefits">
                  <span>
                    <Icon name="check" size={16} /> Learn from videos
                  </span>
                  <span>
                    <Icon name="check" size={16} /> Answer fun questions along
                    the way
                  </span>
                  <span>
                    <Icon name="check" size={16} /> See what you've learned
                  </span>
                </div>
                <Button href={routes.vlearn}>Try VLearn</Button>
              </div>
              <LearnerJourney kind="video" />
            </article>
            <article className="learner-product learner-academy">
              <div className="learner-product-copy">
                <span className="learner-label">LEARN · TRY · CREATE</span>
                <h3>Want to create something yourself?</h3>
                <p className="learner-lead">
                  Meet <strong>Academy</strong> — your space to learn new skills
                  by actually trying them.
                </p>
                <p>
                  Start with easy explanations, explore how things work,
                  practise at your own pace and build something you're proud of.
                  You don't need to know coding to begin.
                </p>
                <div className="learner-benefits">
                  <span>
                    <Icon name="check" size={16} /> Follow beginner-friendly
                    lessons
                  </span>
                  <span>
                    <Icon name="check" size={16} /> Try interactive activities
                  </span>
                  <span>
                    <Icon name="check" size={16} /> Create your own projects
                  </span>
                </div>
                <Button href={routes.academy}>Explore Academy</Button>
              </div>
              <LearnerJourney kind="python" />
            </article>
          </div>
        </div>
      </section>
      <section className="section section-tint">
        <div className="container">
          <SectionIntro
            kicker="YOUR FIRST STEPS WITH PYTHON"
            title={
              <>
                Never coded before?{" "}
                <span className="accent">You're welcome here.</span>
              </>
            }
            body="Python is a way to tell a computer what to do. We'll help you start with one small idea and build your confidence as you go."
          />
          <div className="learner-path">
            <div className="learner-path-step">
              <span className="path-number">01</span>
              <span className="path-emoji" aria-hidden="true">
                💡
              </span>
              <h3>Understand an idea</h3>
              <p>See what a variable or loop means with everyday examples.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">02</span>
              <span className="path-emoji" aria-hidden="true">
                🎮
              </span>
              <h3>Play and experiment</h3>
              <p>Change values, move a robot and see what happens.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">03</span>
              <span className="path-emoji" aria-hidden="true">
                ⌨️
              </span>
              <h3>Write your first code</h3>
              <p>Try a few lines of Python and see the result instantly.</p>
            </div>
            <div className="learner-path-step">
              <span className="path-number">04</span>
              <span className="path-emoji" aria-hidden="true">
                🚀
              </span>
              <h3>Make it your own</h3>
              <p>Use what you've learned to create something new.</p>
            </div>
          </div>
          <div className="learner-path-actions">
            <Button href={routes.python}>Start learning Python</Button>
            <Button href={routes.code} secondary>
              Open Code Workspace
            </Button>
          </div>
        </div>
      </section>
      <section className="section">
        <div className="container">
          <SectionIntro
            kicker="NOT SURE WHERE TO START?"
            title={
              <>
                There's no wrong <span className="accent">first step.</span>
              </>
            }
            body="Choose the experience that sounds most like you. You can explore both."
          />
          <div className="choice-grid">
            <a className="choice-card" href={routes.vlearn}>
              <span className="choice-icon">
                <Icon name="video" size={28} />
              </span>
              <div>
                <strong>“I enjoy watching and understanding.”</strong>
                <p>Start with VLearn's interactive video lessons.</p>
              </div>
              <Icon name="arrow" />
            </a>
            <a className="choice-card" href={routes.academy}>
              <span className="choice-icon">
                <Icon name="terminal" size={28} />
              </span>
              <div>
                <strong>“I want to learn by making things.”</strong>
                <p>Explore Academy's hands-on lessons and Python Lab.</p>
              </div>
              <Icon name="arrow" />
            </a>
          </div>
        </div>
      </section>
      <FAQ />
      <CTA />
    </>
  );
}
function Research() {
  return (
    <>
      <PageHero
        kicker="AI RESEARCH & INNOVATION"
        title={
          <>
            Exploring intelligent technology. <em>Building for real life.</em>
          </>
        }
        body="At CogverseAI, we explore practical ways to apply artificial intelligence to meaningful problems. Education is our first area of focus—not the limit of our ambition."
      />
      <section className="section">
        <div className="container">
          <SectionIntro
            kicker="OUR RESEARCH DIRECTIONS"
            title={
              <>
                From promising ideas to{" "}
                <span className="accent">useful experiences.</span>
              </>
            }
            body="These are areas of exploration and product development, not claims of published research or completed commercial offerings."
          />
          <div className="research-grid">
            {[
              {
                i: "brain",
                n: "01",
                title: "Applied artificial intelligence",
                text: "Investigating how AI can help people reason, create and work with complex information.",
                tags: ["Intelligent assistance", "Human-centered AI"],
              },
              {
                i: "layers",
                n: "02",
                title: "Intelligent systems",
                text: "Exploring adaptable software, context-aware experiences and responsible automation.",
                tags: ["AI engineering", "Practical innovation"],
              },
              {
                i: "video",
                n: "03",
                title: "Interactive learning",
                text: "Designing active learning experiences and exploring how regional-language access can help more people participate.",
                tags: ["VLearn", "Active recall"],
              },
              {
                i: "terminal",
                n: "04",
                title: "Hands-on AI and coding education",
                text: "Connecting explanations, experimentation and coding practice to help learners build confidence.",
                tags: ["Academy", "Python Lab"],
              },
            ].map((x) => (
              <article className="research-card" key={x.n}>
                <div className="research-top">
                  <span className="research-icon">
                    <Icon name={x.i} size={24} />
                  </span>
                  <span className="research-number">{x.n}</span>
                </div>
                <h3>{x.title}</h3>
                <p>{x.text}</p>
                <div className="research-tags">
                  {x.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="section section-tint">
        <div className="container">
          <div className="split-feature research-bottom">
            <div>
              {/* <Eyebrow>OUR APPROACH</Eyebrow> */}
              <h2>
                Research with a <em>practical purpose.</em>
              </h2>
              <p>
                We connect research, software engineering and iterative product
                design. Our first applications are in education, where we are
                building VLearn and CogverseAI Academy.
              </p>
              <Button href="/products/">Explore our learning platforms</Button>
            </div>
            <div className="research-process">
              <div>
                <b>01</b>
                <span>Identify a meaningful challenge</span>
              </div>
              <div>
                <b>02</b>
                <span>Explore AI-enabled approaches</span>
              </div>
              <div>
                <b>03</b>
                <span>Prototype and evaluate</span>
              </div>
              <div>
                <b>04</b>
                <span>Refine for practical use</span>
              </div>
            </div>
          </div>
        </div>
      </section>
      <CTA />
    </>
  );
}
function About() {
  return (
    <>
      <PageHero
        kicker="OUR STORY"
        title={
          <>
            A technology company with <em>curiosity at its core.</em>
          </>
        }
        body="CogverseAI Tech Private Limited is an AI research and technology company based in Kolkata, West Bengal, India. We’re beginning with education and building toward a wider future of practical AI innovation."
      />
      <section className="section">
        <div className="container">
          <div className="about-grid">
            <div>
              <Eyebrow>WHO WE ARE</Eyebrow>
              <h2>
                Research. Innovate. <span className="accent">Empower.</span>
              </h2>
            </div>
            <div className="about-copy">
              <p>
                We explore how artificial intelligence can make technology more
                accessible, learning more engaging and complex ideas easier to
                understand.
              </p>
              <p>
                Our first business focus is education. Through{" "}
                <strong>VLearn</strong> and <strong>CogverseAI Academy</strong>,
                we’re creating interactive experiences that help learners move
                beyond passive content toward understanding, experimentation and
                creation. Our education vision includes regional-language
                learning, initially planned for Bengali and Hindi, so language
                need not stand in the way of curiosity. These language options
                have not launched yet.
              </p>
              <p>
                Our long-term vision extends beyond education: to research,
                develop and deliver practical AI-powered solutions that create
                meaningful impact.
              </p>
            </div>
          </div>
          <div className="value-grid about-values">
            <div>
              <span className="value-icon">
                <Icon name="brain" />
              </span>
              <h3>Research with purpose</h3>
              <p>
                Explore emerging AI capabilities through real-world challenges.
              </p>
            </div>
            <div>
              <span className="value-icon">
                <Icon name="spark" />
              </span>
              <h3>Innovation through building</h3>
              <p>Turn ideas into thoughtful, useful technology.</p>
            </div>
            <div>
              <span className="value-icon">
                <Icon name="globe" />
              </span>
              <h3>Technology for people</h3>
              <p>
                Keep accessibility, clarity and human benefit at the center.
              </p>
            </div>
          </div>
          <div className="company-facts">
            <div>
              <span>REGISTERED COMPANY</span>
              <strong>CogverseAI Tech Private Limited</strong>
            </div>
            <div>
              <span>BASED IN</span>
              <strong>Kolkata, West Bengal, India</strong>
            </div>
            <div>
              <span>CONTACT</span>
              <a href="mailto:contact@cogverseai.com">contact@cogverseai.com</a>
            </div>
          </div>
        </div>
      </section>
      <CTA />
    </>
  );
}
function Internships() {
  return (
    <>
      <PageHero
        kicker="COGVERSEAI INDUSTRY LAB"
        title={<>Learn. Build. <em>Show what you can do.</em></>}
        body="Explore internships and hands-on training in software engineering, AI and learning technology. Turn practical challenges into work you can explain and demonstrate."
      />
      <section className="section">
        <div className="container opportunity-layout">
          <div>
            <Eyebrow>FROM LEARNING TO BUILDING</Eyebrow>
            <h2>Practice the work behind a real product.</h2>
            <p>Industry Lab brings project-based training and company internship listings into one place. Explore challenges inspired by interactive learning, coding tools and AI-assisted education.</p>
            <div className="check-list">
              <span><Icon name="check" /> Understand a problem and plan your solution</span>
              <span><Icon name="check" /> Build, test and improve a working prototype</span>
              <span><Icon name="check" /> Document decisions and prepare a portfolio demo</span>
            </div>
          </div>
          <div className="opportunity-panel">
            <span className="panel-icon"><Icon name="code" size={30} /></span>
            <h3>Find your next learning opportunity</h3>
            <p>Browse published programs for college students and professionals. Each listing provides its audience, outcomes, duration, seats, fees and application deadline.</p>
            <a className="button button-primary" href={routes.training + "/#programs"}>Explore programs <Icon name="arrow" /></a>
            <p className="subtle">Availability and eligibility depend on the published listing. Check the catalog for current opportunities.</p>
          </div>
        </div>
      </section>
      <section className="section internship-paths" aria-labelledby="internship-paths-title">
        <div className="container">
          <Eyebrow>TWO WAYS TO GET INVOLVED</Eyebrow>
          <h2 id="internship-paths-title">Choose the path that fits your goals.</h2>
          <div className="internship-grid">
            <article className="opportunity-panel">
              <span className="panel-icon"><Icon name="book" size={30} /></span>
              <h3>Project-based training</h3>
              <p>Develop your engineering practice through a structured project, learning resources, submissions and review. Read the program listing for the specific mentoring format and expected outcomes.</p>
              <p className="subtle">Training may carry a fee. Review the published fee and terms before applying. Training enrollment does not guarantee an internship or employment.</p>
              <a className="text-link" href={routes.training + "/#programs"}>Browse training programs <Icon name="arrow" /></a>
            </article>
            <article className="opportunity-panel">
              <span className="panel-icon"><Icon name="users" size={30} /></span>
              <h3>Company internships</h3>
              <p>Apply for selective internship roles when positions are published. Review the role, eligibility, responsibilities and selection process in the listing.</p>
              <p className="subtle">Company internships are fee-free and separate from paid training. Compensation, if offered, is stated in the individual listing.</p>
              <a className="text-link" href={routes.training + "/#programs"}>Check internship availability <Icon name="arrow" /></a>
            </article>
          </div>
        </div>
      </section>
      <section className="section" aria-labelledby="internship-apply-title">
        <div className="container">
          <Eyebrow>YOUR NEXT STEPS</Eyebrow>
          <h2 id="internship-apply-title">Explore, apply and track your progress.</h2>
          <ol className="internship-steps">
            <li><h3>Explore a program</h3><p>Compare the audience, project outcomes, schedule, fees and eligibility in the Industry Lab catalog.</p></li>
            <li><h3>Submit your application</h3><p>Sign in to Industry Lab and provide the profile and portfolio information requested for your chosen program.</p></li>
            <li><h3>Follow your application</h3><p>Track your status in the portal. If accepted and enrolled, use your workspace for cohort details, tasks, submissions and feedback.</p></li>
          </ol>
          <a className="button button-primary" href={routes.training + "/#programs"}>Visit Industry Lab <Icon name="external" /></a>
        </div>
      </section>
    </>
  );
}
function Opportunities({ internship = false }: { internship?: boolean }) {
  return (
    <>
      <PageHero
        kicker={internship ? "INTERNSHIPS" : "CAREERS"}
        title={
          internship ? (
            <>
              Learn by building <em>something meaningful.</em>
            </>
          ) : (
            <>
              Build what learning <em>could become.</em>
            </>
          )
        }
        body={
          internship
            ? "Interested in learning technology, software or AI? Explore what an internship journey at CogverseAI could look like."
            : "We care about thoughtful engineering, good learning design and technology that makes a difference."
        }
      />
      <section className="section">
        <div className="container">
          <div className="opportunity-layout">
            <div>
              <Eyebrow>
                {internship ? "EARLY CAREER EXPLORATION" : "WORK WITH PURPOSE"}
              </Eyebrow>
              <h2>
                {internship
                  ? "Curiosity is a great place to start."
                  : "Thoughtful products take thoughtful people."}
              </h2>
              <p>
                {internship
                  ? "Our areas of interest include frontend development, AI-assisted learning, interactive content and educational product design."
                  : "We work across software engineering, learning experiences and AI-enabled tools. We value clarity, experimentation and a willingness to learn."}
              </p>
              <div className="check-list">
                <span>
                  <Icon name="check" /> Build practical learning experiences
                </span>
                <span>
                  <Icon name="check" /> Explore real product challenges
                </span>
                <span>
                  <Icon name="check" /> Keep learners at the center
                </span>
              </div>
            </div>
            <div className="opportunity-panel">
              <span className="panel-icon">
                <Icon name={internship ? "book" : "users"} size={30} />
              </span>
              <h3>{internship ? "Product engineering opportunities" : "Open positions"}</h3>
              {internship ? <><p>Learn by building real products with CogverseAI Industry Lab. Explore guided paid training and separate fee-free company internships.</p><a className="button button-primary" href="https://training.cogverseai.com">Explore Industry Lab →</a></> : <>
              <p>
                There are no published{" "}
                {internship ? "internship openings" : "job openings"} listed on
                this website at the moment.
              </p>
              <p className="subtle">
                Check back for announcements. We don't collect applications
                until a role is officially posted.
              </p>
              <a className="text-link" href="/about/">
                Learn about CogverseAI <Icon name="arrow" />
              </a></>}
            </div>
          </div>
        </div>
      </section>
      <CTA />
    </>
  );
}
export function Site({ page }: { page: Page }) {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <Header page={page} />
      <main id="main">
        {page === "index" ? (
          <Home />
        ) : page === "products" ? (
          <Products />
        ) : page === "research" ? (
          <Research />
        ) : page === "about" ? (
          <About />
        ) : page === "careers" ? (
          <Opportunities />
        ) : page === "privacy-policy" ? (
          <Legal privacy />
        ) : page === "terms-of-service" ? (
          <Legal />
        ) : (
          <Internships />
        )}
      </main>
      <Footer />
    </>
  );
}

const privacySections = [
  [
    "Scope",
    "This policy describes how CogverseAI Tech Private Limited handles personal information when you use cogverseai.com, VLearn, Academy and our central authentication service.",
  ],
  [
    "Information we collect",
    "Depending on the service you use, we may process your name, email address, account identifier, profile preferences, learning progress, answers, submitted content, support correspondence and technical information such as IP address, browser and service logs.",
  ],
  [
    "Google sign-in and email authentication",
    "If you choose Google sign-in, we receive basic identity information made available by Google, such as your account identifier, name, email address and profile picture where available. We use this information to authenticate you, maintain your account and provide access to our products. Email sign-in uses your email address to deliver verification codes. We do not need your Google password. We do not use Google sign-in data for advertising or AI model training.",
  ],
  [
    "How we use information",
    "We use information to deliver and secure services, manage accounts and permissions, save learning progress, respond to requests, troubleshoot problems and meet legal obligations. Where required, we seek consent and allow its withdrawal.",
  ],
  [
    "Service providers and sharing",
    "We may share information necessary to operate our services with hosting, authentication, email delivery and AI service providers, including Netlify, Firebase, Google and Resend where applicable. Learning inputs may be processed by AI providers when you use AI features. We may disclose information when legally required or to protect rights and safety. We do not sell Google account data.",
  ],
  [
    "Cookies and storage",
    "Our services may use cookies and browser storage for authentication, security, preferences and continuity between pages. Blocking essential storage may prevent sign-in or other features from working.",
  ],
  [
    "Children and education",
    "Our learning products may be used by children. Users under 18 must use the services with appropriate parent or guardian involvement and consent where required by law. Parents or guardians may contact us about a child’s information. We do not intend to use children’s personal information for targeted advertising.",
  ],
  [
    "Retention and security",
    "We retain information as needed to provide services, resolve disputes and comply with legal obligations. We use security measures appropriate to the information processed, but no online service can guarantee absolute security. Service providers may process information outside India, subject to applicable law.",
  ],
  [
    "Your choices and rights",
    "You may contact us to request access, correction, deletion, withdrawal of consent or grievance resolution, subject to applicable law. You may also revoke Google access through your Google Account settings. Revoking access does not automatically delete your CogverseAI account.",
  ],
  [
    "Changes and contact",
    "We may update this policy and publish the revised version here. For privacy questions, account deletion requests or grievances, contact CogverseAI Tech Private Limited at the email below.",
  ],
];
const termsSections = [
  [
    "Agreement and scope",
    "These terms govern use of the CogverseAI website, VLearn, Academy and central authentication services operated by CogverseAI Tech Private Limited. By using the services, you agree to these terms, subject to applicable law.",
  ],
  [
    "Eligibility and accounts",
    "You must provide accurate account information and protect access to your account. Users under 18 must have appropriate parent or guardian permission and supervision. Do not impersonate others or access accounts without authorization.",
  ],
  [
    "Educational services and AI",
    "Our services support learning and experimentation. AI-generated explanations, assessments and code may contain errors. Verify important information and use appropriate supervision. We do not guarantee academic results or uninterrupted availability.",
  ],
  [
    "Acceptable use",
    "Do not use the services unlawfully, harass others, upload harmful or infringing content, compromise security, bypass access controls or disrupt service operations. Respect other users and their privacy.",
  ],
  [
    "Content and intellectual property",
    "CogverseAI and its licensors retain rights in their software, branding and original materials. You may use the services for their intended purposes. You retain rights in content you submit and grant us permission to process it as needed to provide the requested service. Only submit content you have permission to use.",
  ],
  [
    "Third-party services",
    "Some features rely on third-party services, including Google authentication and YouTube videos. Their applicable terms and privacy policies also apply. Third-party content remains subject to its owners’ rights.",
  ],
  [
    "Paid features",
    "If paid plans are offered, applicable prices, billing periods and cancellation or refund conditions will be presented before purchase. Mandatory consumer rights remain unaffected.",
  ],
  [
    "Suspension and changes",
    "We may restrict access for security, unlawful conduct or material violations of these terms. We may update features or these terms and provide notice where required. You may stop using the services at any time.",
  ],
  [
    "Liability and governing law",
    "To the extent permitted by law, services are provided as available without guarantees of uninterrupted operation or accuracy. Nothing in these terms excludes rights or liabilities that cannot lawfully be excluded. These terms are governed by Indian law, subject to applicable consumer protections and competent courts.",
  ],
  [
    "Contact",
    "For questions or grievances concerning these terms, contact CogverseAI Tech Private Limited at the email below.",
  ],
];
function Legal({ privacy = false }: { privacy?: boolean }) {
  return (
    <>
      <PageHero
        kicker="LEGAL"
        title={privacy ? "Privacy Policy" : "Terms of Service"}
        body="CogverseAI Tech Private Limited"
      />
      <section className="section">
        <article className="container legal-copy">
          <p>Last updated: 30 November 2026</p>
          {(privacy ? privacySections : termsSections).map(
            ([heading, body]) => (
              <section key={heading}>
                <h2>{heading}</h2>
                <p>{body}</p>
              </section>
            ),
          )}
          <p>
            <a href="mailto:contact@cogverseai.com">contact@cogverseai.com</a>
          </p>
          <p>
            <a href={privacy ? "/terms-of-service/" : "/privacy-policy/"}>
              {privacy ? "Terms of Service" : "Privacy Policy"}
            </a>
          </p>
        </article>
      </section>
    </>
  );
}
