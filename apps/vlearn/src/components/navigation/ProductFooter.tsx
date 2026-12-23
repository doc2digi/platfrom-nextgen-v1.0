import type { FC } from 'react';
import { Sparkles } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';

interface ProductFooterProps {
  onOpenBrandAssets: () => void;
  onSelectPersona?: (persona: 'educators' | 'corporate' | 'creators') => void;
}

const exploreLinks = [['Pricing', '/pricing'], ['Examples', '/examples'], ['Why VLearn', '/#learning-signals'], ['Capabilities', '/#capabilities'], ['How it works', '/#how-it-works']] as const;
const workflowLinks = [['Education', '/#workflows'], ['Corporate learning', '/#workflows'], ['Independent creators', '/#workflows']] as const;

export const ProductFooter: FC<ProductFooterProps> = ({ onOpenBrandAssets }) => {
  const { navigate } = useRouter();
  return (
    <footer className="w-full border-t border-black/8 dark:border-white/8 bg-[#FAFAFA] dark:bg-[#0E0E0E] text-[#101010] dark:text-white transition-colors">
      <div className="product-footer__inner max-w-7xl mx-auto px-4 md:px-8 py-12 md:py-16">
        {/* <div className="rounded-3xl bg-[#17130f] text-white px-6 py-8 md:px-10 md:py-10 mb-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6 overflow-hidden relative">
          <div className="absolute -right-20 -top-28 w-72 h-72 rounded-full bg-[#FC7303]/20 blur-3xl" aria-hidden="true" />
          <div className="relative max-w-2xl">
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#ffad68]">Turn watching into learning</span>
            <h3 className="text-2xl md:text-3xl font-extrabold tracking-tight mt-2">Build your first interactive lesson.</h3>
            <p className="text-sm text-white/65 mt-2">Add checkpoints, contextual support, and measurable learning signals to the videos you already use.</p>
          </div>
          <button type="button" onClick={() => navigate('/auth/register')} className="relative shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FC7303] hover:bg-[#e96600] text-white font-bold px-5 py-3 transition-colors cursor-pointer">Start free <ArrowRight size={16} /></button>
        </div> */}

        <div className="product-footer__grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10">
          <div className="product-footer__brand lg:col-span-2">
            <button type="button" onClick={() => navigate('/')} className="flex items-center gap-2.5 cursor-pointer" aria-label="VLearn Studio home"><VLearnLogo size={32} /><span className="font-extrabold text-lg tracking-tight">VLearn Studio</span></button>
            <p className="text-sm text-[#68707c] dark:text-slate-400 leading-relaxed max-w-sm mt-4">A video learning platform for creating guided, interactive lessons with checkpoints, in-context help, and useful learner signals.</p>
          </div>
          <FooterColumn title="Explore" links={exploreLinks} />
          <FooterColumn title="Workflows" links={workflowLinks} />
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider">Company</h4>
            <ul className="space-y-3 text-sm text-[#68707c] dark:text-slate-400 mt-4">
              <li><button type="button" onClick={() => navigate('/security')} className="hover:text-[#FC7303] transition-colors cursor-pointer">Security</button></li>
              <li><button type="button" onClick={() => navigate('/about')} className="hover:text-[#FC7303] transition-colors cursor-pointer">About us</button></li>
              <li><button type="button" onClick={() => navigate('/privacy')} className="hover:text-[#FC7303] transition-colors cursor-pointer">Privacy</button></li>
              <li><button type="button" onClick={() => navigate('/terms')} className="hover:text-[#FC7303] transition-colors cursor-pointer">Terms</button></li>
              <li><button type="button" onClick={onOpenBrandAssets} className="inline-flex items-center gap-1.5 hover:text-[#FC7303] transition-colors cursor-pointer"><Sparkles size={13} /> Brand assets</button></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="product-footer__bottom border-t border-black/8 dark:border-white/8 px-4 md:px-8 py-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between text-xs text-[#68707c] dark:text-slate-400">
          <span>© {new Date().getFullYear()} VLearn Studio. All rights reserved.</span>
          {/* <div className="flex items-center gap-4"><button type="button" onClick={() => navigate('/auth/sign-in')} className="hover:text-[#FC7303] cursor-pointer">Sign in</button><button type="button" onClick={() => navigate('/auth/register')} className="font-semibold text-[#FC7303] cursor-pointer">Create account</button></div> */}
        </div>
      </div>
    </footer>
  );
};

function FooterColumn({ title, links }: { title: string; links: ReadonlyArray<readonly [string, string]> }) {
  return <div><h4 className="text-xs font-bold uppercase tracking-wider">{title}</h4><ul className="space-y-3 text-sm text-[#68707c] dark:text-slate-400 mt-4">{links.map(([label, href]) => <li key={label}><a href={href} className="hover:text-[#FC7303] transition-colors">{label}</a></li>)}</ul></div>;
}
