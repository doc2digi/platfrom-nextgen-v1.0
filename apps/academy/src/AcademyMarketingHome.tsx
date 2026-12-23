import { useState } from 'react';
import { BookOpen, BrainCircuit, Check, Code2, GraduationCap, Lightbulb, ShieldCheck, Sparkles } from 'lucide-react';
import { useRouter, type NavigableRoute } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';
import './academy-marketing.css';

export function AcademyMarketingHome({ signedIn = false }: { signedIn?: boolean }) {
  const [showQuestions, setShowQuestions] = useState(false);
  const { navigate } = useRouter();
  return <main className="academy-marketing" onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = (event.target as Element).closest('a');
    const path = target?.getAttribute('href');
    if (path?.startsWith('/') && !path.startsWith('//')) { event.preventDefault(); navigate(path as NavigableRoute); }
  }}>
    <section className="academy-marketing-hero">
      <div className="academy-marketing-hero__copy"><p className="academy-eyebrow"><Sparkles size={15} aria-hidden="true"/>AI EDUCATION FOR CURIOUS MINDS</p>
        <h1>Understand AI.<br/><em>Make it your own.</em></h1>
        <p>Move beyond the buzzwords. Build the foundations to explore artificial intelligence, think critically about its possibilities, and turn curiosity into practical skills.</p>
        <div className="academy-marketing-actions"><a className="academy-button" href="/app/courses">Explore courses</a><a className="academy-marketing-secondary" href={signedIn ? '/dashboard' : '/auth/register'}>{signedIn ? 'Open my dashboard' : 'Join Academy'}</a></div>
        <span className="academy-marketing-hero__note">Start with hands-on Python learning. Grow toward a deeper understanding of AI.</span>
      </div>
      <div className="academy-ai-visual" aria-label="Illustration of an AI learning journey">
        <div className="academy-ai-visual__heading"><BrainCircuit size={19} aria-hidden="true"/><span>A little curiosity goes a long way.</span></div>
        <svg viewBox="0 0 500 260" fill="none" aria-hidden="true"><path d="M112 85L250 130L390 65M112 85L125 205L250 130L390 205L390 65M250 130V30" stroke="#B5CCB6" strokeWidth="2" strokeDasharray="5 6"/><circle cx="112" cy="85" r="32" fill="#F8FAF3" stroke="#C9DAC5"/><circle cx="390" cy="65" r="29" fill="#F3EBF8" stroke="#DACBE6"/><circle cx="125" cy="205" r="26" fill="#F7E9CE"/><circle cx="390" cy="205" r="34" fill="#F8FAF3" stroke="#C9DAC5"/><circle cx="250" cy="30" r="13" fill="#BBD1B8"/><circle cx="250" cy="130" r="58" fill="#194F3D"/><text x="250" y="144" textAnchor="middle" fontFamily="Georgia,serif" fontSize="40" fill="#F7FAF2">AI</text><path d="M101 83H123M112 72V94M380 62L386 68L399 55M117 205L123 211L133 198M379 201L386 208L401 193" stroke="#5C7F62" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>
        <div className="academy-ai-visual__cards"><div><Lightbulb size={19}/><strong>Ask better questions</strong><span>Understand the ideas.</span></div><div><Code2 size={19}/><strong>Learn by doing</strong><span>Try. Reflect. Build.</span></div></div>
        <p>Understand the technology. Keep your own judgement.</p>
      </div>
    </section>

    <section className="academy-marketing-perspective" aria-labelledby="ai-perspective"><p className="academy-eyebrow">MORE THAN KNOWING WHICH BUTTON TO PRESS</p><h2 id="ai-perspective">AI literacy starts with <em>understanding.</em></h2><p>Knowing how to use an AI tool is a beginning. Understanding its strengths, questioning its answers, and choosing when to rely on it is the next step.</p>
      <div className="academy-marketing-questions">{[
        ['How does it work?', 'Explore the relationship between data, patterns, and the answers AI produces.'],
        ['When should I trust it?', 'Learn to ask for evidence, notice limitations, and keep people in the decision.'],
        ['What could I create?', 'Connect computational thinking and practical coding to ideas you want to explore.'],
      ].map(([title, text]) => <article key={title}><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>

    <section className="academy-marketing-foundations" aria-labelledby="ai-foundations"><div><p className="academy-eyebrow">BUILD YOUR FOUNDATION TODAY</p><h2 id="ai-foundations">Big ideas.<br/><em>Small, practical steps.</em></h2><p>Python is a useful starting point for exploring the ideas behind AI. Work through guided lessons, predict what code will do, and experiment with examples in Python Lab.</p><ul><li><Check size={17}/>Start with the basics, then explore further</li><li><Check size={17}/>Practise with hands-on activities</li><li><Check size={17}/>Return to your learning as your confidence grows</li></ul><a className="academy-button" href="/app/python-lab">Explore Python Lab</a></div>
      <div className="academy-foundations-preview"><div><span>PYTHON LAB</span><span>AVAILABLE NOW</span></div><pre><code><span># Every discovery starts with a question.</span>{'\n\n'}questions = ["What if?", "Why?", "How?"]{'\n\n'}for question in questions:{'\n    '}print(question)</code></pre><div className="academy-foundations-preview__output">What if?<br/>Why?<br/>How?</div><a href="/app/courses">Browse the course catalogue</a></div>
    </section>

    <section className="academy-marketing-exercise" aria-labelledby="ai-exercise"><div><p className="academy-eyebrow">A MOMENT TO THINK</p><h2 id="ai-exercise">A confident answer.<br/>A thoughtful pause.</h2><p>Imagine an AI tool offers a convincing answer without explaining where it came from. Before you use it, what would you ask?</p><button type="button" aria-expanded={showQuestions} aria-controls="academy-ai-checklist" onClick={() => setShowQuestions(value => !value)}>{showQuestions ? 'Hide the questions' : 'Explore the questions'}</button></div><div className="academy-ai-checklist" id="academy-ai-checklist">{showQuestions ? <><ShieldCheck size={27} aria-hidden="true"/><h3>Keep curiosity in the conversation.</h3><ul><li>What evidence supports this answer?</li><li>Can I check it against another reliable source?</li><li>What context or perspective could be missing?</li></ul></> : <><BrainCircuit size={32} aria-hidden="true"/><blockquote>“It sounds right.<br/>How can I check?”</blockquote><p>Critical thinking belongs alongside every new tool.</p></>}</div></section>

    <section className="academy-marketing-next" aria-labelledby="academy-next"><div><p className="academy-eyebrow">OUR AI EDUCATION DIRECTION</p><h2 id="academy-next">A foundation to grow from.</h2><p>We’re shaping learning around AI foundations, prompting and generative AI, and building with AI. These dedicated AI courses are coming soon; explore the catalogue to see what you can learn today.</p></div><a className="academy-marketing-secondary" href="/app/courses">View courses and planned topics</a></section>
    <section className="academy-marketing-audiences" aria-label="Find your starting point"><article><GraduationCap size={25} aria-hidden="true"/><h2>Here to learn?</h2><p>Choose Learner when you set up your account. Explore courses, practise in the labs, and find your next step.</p><a href={signedIn ? '/dashboard' : '/auth/register'}>{signedIn ? 'Go to your dashboard' : 'Start as a learner'}</a></article><article><BookOpen size={25} aria-hidden="true"/><h2>Here to teach?</h2><p>Choose Teacher during setup to create courses and learning activities with Academy Studio.</p><a href="/app/studio">Discover Academy Studio</a></article></section>
  </main>;
}
