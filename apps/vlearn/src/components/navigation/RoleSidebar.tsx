import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Menu, X } from 'lucide-react';
import { SidebarProfileMenu } from './SidebarProfileMenu';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getGroupedWorkspaceNavigationItems, getWorkspaceNavigationSection } from './navigationItems';
import {PlatformNavigation} from './PlatformNavigation';

function Brand() {
  return <span className="flex items-center gap-2 whitespace-nowrap" aria-label="VLearn Studio"><VLearnLogo size={28} /><span className="text-xl font-bold tracking-tight text-[#171717]">VLearn<span className="ml-1 text-[10px] font-medium tracking-normal text-neutral-500">Studio</span></span></span>;
}

export function RoleSidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [touchScrolling, setTouchScrolling] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const { accountAccess } = useAuth();
  const { route, navigate } = useRouter();
  const navigationItems = getGroupedWorkspaceNavigationItems(accountAccess);
  const compact = collapsed && !mobileOpen;

  useEffect(() => { setMobileOpen(false); }, [route]);
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previousFocus = document.activeElement as HTMLElement | null;
    sidebarRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileOpen(false); }
      if (event.key !== 'Tab') return;
      const buttons = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]') || []).filter(element => !element.hasAttribute('disabled') && element.getClientRects().length > 0);
      const first = buttons[0]; const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const media = window.matchMedia?.('(min-width: 1024px)');
    const resized = () => { if (media?.matches) setMobileOpen(false); };
    media?.addEventListener('change', resized);
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', keydown);
      media?.removeEventListener('change', resized);
      (previousFocus || toggleRef.current)?.focus();
    };
  }, [mobileOpen]);


  return <>
    <header className="flex h-16 w-full items-center gap-3 border-b border-neutral-200 bg-white px-3 lg:hidden">
      <button ref={toggleRef} type="button" aria-label="Toggle navigation menu" aria-controls="workspace-navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-900 hover:bg-neutral-100"><Menu size={22} /></button>
      <Brand />
    </header>
    {mobileOpen && <button type="button" tabIndex={-1} aria-label="Close navigation backdrop" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
    <aside ref={sidebarRef} id="workspace-navigation" role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen ? true : undefined} aria-label="Workspace navigation" className={`shrink-0 border-r border-neutral-200 bg-white transition-[width] duration-200 ${mobileOpen ? 'fixed inset-y-0 left-0 z-50 block w-[260px] max-w-[calc(100vw-32px)] shadow-xl' : `hidden lg:block ${compact ? 'w-[72px]' : 'w-60'}`}`}>
      <div className="sticky top-0 flex h-dvh min-h-0 flex-col px-2 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className={`flex h-16 shrink-0 items-center gap-3 ${compact ? 'justify-center' : 'px-1'}`}>
          <button type="button" onClick={() => mobileOpen ? setMobileOpen(false) : setCollapsed(value => !value)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-900 hover:bg-neutral-100" aria-label={mobileOpen ? 'Close navigation' : compact ? 'Show navigation menu' : 'Hide navigation menu'}>{mobileOpen ? <X size={22} /> : <Menu size={22} />}</button>
          {!compact && <Brand />}
        </div>
        <nav aria-label="Workspace pages" data-touch-scrolling={touchScrolling || undefined} onTouchStart={() => setTouchScrolling(true)} onTouchEnd={() => setTouchScrolling(false)} onTouchCancel={() => setTouchScrolling(false)} className="workspace-navigation-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain py-1">
          {accountAccess.scope==='platform'?<PlatformNavigation accountAccess={accountAccess} route={route} compact={compact} onExpand={()=>setCollapsed(false)} onNavigate={target=>{navigate(target as never);setMobileOpen(false);}}/>:navigationItems.map(({ label, route: target, icon: Icon, matchPrefix }, index) => {
            const active = route === target || (target !== '/admin/platform' && target !== '/app/account' && target !== '/app/org/admin' && route.startsWith(`${matchPrefix || target}/`));
            return <div key={label}>
              {getWorkspaceNavigationSection(navigationItems[index]) && (index === 0 || getWorkspaceNavigationSection(navigationItems[index - 1]) !== getWorkspaceNavigationSection(navigationItems[index])) && <div className="my-3 border-t border-neutral-200 pt-3">{!compact && <p className="!m-0 flex items-center gap-2 px-3 pb-1 text-sm font-semibold text-neutral-900">{getWorkspaceNavigationSection(navigationItems[index])} <ChevronRight size={16} /></p>}</div>}
              <button type="button" title={compact ? label : undefined} aria-label={compact ? label : undefined} aria-current={active ? 'page' : undefined} onClick={() => { navigate(target as never); setMobileOpen(false); }} className={`flex min-h-10 w-full items-center rounded-lg text-left text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-orange-500 ${compact ? 'justify-center px-2' : 'gap-5 px-3'} ${active ? 'bg-neutral-100 font-medium text-neutral-950' : 'font-normal text-neutral-900 hover:bg-neutral-100'}`}><Icon size={21} strokeWidth={1.75} className="shrink-0" />{!compact && <span className="truncate">{label}</span>}</button>
            </div>;
          })}
        </nav>
        <div className="mt-3 shrink-0 border-t border-neutral-200 pt-3 [&_.auth-header__profile-trigger]:!w-full [&_.auth-header__profile-trigger]:min-w-0 [&_.auth-header__profile-copy]:min-w-0"><SidebarProfileMenu collapsed={compact} /></div>
      </div>
    </aside>
  </>;
}
