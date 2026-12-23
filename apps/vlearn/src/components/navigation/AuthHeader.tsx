import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LogOut, Menu, ShieldCheck, Sparkles, User, X, LifeBuoy } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { isLearnerRole } from '../../../../../packages/domain/src/auth/accountAccess';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { OrganizationService } from '../../../../../packages/infrastructure/src/client/organizationService';

import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { getGroupedWorkspaceNavigationItems, getWorkspaceNavigationSection } from './navigationItems';
import {PlatformNavigation} from './PlatformNavigation';

export function AuthHeader() {
  const { displayName, email, photoURL, persona, isSuperAdmin, accountAccess, signOut } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);
  const { route, navigate } = useRouter();
  const [organizationName, setOrganizationName] = useState<string | null>(null);
  const [organizationLoading, setOrganizationLoading] = useState(false);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

  // Primary Navigation Items
  const canCreate = accountAccess.permissions.canCreateLessons;
  const isPlatformAdmin = accountAccess.scope === 'platform';
  const roleLabel = accountAccess.effectiveRole.replaceAll('_', ' ');
  const workspaceLabel = accountAccess.scope === 'organization'
    ? organizationLoading ? 'Loading workspace…' : organizationName || 'Organization workspace'
    : accountAccess.scope === 'platform' ? 'Platform workspace' : 'Personal workspace';
  const homeRoute = workspaceRoutes.home;
  const pageContext = route.includes('/edit/') ? (isPlatformAdmin ? 'My lessons' : accountAccess.scope === 'organization' ? 'Lessons' : 'Lesson projects')
    : route.startsWith('/admin/platform/users') ? 'Users & invitations'
      : route.startsWith('/admin/platform/organizations') ? 'Organizations'
        : route.startsWith('/admin/platform/lessons') ? 'Published Lessons'
          : route.startsWith('/admin/platform/activity') ? 'Learner Activity'
            : route.startsWith('/admin/platform/templates') ? 'Example lessons'
              : route.startsWith('/admin/platform/audit') ? 'Audit Log'
    : route === workspaceRoutes.activity ? 'My learning activity'
    : route === '/app/python-lab' ? 'Python Learning Lab'
    : route === '/app/mastery' ? 'Video Lesson Mastery'
    : route === workspaceRoutes.library ? 'Video lesson library'
    : route === workspaceRoutes.learn ? (accountAccess?.role.endsWith('_learner') ? 'My video lessons' : 'My learning')
    : route.includes('/projects') ? 'Lessons'
            : route.startsWith('/admin/platform/payments/settings') ? 'Payment credentials'
            : route.startsWith('/admin/platform/payments/test') ? 'Test payment'
            : route.startsWith('/admin/platform/billing') ? 'Billing & Entitlements'
            : route.startsWith('/admin/platform/analytics') ? 'Analytics'
            : route.startsWith('/admin/platform/assessments') ? 'Assessment reporting'
              : route.includes('/analytics') ? 'Analytics'
        : route.includes('/support') ? 'Support'
          : route.includes('/account') ? 'Account settings'
            : 'Workspace overview';
  useEffect(() => {
    let cancelled = false;
    if (accountAccess.scope !== 'organization' || !accountAccess.orgId) {
      setOrganizationName(null);
      setOrganizationLoading(false);
      return () => { cancelled = true; };
    }

    setOrganizationLoading(true);
    void OrganizationService.getCurrentOrganization()
      .then((organization) => {
        if (!cancelled) setOrganizationName(organization?.name || organization?.branding?.orgName || null);
      })
      .catch(() => {
        if (!cancelled) setOrganizationName(null);
      })
      .finally(() => {
        if (!cancelled) setOrganizationLoading(false);
      });

    return () => { cancelled = true; };
  }, [accountAccess.orgId, accountAccess.scope]);

  const navItems = getGroupedWorkspaceNavigationItems(accountAccess);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement;
        if (!target.closest('.auth-header__burger')) {
          setIsMobileMenuOpen(false);
        }
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsProfileOpen(false);
        setIsMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleSignOut = async () => {
    setIsProfileOpen(false);
    setIsMobileMenuOpen(false);
    await signOut();
    navigate('/');
  };

  const isItemActive = (item: (typeof navItems)[0]) => {
    if (item.route === '/app/projects' && route.includes('/editor/')) {
      return false;
    }
    if (route === item.route) return true;
    if (item.matchPrefix && route.startsWith(`${item.matchPrefix}/`)) return true;
    return false;
  };

  return (
    <header className="auth-header" data-testid="auth-header">
      <div className="auth-header__inner">
        {/* Mobile navigation stays on the left so it is easy to reach with one hand. */}
        <button
          type="button"
          className="auth-header__burger"
          onClick={() => {
            setIsProfileOpen(false);
            setIsMobileMenuOpen((prev) => !prev);
          }}
          aria-label="Toggle navigation menu"
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>

        {/* ZONE 1: BRAND TITLE */}
        <div className="auth-header__brand-zone">
          <button
            type="button"
            className="auth-header__brand"
            onClick={() => navigate(homeRoute as never)}
            aria-label="Go to workspace home"
          >
            <span className="auth-header__brand-logo"><VLearnLogo size={30} /></span>
            <span className="auth-header__brand-copy">
              <span className="auth-header__brand-title">VLearn</span>
              <span className="auth-header__brand-subtitle">Studio</span>
            </span>
            {accountAccess.scope === 'organization' && (
              <span className="auth-header__workspace-context">
                {organizationLoading ? 'Loading workspace…' : organizationName || 'Organization workspace'}
              </span>
            )}
          </button>
          {accountAccess.scope !== 'organization' && (
            <span className="auth-header__workspace-context" title={workspaceLabel}>
              {accountAccess.scope === 'platform' ? <ShieldCheck size={13} /> : <User size={13} />}
              <span>{workspaceLabel}</span>
            </span>
          )}
        </div>

        <div className="auth-header__page-context" aria-label="Current page">
          <span>Workspace</span>
          <strong>{pageContext}</strong>
        </div>

        {/* Actions & single unified user menu */}
        <div className="auth-header__actions-zone">
          {/* Single Unified User Profile Menu */}
          <div className="auth-header__profile-container" ref={profileRef}>
            <button
              type="button"
              className="auth-header__profile-trigger"
              onClick={() => {
                setIsMobileMenuOpen(false);
                setIsProfileOpen((prev) => !prev);
              }}
              aria-expanded={isProfileOpen}
              aria-label="User account menu"
            >
              {photoURL ? (
                <img src={photoURL} alt={displayName} className="auth-header__avatar-img" />
              ) : (
                <div className="auth-header__avatar-initial">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="auth-header__profile-copy">
                <strong>{displayName || 'My account'}</strong>
                <span className="capitalize">{roleLabel}</span>
              </span>
              <ChevronDown
                size={13}
                className={`auth-header__profile-chevron ${isProfileOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {/* Profile Dropdown Menu */}
            {isProfileOpen && (
              <div className="auth-header__dropdown" role="menu">
                <div className="auth-header__dropdown-user">
                  <div className="auth-header__dropdown-identity">
                    {photoURL ? <img src={photoURL} alt="" className="auth-header__dropdown-avatar" /> : <div className="auth-header__dropdown-avatar auth-header__dropdown-avatar--initial">{displayName.charAt(0).toUpperCase()}</div>}
                    <div className="min-w-0">
                      <strong className="auth-header__dropdown-name truncate">{displayName}</strong>
                      <span className="auth-header__dropdown-email truncate">{email || 'Creator Account'}</span>
                    </div>
                  </div>
                  <div className="auth-header__dropdown-role">
                    <Check size={11} className="shrink-0" />
                    <span className="capitalize">{isLearnerRole(accountAccess.role) ? 'Learner' : persona} · {workspaceLabel}</span>
                  </div>
                </div>

                <div className="auth-header__dropdown-divider" />

                <div className="auth-header__dropdown-links">
                  <button
                    type="button"
                    className="auth-header__dropdown-item"
                    onClick={() => {
                      setIsProfileOpen(false);
                      navigate(workspaceRoutes.support);
                    }}
                  >
                    <LifeBuoy size={15} />
                    <span>Help & Support Desk</span>
                  </button>

                  <button
                    type="button"
                    className="auth-header__dropdown-item"
                    onClick={() => {
                      setIsProfileOpen(false);
                      navigate('/app/account');
                    }}
                  >
                    <User size={15} />
                    <span>My Profile</span>
                  </button>

                  {accountAccess.permissions.canManageBilling && (
                    <button
                      type="button"
                      className="auth-header__dropdown-item"
                      onClick={() => {
                        setIsProfileOpen(false);
                        navigate('/app/account/billing');
                      }}
                    >
                      <Sparkles size={15} />
                      <span>Credits & Billing</span>
                    </button>
                  )}

                </div>

                <div className="auth-header__dropdown-divider" />

                <button
                  type="button"
                  className="auth-header__dropdown-item auth-header__dropdown-item--danger"
                  onClick={handleSignOut}
                >
                  <LogOut size={15} />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>

        </div>
      </div>

      {isPlatformAdmin && isMobileMenuOpen && (
        <>
          <button type="button" className="auth-header__mobile-backdrop" aria-label="Close platform navigation" onClick={() => setIsMobileMenuOpen(false)} />
          <div className="auth-header__mobile-drawer" ref={mobileMenuRef}>
            <div className="auth-header__mobile-context"><span>{workspaceLabel}</span><strong className="capitalize">{roleLabel}</strong></div>
            <p className="auth-header__mobile-group-label">Platform administration</p>
            <nav className="auth-header__mobile-nav" aria-label="Platform administration navigation">
              <PlatformNavigation accountAccess={accountAccess} route={route} onNavigate={target=>{setIsMobileMenuOpen(false);navigate(target as never);}}/>
            </nav>
          </div>
        </>
      )}

      {!isPlatformAdmin && isMobileMenuOpen && (
        <>
          <button
            type="button"
            className="auth-header__mobile-backdrop"
            aria-label="Close navigation menu"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="auth-header__mobile-drawer" ref={mobileMenuRef}>
            <div className="auth-header__mobile-context"><span>{workspaceLabel}</span><strong className="capitalize">{roleLabel}</strong></div>
            <nav className="auth-header__mobile-nav">
            <div className="auth-header__mobile-group">
                <p className="auth-header__mobile-group-label">Workspace navigation</p>
                {navItems.map((item, index) => {
                const active = route === item.route || (item.route !== '/admin/platform' && item.route !== '/app/account' && route.startsWith(`${item.matchPrefix || item.route}/`));
                  const Icon = item.icon;
                  return (
                    <div key={`mobile-${item.label}`}>
                    {getWorkspaceNavigationSection(item) && (index === 0 || getWorkspaceNavigationSection(navItems[index - 1]) !== getWorkspaceNavigationSection(item)) && <p className="auth-header__mobile-group-label">{getWorkspaceNavigationSection(item)}</p>}
                    <button
                      type="button"
                      className={`auth-header__mobile-link ${active ? 'auth-header__mobile-link--active' : ''}`}
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        navigate(item.route as never);
                      }}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </button>
                    </div>
                  );
                })}
              </div>

            <div className="auth-header__dropdown-divider" />

            <p className="auth-header__mobile-group-label">Account & support</p>

            {isSuperAdmin && (
              <button
                type="button"
                className="auth-header__mobile-link text-indigo-400 font-bold"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  navigate('/admin/platform');
                }}
              >
                <ShieldCheck size={16} className="text-indigo-400" />
                <span>Platform Admin</span>
              </button>
            )}

            <button
              type="button"
              className="auth-header__mobile-link"
              onClick={() => {
                setIsMobileMenuOpen(false);
                navigate(workspaceRoutes.support);
              }}
            >
              <LifeBuoy size={16} />
              <span>Help & Support Desk</span>
            </button>

            <button
              type="button"
              className="auth-header__mobile-link"
              onClick={() => {
                setIsMobileMenuOpen(false);
                navigate('/app/account');
              }}
            >
              <User size={16} />
              <span>Profile & Account</span>
            </button>

            <button
              type="button"
              className="auth-header__mobile-link auth-header__mobile-link--danger"
              onClick={handleSignOut}
            >
              <LogOut size={16} />
              <span>Sign Out</span>
            </button>
            </nav>
          </div>
        </>
      )}
    </header>
  );
}
