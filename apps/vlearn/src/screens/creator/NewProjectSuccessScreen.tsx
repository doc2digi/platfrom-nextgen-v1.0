import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function NewProjectSuccessScreen() {
  const { finalizeDraft } = useProjects();
  const { navigate } = useRouter();

  return (
    <AppScreen eyebrow="Success" title="Your project is ready." description="Start editing your interactive video or preview the learner experience." testId="new-project-success-screen">
      <div className="panel stack">
        <button
          className="primary-btn"
          type="button"
          onClick={() => {
            const project = finalizeDraft();
            navigate(projectRoutes.editTimeline(project.id));
          }}
        >
          Open editor
        </button>
        <button
          className="secondary-btn"
          type="button"
          onClick={() => {
            const project = finalizeDraft();
            navigate(projectRoutes.learn(project.id));
          }}
        >
          Preview as learner
        </button>
      </div>
    </AppScreen>
  );
}
