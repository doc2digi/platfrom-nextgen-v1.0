import { useEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Building2, ChevronRight, CreditCard, FlaskConical, LifeBuoy, LayoutDashboard, Monitor, Menu, LoaderCircle, LogOut, Settings, ShieldCheck, Sparkles, X } from 'lucide-react';
import { BrandLink } from '@cogverse/ui/brand';
import { useRouter, type NavigableRoute } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { AccountAccess } from '../../../packages/domain/src/auth/accountAccess';
const roleLabel = (role: string) => role.split('_').map(word => word === 'creator' ? 'Teacher' : word[0].toUpperCase() + word.slice(1)).join(' ');

type Item = { label: string; href: string; icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>; current?: boolean };

function itemsFor(route: string, signedIn: boolean, access: AccountAccess): Item[] {
  const items: Item[] = [
    { label: signedIn ? 'Dashboard' : 'Home', href: signedIn ? '/dashboard' : '/', icon: signedIn ? LayoutDashboard : BookOpen },
    { label: 'Courses', href: '/app/courses', icon: BookOpen },
    { label: 'AI Engineering Labs', href: '/app/ai-labs', icon: FlaskConical },
    { label: 'Python Lab', href: '/app/python-lab', icon: FlaskConical },
    ...(!signedIn || access.permissions.canCreateLessons ? [{ label: 'Academy Studio', href: '/app/studio', icon: Sparkles }, { label: 'Interactive Studio', href: '/app/interactive-studio', icon: Monitor }, { label: 'Learning Capsules', href: '/app/learning-capsules', icon: BookOpen }] : []),
  ];
  if (signedIn && access.permissions.canManageBilling) items.push({ label: 'Billing', href: '/app/account/billing', icon: CreditCard });
  if (signedIn && access.permissions.canManagePlatform) items.push({ label: 'Platform admin', href: '/admin/platform', icon: ShieldCheck });
  if (signedIn && access.role.startsWith('individual_')) items.push({ label: 'Create organization', href: '/app/org/onboard', icon: Building2 });
  if (signedIn && access.permissions.canManageOrganization && access.scope === 'organization') items.push({ label: 'Organization admin', href: '/app/org/admin', icon: Building2 });
  if (signedIn && ['platform_support', 'organization_support'].includes(access.role)) items.push({ label: 'Support', href: access.scope === 'organization' ? '/app/org/support' : '/app/support', icon: LifeBuoy });
  if (signedIn) items.push({ label: 'Account settings', href: 'https://auth.cogverseai.com/account?product=academy', icon: Settings });
  return items.map(item => ({ ...item, current: item.href === '/' ? route === '/' : route === item.href || route.startsWith(item.href + '/') }));
}

function Links({ items, close }: { items: Item[]; close?: () => void }) {
  const { navigate } = useRouter();
  return <nav aria-label="Academy navigation" className="academy-navigation__links">
    {items.map(item => <a key={item.href} href={item.href} aria-label={item.label} title={item.label} aria-current={item.current ? 'page' : undefined} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      close?.();
      if (item.href.startsWith('/')) { event.preventDefault(); navigate(item.href as NavigableRoute); }
    }}>
      <item.icon size={18} aria-hidden={true}/><span>{item.label}</span><ChevronRight className="academy-navigation__chevron" size={16} aria-hidden={true}/>
    </a>)}
  </nav>;
}

function PublicGroups({ items }: { items: Item[] }) {
  const root = useRef<HTMLDivElement>(null);
  const close = () => root.current?.querySelectorAll('details[open]').forEach(item => item.removeAttribute('open'));
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { const open = root.current?.querySelector('details[open]'); close(); open?.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  const groups = [
    { label: 'Learn', paths: ['/', '/dashboard', '/app/courses'] },
    { label: 'Practice', paths: ['/app/ai-labs', '/app/python-lab'] },
    { label: 'Create', paths: ['/app/studio', '/app/interactive-studio', '/app/learning-capsules'] },
  ];
  return <div ref={root} className="academy-navigation__groups">
    {groups.filter(group => items.some(item => group.paths.includes(item.href))).map(group => <details key={group.label} onToggle={event => {
      if (event.currentTarget.open) root.current?.querySelectorAll('details[open]').forEach(item => { if (item !== event.currentTarget) item.removeAttribute('open'); });
    }}><summary>{group.label}<ChevronRight size={14} aria-hidden="true"/></summary><Links items={items.filter(item => group.paths.includes(item.href))} close={close}/></details>)}
  </div>;
}

function DrawerLinks({ items, close }: { items: Item[]; close: () => void }) {
  const groups = [
    { label: 'Learn', paths: ['/', '/dashboard', '/app/courses', '/app/ai-labs', '/app/python-lab'] },
    { label: 'Practice & create', paths: ['/app/studio', '/app/interactive-studio', '/app/learning-capsules'] },
  ];
  const used = groups.flatMap(group => group.paths);
  const sections = [...groups.map(group => ({ label: group.label, items: items.filter(item => group.paths.includes(item.href)) })),
    { label: 'Account & administration', items: items.filter(item => !used.includes(item.href)) }];
  return <div className="academy-navigation__sections">{sections.filter(section => section.items.length).map(section => <section key={section.label}>
    <h2>{section.label}</h2><Links items={section.items} close={close}/>
  </section>)}</div>;
}

export function AcademyNavigation({ route, signedIn, workspace, access, busy, onAuth }: {
  route: string; signedIn: boolean; workspace: boolean; access: AccountAccess; busy: boolean; onAuth: () => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const items = itemsFor(route, signedIn, access);
  useEffect(() => setMobileOpen(false), [route, workspace]);
  useEffect(() => { setCollapsed(true); setMobileOpen(false); }, [signedIn, workspace]);
  useEffect(() => {
    if (!mobileOpen) return;
    const overflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const root = document.getElementById('root');
    const wasInert = root?.inert ?? false;
    if (root) root.inert = true;
    drawerRef.current?.querySelector<HTMLElement>('button, a')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileOpen(false); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('button, a[href]') || []).filter(control => !control.hasAttribute('disabled'));
      const first = controls[0]; const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const media = window.matchMedia('(min-width: 1024px)');
    const resize = () => { if (media.matches) setMobileOpen(false); };
    document.addEventListener('keydown', keydown);
    media.addEventListener('change', resize);
    return () => {
      document.body.style.overflow = overflow;
      if (root) root.inert = wasInert;
      document.removeEventListener('keydown', keydown);
      media.removeEventListener('change', resize);
      (previousFocus || toggleRef.current)?.focus();
    };
  }, [mobileOpen]);

  const authLabel = busy ? 'Signing out…' : 'Sign out';
  const signingStatus = busy && <div className="academy-navigation__signing" role="status">
    <LoaderCircle className="academy-loading-icon" size={16} aria-hidden="true"/>
    <span>Signing…</span>
  </div>;
  const account = signedIn && <div className="academy-navigation__account"><span>{workspace ? 'Academy role' : 'Your account'}</span>{workspace && <strong>{roleLabel(access.role)}</strong>}<button className="academy-navigation__auth" aria-label={authLabel} title={authLabel} disabled={busy} onClick={onAuth}><LogOut className="academy-navigation__signout-icon" size={18} aria-hidden="true"/><span>{authLabel}</span></button></div>;
  return <>
    <header data-collapsed={workspace && collapsed} className={`academy-header ${workspace ? 'academy-header--workspace' : 'academy-header--public'}`}>
      <div className="academy-navigation__brand-row">{workspace && <button type="button" className="academy-navigation__desktop-toggle" aria-label={collapsed ? "Show navigation menu" : "Hide navigation menu"} aria-expanded={!collapsed} aria-controls="academy-desktop-navigation" onClick={() => setCollapsed(value => !value)}><Menu size={21}/></button>}<button ref={toggleRef} type="button" className="academy-navigation__menu" aria-label="Open navigation menu" aria-expanded={mobileOpen} aria-controls="academy-mobile-navigation" onClick={() => setMobileOpen(true)}><Menu size={22}/></button><BrandLink product="Academy"/></div>
      <div id="academy-desktop-navigation" className="academy-navigation__desktop-links">{workspace ? <Links items={items}/> : <PublicGroups items={items}/>}</div>
      {busy && signedIn && <LoaderCircle className="academy-loading-icon academy-navigation__busy" size={18} role="status" aria-label="Loading"/>}
      {signedIn ? account : signingStatus || <button className="academy-button academy-navigation__desktop-auth" onClick={onAuth}>Sign in</button>}
    </header>
    {mobileOpen && createPortal(<div className="academy-navigation__overlay"><button type="button" tabIndex={-1} className="academy-navigation__backdrop" aria-label="Close navigation backdrop" onClick={() => setMobileOpen(false)}/><aside ref={drawerRef} id="academy-mobile-navigation" className="academy-navigation__drawer" role="dialog" aria-modal="true" aria-label="Academy navigation menu"><div className="academy-navigation__drawer-head"><BrandLink product="Academy"/><button type="button" aria-label="Close navigation menu" onClick={() => setMobileOpen(false)}><X size={22}/></button></div><DrawerLinks items={items} close={() => setMobileOpen(false)}/>{signedIn ? account : <div className="academy-navigation__mobile-action">{signingStatus || <><p>Ready to continue learning?</p><button className="academy-button" onClick={() => { setMobileOpen(false); onAuth(); }}>Sign in</button></>}</div>}</aside></div>, document.body)}
  </>;
}
