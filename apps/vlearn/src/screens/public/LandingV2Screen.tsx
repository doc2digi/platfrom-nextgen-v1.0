import { ArrowRight, BarChart3, BrainCircuit, Check, CirclePlay, Gauge, Layers3, Lightbulb, RefreshCw, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';

const loopSteps = [
  {
    icon: Gauge,
    number: '01',
    title: 'Observe real learning friction',
    description: 'See where learners replay, hesitate, answer incorrectly, or ask for help - down to the exact video moment.',
  },
  {
    icon: BrainCircuit,
    number: '02',
    title: 'Diagnose the missing explanation',
    description: 'Turn signals from a whole cohort into a concept-level map of what is unclear and why it matters.',
  },
  {
    icon: RefreshCw,
    number: '03',
    title: 'Improve the learning layer',
    description: 'Draft targeted recovery moments for your approval, then measure whether they improve mastery.',
  },
];

const frictionSignals = [
  { label: 'Replay loops', value: '42', color: 'bg-[#fd7a32]' },
  { label: 'Wrong answers', value: '31', color: 'bg-[#e5b84b]' },
  { label: 'Tutor questions', value: '18', color: 'bg-[#2a9d8f]' },
];

export function LandingV2Screen() {
  const { navigate } = useRouter();

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f5f3ed] font-sans text-[#16211f]" data-testid="landing-v2-screen">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(circle_at_11%_13%,rgba(42,157,143,0.16),transparent_24rem),radial-gradient(circle_at_88%_9%,rgba(253,122,50,0.14),transparent_26rem)]" />

      <header className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
        <button type="button" onClick={() => navigate('/v2')} className="flex items-center gap-2.5 text-left">
          <VLearnLogo size={31} />
          <span className="text-base font-black tracking-tight sm:text-lg">VLearn</span>
          <span className="hidden rounded-full border border-[#d8d5cb] bg-white/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#68706b] sm:inline">Concept V2</span>
        </button>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden rounded-xl border border-[#d8d5cb] bg-white/70 p-1 sm:flex">
            <button type="button" onClick={() => navigate('/v1')} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#66706c] transition hover:bg-[#efede6]">V1</button>
            <button type="button" className="rounded-lg bg-[#16211f] px-3 py-1.5 text-xs font-bold text-white shadow-sm">V2</button>
          </div>
          <button type="button" onClick={() => navigate('/auth/sign-in')} className="hidden text-xs font-bold text-[#45504c] hover:text-[#16211f] sm:block">Sign in</button>
          <button type="button" onClick={() => navigate('/auth/register')} className="rounded-xl bg-[#fd6e27] px-3.5 py-2 text-xs font-extrabold text-white shadow-[0_10px_24px_rgba(253,110,39,0.22)] transition hover:bg-[#df5b1a] sm:px-4">Start free</button>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1280px] gap-10 px-4 pb-16 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,0.95fr)_minmax(440px,0.9fr)] lg:items-center lg:gap-16 lg:px-8 lg:pb-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#b9d9d2] bg-[#e9f5f1] px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.13em] text-[#16766a]">
              <Sparkles size={13} /> The learning layer for any video
            </span>
            <h1 className="mt-5 text-4xl font-black leading-[0.98] tracking-[-0.055em] text-[#16211f] sm:text-5xl lg:text-7xl">
              Your video should get <span className="text-[#e85f22]">smarter</span> after it is published.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#53605b] sm:text-lg">
              VLearn sits on top of the video tools you already use. It finds where learners get stuck, helps you repair the moment, and shows whether learning improved.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={() => navigate('/auth/register')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#16211f] px-5 text-sm font-extrabold text-white shadow-lg shadow-[#16211f]/15 transition hover:bg-[#273530]">
                Build the learning layer <ArrowRight size={17} />
              </button>
              <button type="button" onClick={() => document.getElementById('loop')?.scrollIntoView({ behavior: 'smooth' })} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#d7d3c8] bg-white/75 px-5 text-sm font-extrabold text-[#34403b] transition hover:border-[#9fc8bf] hover:bg-white">
                <CirclePlay size={17} className="text-[#2a9d8f]" /> See the loop
              </button>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#5c6963]">
              {['Works with links, embeds, and LMS packages', 'Your source video stays where it is', 'Human approval stays in control'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5"><Check size={14} className="text-[#2a9d8f]" strokeWidth={3} />{item}</span>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[560px]">
            <div className="absolute -inset-6 -z-10 rounded-[2.25rem] bg-[#dcece7] blur-2xl" />
            <div className="overflow-hidden rounded-[1.75rem] border border-[#c9d5d0] bg-[#fcfcf8] shadow-[0_28px_70px_rgba(26,51,45,0.15)]">
              <div className="flex items-center justify-between border-b border-[#e4e5df] px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-[#fd7a32]" /><span className="text-xs font-black">Learning friction map</span></div>
                <span className="rounded-full bg-[#e9f5f1] px-2 py-1 text-[10px] font-black text-[#16766a]">LIVE SIGNALS</span>
              </div>
              <div className="p-4 sm:p-5">
                <div className="rounded-2xl bg-[#1c2b28] p-4 text-white sm:p-5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-white/65"><span>Product onboarding video</span><span>08:16 total</span></div>
                  <div className="mt-4 h-24 rounded-xl bg-[linear-gradient(128deg,#173c38_0%,#27665e_46%,#dd7041_120%)] p-3 sm:h-28">
                    <div className="flex h-full items-end gap-1.5">{[18, 28, 22, 38, 33, 48, 84, 44, 27, 20, 18, 13].map((height, index) => <span key={index} className={`flex-1 rounded-t-sm ${index === 6 ? 'bg-[#fd7a32]' : 'bg-white/45'}`} style={{ height: `${height}%` }} />)}</div>
                  </div>
                  <div className="mt-3 flex items-center justify-between"><span className="font-mono text-[11px] text-[#f6c19e]">04:12</span><span className="rounded-md bg-[#fd7a32] px-2 py-1 text-[10px] font-black">FRICTION SPIKE</span></div>
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  {frictionSignals.map((signal) => (
                    <div key={signal.label} className="rounded-xl border border-[#e7e5dd] bg-white p-3">
                      <div className={`h-1.5 w-8 rounded-full ${signal.color}`} />
                      <strong className="mt-3 block text-xl font-black tracking-tight">{signal.value}</strong>
                      <span className="text-[10px] font-bold text-[#727b76]">{signal.label}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#f0c39d] bg-[#fff4e9] p-3.5">
                  <Lightbulb size={18} className="mt-0.5 shrink-0 text-[#e85f22]" />
                  <div><p className="text-xs font-black">Draft a recovery moment?</p><p className="mt-0.5 text-[11px] leading-relaxed text-[#7d6251]">Explain role permissions with a visual hotspot, then re-check understanding.</p></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="loop" className="border-y border-[#dcdad1] bg-[#eeece5] py-16 sm:py-20">
          <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl"><span className="text-xs font-black uppercase tracking-[0.15em] text-[#e85f22]">A feedback loop, not a quiz tool</span><h2 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">Every learner makes the next version better.</h2><p className="mt-3 text-sm leading-relaxed text-[#5a655f] sm:text-base">VLearn turns passive viewing data into clear, reviewable improvements to a single lesson. You publish the video. VLearn improves the layer around it.</p></div>
            <div className="mt-9 grid gap-4 md:grid-cols-3">
              {loopSteps.map((step) => { const Icon = step.icon; return <article key={step.number} className="relative rounded-2xl border border-[#d7d4ca] bg-[#f9f8f3] p-5 shadow-sm"><span className="font-mono text-xs font-bold text-[#e85f22]">{step.number}</span><span className="ml-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#dff0eb] text-[#197d70]"><Icon size={18} /></span><h3 className="mt-5 text-lg font-black tracking-tight">{step.title}</h3><p className="mt-2 text-sm leading-relaxed text-[#65706a]">{step.description}</p></article>; })}
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1280px] gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:px-8 lg:py-24">
          <div><span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.15em] text-[#197d70]"><Layers3 size={15} /> Built as an add-on</span><h2 className="mt-3 text-3xl font-black tracking-[-0.045em] sm:text-4xl">Not another place to host your learning.</h2><p className="mt-4 max-w-lg text-base leading-relaxed text-[#58645e]">Keep your LMS, video host, brand, and workflow. VLearn supplies the intelligence layer where learning actually happens.</p></div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[['Embed anywhere', 'Add the layer to your existing video destination.', Target], ['Stay in control', 'AI drafts changes; your team approves every learner-facing moment.', ShieldCheck], ['Prove improvement', 'Compare learning outcomes before and after each intervention.', BarChart3]].map(([title, description, Icon]) => { const FeatureIcon = Icon as typeof Target; return <article key={title as string} className="rounded-2xl border border-[#d9d7cd] bg-white p-4 sm:p-5"><FeatureIcon size={20} className="text-[#e85f22]" /><h3 className="mt-5 text-sm font-black">{title as string}</h3><p className="mt-2 text-xs leading-relaxed text-[#68736d]">{description as string}</p></article>; })}
          </div>
        </section>

        <section className="mx-4 mb-12 rounded-[1.75rem] bg-[#16211f] px-5 py-10 text-center text-white sm:mx-6 sm:px-10 lg:mx-auto lg:max-w-[1216px] lg:py-14">
          <span className="text-xs font-black uppercase tracking-[0.16em] text-[#78c6b7]">The VLearn thesis</span>
          <h2 className="mx-auto mt-3 max-w-2xl text-3xl font-black tracking-[-0.045em] sm:text-4xl">Do not just prove that people watched. Help them learn better.</h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-white/65 sm:text-base">Explore the concept now. We will define each capability together before it becomes part of the product.</p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row"><button type="button" onClick={() => navigate('/auth/register')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#fd6e27] px-5 text-sm font-extrabold text-white transition hover:bg-[#df5b1a]">Explore VLearn <ArrowRight size={17} /></button><button type="button" onClick={() => navigate('/v1')} className="min-h-12 rounded-xl border border-white/20 px-5 text-sm font-extrabold text-white transition hover:bg-white/10">View V1 landing page</button></div>
        </section>
      </main>
    </div>
  );
}
