import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function CreatorTabBar() {
  const { route, navigate } = useRouter();
  const { accountAccess } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess.role);

  const items = [
    { label: 'Home', route: workspaceRoutes.home },
    { label: 'Lessons', route: '/app/projects' as const },
    { label: 'My learning', route: workspaceRoutes.learn },
    { label: 'Create', route: '/app/projects/new/source' as const },
    { label: 'Account', route: '/app/account' as const },
  ];

  return (
    <nav className="bottom-tab-bar" aria-label="Creator navigation">
      {items.map((item) => (
        <button
          key={item.label}
          className={route === item.route || (item.route === workspaceRoutes.learn && route.startsWith(`${item.route}/`)) ? 'is-active' : undefined}
          onClick={() => navigate(item.route)}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
