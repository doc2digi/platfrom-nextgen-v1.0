import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { useState } from 'react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { HomeHero } from './components/HomeHero';
import { RecentProjectCard } from './components/RecentProjectCard';
import { TemplateSpotlight } from './components/TemplateSpotlight';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { HomeQuickStart } from './components/HomeQuickStart';
import { MyLearningSection } from './components/MyLearningSection';

export function HomeScreen() {
  const {
    projectSummaries: projects,
    templateSummaries: templates,
    libraryLoading, libraryError, retryLibrary,
    setSelectedProjectId,
    createProjectFromTemplate,
    duplicateProject,
    deleteProject,
  } = useProjects();
  const { navigate } = useRouter();

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const recentProjects = projects.slice(0, 6);
  const recentProject = projects[0];

  const openProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    navigate(projectRoutes.editTimeline(projectId));
  };

  const openPlayAsLearner = (projectId: string) => {
    setSelectedProjectId(projectId);
    navigate(projectRoutes.learn(projectId));
  };

  const openShare = (projectId: string) => {
    setSelectedProjectId(projectId);
    navigate(projectRoutes.share(projectId));
  };

  const handleDuplicate = async (projectId: string) => {
    try {
    const duplicated = await duplicateProject(projectId);
    if (duplicated) {
      showToast(`Duplicated "${duplicated.title}"`);
    }
    } catch { showToast("Unable to duplicate this lesson. Please retry."); }
  };

  const handleRequestDelete = (projectId: string, projectTitle: string) => {
    setDeleteTarget({ id: projectId, title: projectTitle });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    deleteProject(deleteTarget.id);
    showToast(`Deleted "${deleteTarget.title}"`);
    setDeleteTarget(null);
  };

  const handleUseTemplate = async (templateId: string) => {
    try {
    const created = await createProjectFromTemplate(templateId);
    if (created) {
      showToast(`Created project from example lesson "${created.title}"`);
      openProject(created.id);
    }
    } catch { showToast("Unable to use this example lesson. Please retry."); }
  };

  return (
    <section className="creator-home relative" data-testid="home-screen">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-slate-700 text-slate-100 text-xs font-semibold shadow-2xl animate-fadeIn flex items-center gap-2"
          role="status"
          aria-live="polite"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hero Welcome Banner */}
      <HomeHero showCreateButton={projects.length > 0} />

      {libraryError && <p role="alert">{libraryError} <button type="button" onClick={retryLibrary}>Retry</button></p>}
      {/* Zero Projects Quick Start State */}
      {libraryLoading && projects.length === 0 ? <p role="status">Loading your lessons...</p> : projects.length === 0 ? (
        <HomeQuickStart templates={templates} onUseTemplate={handleUseTemplate} />
      ) : (
        <section className="creator-home__grid">
          {recentProject && (
            <article className="creator-home__panel creator-home__panel--recent flex items-center gap-3">
              <div className="h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-800">
                {getProjectThumbnailUrl(recentProject) ? (
                  <LessonThumbnail src={getProjectThumbnailUrl(recentProject)} title={recentProject.title} />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10px] font-bold text-slate-400">
                    Video
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#fc7303]">Continue working</p>
                <p className="truncate text-sm font-bold text-[#101010] dark:text-white">{recentProject.title}</p>
              </div>
              <button
                type="button"
                onClick={() => openProject(recentProject.id)}
                className="shrink-0 rounded-lg bg-[#fc7303] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#e36300]"
              >
                Open
              </button>
            </article>
          )}

          <TemplateSpotlight
            templates={templates}
            onUseTemplate={handleUseTemplate}
          />

          {/* Recent Projects List with 3-Dot Actions */}
          {recentProjects.length > 0 ? (
            <article className="creator-home__panel creator-home__panel--recent">
              <div className="creator-home__section-head">
                <h2>Recent lessons</h2>
                <button
                  className="creator-home__link"
                  type="button"
                  onClick={() => navigate('/app/projects')}
                >
                  View all ({projects.length})
                </button>
              </div>
              <div className="creator-home__recent-grid">
                {recentProjects.map((project) => (
                  <RecentProjectCard
                    key={project.id}
                    project={project}
                    onOpen={openProject}
                    onPlayAsLearner={openPlayAsLearner}
                    onShare={openShare}
                    onDuplicate={handleDuplicate}
                    onRequestDelete={handleRequestDelete}
                    onOpenAIGeneration={(id) => navigate(projectRoutes.editAiSetup(id))}
                  />
                ))}
              </div>
            </article>
          ) : null}
        </section>
      )}

      <MyLearningSection />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        projectTitle={deleteTarget?.title || ''}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}
