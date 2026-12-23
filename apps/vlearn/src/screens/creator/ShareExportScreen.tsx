import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { ArrowLeft, PlayCircle } from 'lucide-react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { ProjectPublishingConfig } from '../../../../../packages/domain/src/project/types';
import { PublishPanel } from './components/publishing/PublishPanel';
import { LessonTransfer } from '../../../../../packages/legacy-shared/src/components/LessonTransfer';
import { getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';

export function ShareExportScreen() {
  const { projects, selectedProjectId, updateProject, retryLibrary } = useProjects();
  const { navigate, match } = useRouter();

  const targetProjectId = 'projectId' in match ? match.projectId : selectedProjectId;
  const project = projects.find((item) => item.id === targetProjectId) ?? projects[0];

  if (!project) {
    return (
      <div className="space-y-4 p-8 text-center">
        <p className="text-sm text-[#777C84]">No project selected.</p>
        <LessonTransfer onImported={retryLibrary} />
        <button
          type="button"
          className="rounded-xl bg-[#fc7303] px-4 py-2 text-xs font-bold text-white"
          onClick={() => navigate('/app/projects')}
        >
          Return to Projects
        </button>
      </div>
    );
  }

  const updatePublishing = (config: ProjectPublishingConfig) => {
    updateProject(project.id, (current) => ({
      ...current,
      publishing: config,
      updatedTimestamp: Date.now(),
    }));
  };

  return (
    <section className="publish-page" data-testid="share-export-screen">
      <header className="lesson-create__header">
        <button type="button" onClick={() => navigate(projectRoutes.overview(project.id))} className="lesson-create__back"><ArrowLeft size={15} />Back to project</button>
        <div className="publish-page__heading">
          <div><p className="lesson-create__eyebrow">SHARE YOUR LESSON</p><h1>Publish & export</h1><p>Choose how learners access your lesson, then review and publish.</p></div>
          <button type="button" onClick={() => navigate(projectRoutes.learn(project.id))} className="publish-page__preview"><PlayCircle size={17} />Preview learner view</button>
        </div>
      </header>
      <div className="publish-page__lesson">
        <div className="publish-page__thumbnail"><LessonThumbnail src={getProjectThumbnailUrl(project)} title={project.title} /></div>
        <div><h2>{project.title}</h2><p>{project.interactions.length} activities | Version {project.publishing?.versionLabel || '1.0'}</p></div>
        <span className="publish-page__badge">{project.duration > 0 && project.videoUrl.trim() && project.title.trim() ? 'Ready for review' : 'Setup needed'}</span>
      </div>
      <PublishPanel project={project} onPublishingConfigChange={updatePublishing} />
      <section aria-label="Lesson import and export" className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold">Lesson import & export</h2>
        <p className="mb-4 mt-1 text-sm text-slate-600">Export this editable lesson as a file, or import a lesson file as a new copy. Media stays linked.</p>
        <div className="flex flex-wrap gap-3">
          <LessonTransfer projectId={project.id} />
          <LessonTransfer onImported={retryLibrary} />
        </div>
      </section>
    </section>
  );
}
