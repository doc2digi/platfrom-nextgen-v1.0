import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function LearnerTabBar() {
  const { route, navigate, match } = useRouter();
  if (match.kind !== 'learner') return null;
  const projectId = match.projectId;

  const items = [
    { label: 'Learn', route: projectRoutes.learn(projectId) },
    { label: 'Transcript', route: projectRoutes.learnTranscript(projectId) },
    { label: 'Notes', route: projectRoutes.learnNotes(projectId) },
    { label: 'AI', route: projectRoutes.learnAskAi(projectId) },
  ];

  return (
    <nav className="bottom-tab-bar" aria-label="Learner navigation">
      {items.map((item) => (
        <button
          key={item.label}
          className={route === item.route ? 'is-active' : undefined}
          onClick={() => navigate(item.route)}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
