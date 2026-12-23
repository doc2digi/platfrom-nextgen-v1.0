import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LifeBuoy, LogOut, Sparkles, User } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getAccountWorkspaceRoutes, isLearnerRole } from '../../../../../packages/domain/src/auth/accountAccess';

export function SidebarProfileMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { displayName, email, photoURL, persona, accountAccess, signOut } = useAuth();
  const { navigate } = useRouter();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess.role);
  const roleLabel = accountAccess.effectiveRole.replaceAll('_', ' ');
  const workspaceLabel = accountAccess.scope === 'organization' ? 'Organization workspace' : accountAccess.scope === 'platform' ? 'Platform workspace' : 'Personal workspace';
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (!profileRef.current?.contains(event.target as Node)) setIsProfileOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsProfileOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
  }, []);
  const handleSignOut = async () => { setIsProfileOpen(false); await signOut(); navigate('/'); };
  return <div className={collapsed ? 'min-w-0' : 'min-w-0 [&_.auth-header__profile-copy]:!flex'}>
          <div className="auth-header__profile-container" ref={profileRef}>
            <button
              type="button"
              className="auth-header__profile-trigger"
              style={collapsed ? { justifyContent: 'center', padding: 4, minHeight: 44 } : undefined}
              title={collapsed ? `${displayName || 'My account'} · ${roleLabel}` : undefined}
              onClick={() => {
                
                setIsProfileOpen((prev) => !prev);
              }}
              aria-expanded={isProfileOpen}
              aria-label="User account menu"
            >
              {photoURL ? (
                <img src={photoURL} alt={displayName} className="auth-header__avatar-img" />
              ) : (
                <div className="auth-header__avatar-initial">
                  {(displayName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              {!collapsed && <span className="auth-header__profile-copy">
                <strong>{displayName || 'My account'}</strong>
                <span className="capitalize">{roleLabel}</span>
              </span>}
              {!collapsed && <ChevronDown
                size={13}
                className={`auth-header__profile-chevron ${isProfileOpen ? 'rotate-180' : ''}`}
              />}
            </button>

            {/* Profile Dropdown Menu */}
            {isProfileOpen && (
              <div className="auth-header__dropdown !bottom-full !top-auto !left-0 !right-auto mb-2 max-h-[calc(100dvh-100px)] overflow-y-auto max-w-[calc(100vw-2rem)]" role="menu">
                <div className="auth-header__dropdown-user">
                  <div className="auth-header__dropdown-identity">
                    {photoURL ? <img src={photoURL} alt="" className="auth-header__dropdown-avatar" /> : <div className="auth-header__dropdown-avatar auth-header__dropdown-avatar--initial">{(displayName || 'U').charAt(0).toUpperCase()}</div>}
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
  </div>;
}
