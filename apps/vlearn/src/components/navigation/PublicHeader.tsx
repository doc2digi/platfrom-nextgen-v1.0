import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ChevronRight, Menu, X } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';

const publicLinks = [
  { label: 'Why VLearn', href: '/#learning-signals' },
  { label: 'Workflows', href: '/#workflows' },
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Examples', href: '/examples', match: '/examples' },
  { label: 'Lesson library', href: '/lesson-library', match: '/lesson-library' },
  { label: 'Pricing', href: '/pricing', match: '/pricing' },
];

export function PublicHeader() {
  const { route, navigate } = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setMobileMenuOpen(false); }, [route]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    drawerRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileMenuOpen(false); }
      if (event.key !== 'Tab') return;
      const items = Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('button, a[href]') || []);
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const media = window.matchMedia('(min-width: 761px)');
    const onResize = () => { if (media.matches) setMobileMenuOpen(false); };
    media.addEventListener('change', onResize);
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      media.removeEventListener('change', onResize);
      toggleRef.current?.focus();
    };
  }, [mobileMenuOpen]);
  const pathname = typeof window === 'undefined' ? '/' : window.location.pathname;

  return (
    <header className="landing-screen__header">
      <div className="landing-screen__header-inner">
        <button type="button" className="landing-screen__brand" onClick={() => navigate('/')} aria-label="VLearn Studio home">
          <VLearnLogo size={30} />
          <span>VLearn Studio</span>
        </button>

        <nav className="landing-screen__nav" aria-label="Primary navigation">
          {publicLinks.map((link) => (
            <a key={link.label} href={link.href} aria-current={link.match && pathname.startsWith(link.match) ? 'page' : undefined}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="landing-screen__header-actions">
          <button type="button" className="landing-screen__text-action" onClick={() => navigate('/auth/sign-in')}>Sign in</button>
          <button type="button" className="landing-screen__button landing-screen__button--primary landing-screen__button--header" onClick={() => navigate('/auth/register')}>
            Start free <ArrowRight size={15} aria-hidden="true" />
          </button>
          <button type="button" ref={toggleRef} aria-controls="public-mobile-navigation" className="landing-screen__mobile-menu-button" aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((open) => !open)}>
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && createPortal(
        <div className="public-drawer-overlay">
          <button type="button" className="public-drawer-backdrop" tabIndex={-1} aria-label="Close navigation backdrop" onClick={() => setMobileMenuOpen(false)} />
          <div ref={drawerRef} id="public-mobile-navigation" className="public-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="public-drawer-header">
              <span className="public-drawer-brand"><VLearnLogo size={30} />VLearn Studio</span>
              <button type="button" className="public-drawer-close" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)}><X size={22} /></button>
            </div>
            <nav className="public-drawer-links" aria-label="Mobile navigation">
              {publicLinks.map(link => (
                <a key={link.label} href={link.href} onClick={() => setMobileMenuOpen(false)} aria-current={link.match && pathname.startsWith(link.match) ? 'page' : undefined}>
                  <span>{link.label}</span><ChevronRight size={18} aria-hidden="true" />
                </a>
              ))}
            </nav>
            <div className="public-drawer-actions">
              <p>Ready to start learning?</p>
              <button type="button" className="public-drawer-start" onClick={() => { setMobileMenuOpen(false); navigate('/auth/register'); }}>Start free <ArrowRight size={17} aria-hidden="true" /></button>
              <button type="button" className="public-drawer-signin" onClick={() => { setMobileMenuOpen(false); navigate('/auth/sign-in'); }}>Sign in</button>
            </div>
          </div>
        </div>, document.body
      )}
    </header>
  );
}
