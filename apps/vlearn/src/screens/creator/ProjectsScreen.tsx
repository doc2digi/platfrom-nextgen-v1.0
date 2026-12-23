import { LessonFolderSelect } from '../../../../../packages/legacy-shared/src/components/LessonFolderSelect';
import { interactionCount } from '../../../../../packages/domain/src/project/projectSummary';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Folder, FolderKanban, PlayCircle, Plus, Sparkles, Video, X } from 'lucide-react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { ProjectCard } from '../../components/project/ProjectCard';
import { ProjectsHeader } from './components/ProjectsHeader';
import { ProjectsToolbar, ProjectFilterCategory, ProjectSortOption, ProjectViewMode } from './components/ProjectsToolbar';
import { ProjectListItem } from './components/ProjectListItem';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { calculateProjectProgress } from '../../../../../packages/domain/src/shared/helpers';
import { canSubmitLessonTemplate } from '../../../../../packages/domain/src/project/lessonTemplateAccess';
import { LessonTemplateSubmissions } from './components/LessonTemplateSubmissions';

export function ProjectsScreen() {
  const {
    projectSummaries: projects,
    templateSummaries: templates,
    libraryLoading, libraryError, retryLibrary,
    setSelectedProjectId,
    createProjectFromTemplate,
    promoteProjectToTemplate,
    duplicateProject,
    deleteProject,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveProjectToFolder,
  } = useProjects();
  const { isSuperAdmin, accountAccess } = useAuth();
  const { navigate } = useRouter();

  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<ProjectFilterCategory>('all');
  const [sortOption, setSortOption] = useState<ProjectSortOption>('recent');
  const [viewMode, setViewMode] = useState<ProjectViewMode>('grid');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<{ id: string; name: string } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (category === 'templates' && templates.length === 0) {
      setCategory('all');
    }
  }, [category, templates.length]);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Metrics
  const totalCheckpoints = useMemo(() => {
    return projects.reduce((acc, p) => acc + interactionCount(p), 0);
  }, [projects]);

  const counts = useMemo(() => {
    let inProgress = 0;
    let completed = 0;

    projects.forEach((p) => {
      const progress = calculateProjectProgress(p);
      if (progress >= 80) {
        completed++;
      } else {
        inProgress++;
      }
    });

    return {
      all: projects.length,
      inProgress,
      completed,
      templates: templates.length,
    };
  }, [projects, templates]);

  // Filtering & Sorting
  const filteredAndSortedProjects = useMemo(() => {
    let list = [...projects];

    // Category filter
    if (category === 'in-progress') {
      list = list.filter((p) => calculateProjectProgress(p) < 80);
    } else if (category === 'completed') {
      list = list.filter((p) => calculateProjectProgress(p) >= 80);
    } else if (category === 'templates') {
      list = [...templates];
    }

    // Search query
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(query) ||
          p.description?.toLowerCase().includes(query),
      );
    }

    if (activeFolderId) {
      list = list.filter((project) => project.folderId === activeFolderId);
    }

    // Sorting
    list.sort((a, b) => {
      if (sortOption === 'recent') {
        const timeA = a.updatedTimestamp || a.createdTimestamp || 0;
        const timeB = b.updatedTimestamp || b.createdTimestamp || 0;
        return timeB - timeA;
      }
      if (sortOption === 'oldest') {
        const timeA = a.createdTimestamp || 0;
        const timeB = b.createdTimestamp || 0;
        return timeA - timeB;
      }
      if (sortOption === 'title-asc') {
        return a.title.localeCompare(b.title);
      }
      if (sortOption === 'checkpoints-desc') {
        const countA = interactionCount(a);
        const countB = interactionCount(b);
        return countB - countA;
      }
      return 0;
    });

    return list;
  }, [activeFolderId, projects, templates, category, searchQuery, sortOption]);

  const handleCreateFolder = () => {
    const created = createFolder(newFolderName);
    if (created) {
      setNewFolderName('');
      setShowNewFolder(false);
      setActiveFolderId(created.id);
      showToast(`Created folder "${created.name}"`);
    }
  };

  const openRenameFolder = (folder: { id: string; name: string }) => {
    setRenameTarget(folder);
    setRenameFolderName(folder.name);
  };

  const handleRenameFolder = () => {
    if (!renameTarget || !renameFolderName.trim()) return;
    renameFolder(renameTarget.id, renameFolderName);
    setRenameTarget(null);
    setRenameFolderName('');
  };

  const handleDeleteFolder = () => {
    if (!deleteFolderTarget) return;
    deleteFolder(deleteFolderTarget.id);
    if (activeFolderId === deleteFolderTarget.id) setActiveFolderId(null);
    setDeleteFolderTarget(null);
  };

  const folderPicker = (projectId: string, folderId?: string) => (
    <LessonFolderSelect folders={folders} value={folderId || ''} onChange={id => { void moveProjectToFolder(projectId, id || undefined).catch(() => showToast('Unable to move this lesson. Please retry.')); }} />
  );

  const handleOpenProject = async (projectId: string) => {
    if (category === 'templates') {
      try {
      const created = await createProjectFromTemplate(projectId);
      if (created) {
        showToast(`Created project from example lesson "${created.title}"`);
        setSelectedProjectId(created.id);
        navigate(projectRoutes.editTimeline(created.id));
      }
      } catch { showToast("Unable to use this example lesson. Please retry."); }
      return;
    }
    setSelectedProjectId(projectId);
    navigate(projectRoutes.editTimeline(projectId));
  };

  const handlePlayAsLearner = (projectId: string) => {
    setSelectedProjectId(projectId);
    navigate(projectRoutes.learn(projectId));
  };

  const handleShare = (projectId: string) => {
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

  const handlePromoteTemplate = async (projectId: string, audience: 'creator' | 'learner') => {
    try {
      const promoted = await promoteProjectToTemplate(projectId, { audience });
      if (promoted) {
        showToast(`Promoted "${promoted.title}" to ${audience === 'learner' ? 'the learner video lesson library' : 'creator examples'}`);
      } else {
        showToast('Project could not be promoted to an example lesson.');
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to add the example video lesson.');
    }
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

  return (
    <section
      className="creator-projects relative max-w-7xl mx-auto p-3 sm:p-5 space-y-3 pb-24 sm:pb-8"
      data-testid="projects-screen"
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="fixed top-20 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-slate-700 text-slate-100 text-xs font-semibold shadow-2xl animate-fadeIn flex items-center gap-2"
          role="status"
          aria-live="polite"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {libraryError && <p role="alert">{libraryError} <button type="button" onClick={retryLibrary}>Retry</button></p>}
      {libraryLoading && projects.length === 0 && <p role="status">Loading your lessons...</p>}
      {/* Header */}
      <ProjectsHeader
        totalCount={projects.length}
        totalCheckpoints={totalCheckpoints}
        showCreateAction={projects.length > 0}
      />

      {/* Interactive Toolbar */}
      {accountAccess && canSubmitLessonTemplate(accountAccess) &&
        <LessonTemplateSubmissions actor={accountAccess} projects={projects} onPublish={retryLibrary}/>}
      {(projects.length > 0 || category === 'templates') && <ProjectsToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        category={category}
        onCategoryChange={next => { setCategory(next); if (next === 'templates') setActiveFolderId(null); }}
        sortOption={sortOption}
        onSortChange={setSortOption}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        counts={counts}
      />}

      {projects.length > 0 && category !== 'templates' && <section className="rounded-xl border bg-[var(--bg-surface-alt)] p-2" aria-label="Lesson folders">
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Filter lessons by folder" className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto pb-0.5">
            {[{id: null, name: 'All lessons'}, ...folders].map(folder => <button key={folder.id || 'all'} type="button" aria-pressed={activeFolderId === folder.id} onClick={() => setActiveFolderId(folder.id)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold ${activeFolderId === folder.id ? 'bg-emerald-100 text-emerald-950' : 'text-[var(--text-primary)] hover:bg-emerald-50 hover:text-emerald-950'}`}>
              <Folder size={15} aria-hidden="true" />{folder.name}
            </button>)}
          </div>
          {showNewFolder ? <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); if (newFolderName.trim()) handleCreateFolder(); }}>
            <input autoFocus aria-label="New folder name" value={newFolderName} onChange={event => setNewFolderName(event.target.value)} placeholder="Folder name" className="min-h-10 w-36 rounded-lg border bg-white px-2 text-sm text-slate-950" />
            <button type="submit" disabled={!newFolderName.trim()} className="min-h-10 rounded-lg bg-emerald-800 px-2 text-xs font-bold text-white disabled:opacity-50">Create folder</button>
            <button type="button" onClick={() => { setShowNewFolder(false); setNewFolderName(''); }} className="min-h-10 px-2 text-sm">Cancel</button>
          </form> : <button type="button" onClick={() => setShowNewFolder(true)} className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-bold"><Plus size={15} aria-hidden="true" />New folder</button>}
          {folders.filter(folder => folder.id === activeFolderId).map(folder => <React.Fragment key={folder.id}>
            <button type="button" onClick={() => openRenameFolder(folder)} className="min-h-10 rounded-lg px-2 text-sm">Rename</button>
            <button type="button" onClick={() => setDeleteFolderTarget(folder)} className="min-h-10 rounded-lg px-2 text-sm text-rose-700 dark:text-rose-300">Delete folder</button>
          </React.Fragment>)}
        </div>
      </section>}

      {/* Lessons Display: Grid, List or Empty State */}
      {!libraryLoading && projects.length === 0 && category !== 'templates' ? (
        <div className="overflow-hidden rounded-[2rem] border border-[#e4e7df] bg-white shadow-[0_18px_60px_rgba(25,45,35,0.07)]" data-testid="projects-first-lesson">
          <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
            <div className="flex flex-col justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-20">
              <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e8f4ee] px-3 py-1.5 text-[11px] font-extrabold text-[#16766a]">
                <Sparkles size={14} /> Your first lesson starts here
              </span>
              <h2 className="mt-6 max-w-xl text-3xl font-black tracking-[-0.045em] text-[#17231f] sm:text-4xl lg:text-5xl">
                Turn a video into something learners can do.
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-7 text-[#66736c] sm:text-base">
                Start with a YouTube link or upload a video. Add questions and helpful moments, then share the finished lesson with learners.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button type="button" onClick={() => navigate('/app/projects/new/source')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(252,115,3,0.2)] transition hover:bg-[#e96600]">
                  <Plus size={18} /> Create your first lesson <ArrowRight size={16} />
                </button>
                {templates.length > 0 && <button type="button" onClick={() => setCategory('templates')} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#d9e2db] bg-white px-5 text-sm font-extrabold text-[#245448] transition hover:bg-[#f4faf6]">
                  Browse example lessons ({templates.length})
                </button>}
              </div>
              <p className="mt-4 text-xs font-medium text-[#86918a]">Your lessons will appear here when you create them.</p>
            </div>
            <div className="relative overflow-hidden bg-[#17372f] px-6 py-10 text-white sm:px-10 lg:px-9 lg:py-14">
              <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#3d9278]/25 blur-3xl" aria-hidden="true" />
              <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#fc7303]/20 blur-3xl" aria-hidden="true" />
              <p className="relative text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#a7d5c4]">From video to lesson</p>
              <div className="relative mt-6 space-y-3">
                <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fc7303] text-white"><Video size={19} /></span>
                  <div><p className="text-sm font-extrabold">Bring your video</p><p className="mt-1 text-xs leading-5 text-white/65">Use a YouTube link or your own file.</p></div>
                </div>
                <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><PlayCircle size={19} /></span>
                  <div><p className="text-sm font-extrabold">Make it interactive</p><p className="mt-1 text-xs leading-5 text-white/65">Place questions and guidance at the right moment.</p></div>
                </div>
                <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><CheckCircle2 size={19} /></span>
                  <div><p className="text-sm font-extrabold">Publish and share</p><p className="mt-1 text-xs leading-5 text-white/65">Give learners a way to watch, respond, and learn.</p></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : filteredAndSortedProjects.length === 0 ? (
        <div
          className="py-16 text-center space-y-4 rounded-3xl border border-dashed p-6"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--bg-surface)',
          }}
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-800 flex items-center justify-center text-slate-400">
            <FolderKanban size={28} />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              {searchQuery ? 'No matching lessons found' : 'No lessons in this category'}
            </h3>
            <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--text-secondary)' }}>
              {searchQuery
                ? 'Try adjusting your search query or switching categories.'
                : category === 'templates'
                ? 'No admin example lessons have been promoted yet.'
                : 'Create your first interactive lesson to populate this view.'}
            </p>
          </div>
          {!searchQuery && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-orange-500/20 transition-all cursor-pointer"
                onClick={() => navigate('/app/projects/new/source')}
              >
                <Plus size={14} />
                <span>Create lesson</span>
              </button>
              {category !== 'templates' && templates.length > 0 && (
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer"
                  onClick={() => setCategory('templates')}
                >
                  <Sparkles size={14} />
                  <span>Browse example lessons ({templates.length})</span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredAndSortedProjects.map((project) => (
            <div key={project.id} className="min-w-0">
              <ProjectCard
                project={project}
                folderControl={category === 'templates' ? undefined : folderPicker(project.id, project.folderId)}
                onClick={() => handleOpenProject(project.id)}
                onPlayAsLearner={category === 'templates' ? undefined : handlePlayAsLearner}
                onShare={category === 'templates' ? undefined : handleShare}
                onDuplicate={category === 'templates' ? undefined : handleDuplicate}
                onRequestDelete={category === 'templates' ? undefined : handleRequestDelete}
                onOpenAIGeneration={category === 'templates' ? undefined : (id) => navigate(projectRoutes.editAiSetup(id))}
                onPromoteTemplate={category === 'templates' || !isSuperAdmin ? undefined : handlePromoteTemplate}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredAndSortedProjects.map((project) => (
            <div key={project.id} className="rounded-2xl">
              <ProjectListItem
                project={project}
                folderControl={category === 'templates' ? undefined : folderPicker(project.id, project.folderId)}
                onOpen={handleOpenProject}
                onPlayAsLearner={category === 'templates' ? undefined : handlePlayAsLearner}
                onShare={category === 'templates' ? undefined : handleShare}
                onDuplicate={category === 'templates' ? undefined : handleDuplicate}
                onRequestDelete={category === 'templates' ? undefined : handleRequestDelete}
                onOpenAIGeneration={category === 'templates' ? undefined : (id) => navigate(projectRoutes.editAiSetup(id))}
                onPromoteTemplate={category === 'templates' || !isSuperAdmin ? undefined : handlePromoteTemplate}
              />
            </div>
          ))}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        projectTitle={deleteTarget?.title || ''}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {renameTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRenameTarget(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="rename-folder-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-orange-500">Lesson folders</p>
                <h2 id="rename-folder-title" className="mt-1 text-lg font-black text-slate-900">Rename folder</h2>
                <p className="mt-1 text-xs text-slate-500">Choose a clear name for this group of lessons.</p>
              </div>
              <button type="button" onClick={() => setRenameTarget(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close rename dialog"><X size={17} /></button>
            </div>
            <input
              autoFocus
              value={renameFolderName}
              onChange={(event) => setRenameFolderName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') handleRenameFolder(); if (event.key === 'Escape') setRenameTarget(null); }}
              maxLength={80}
              className="mt-5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-900 outline-none transition focus:border-orange-500 focus:bg-white focus:ring-4 focus:ring-orange-100"
              aria-label="Folder name"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={handleRenameFolder} disabled={!renameFolderName.trim()} className="rounded-xl bg-orange-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50">Save changes</button>
            </div>
          </div>
        </div>
      )}

      {deleteFolderTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleteFolderTarget(null); }}>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-folder-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-red-500">Lesson folders</p>
                <h2 id="delete-folder-title" className="mt-1 text-lg font-black text-slate-900">Delete folder?</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">Delete <strong className="text-slate-900">{deleteFolderTarget.name}</strong>? Lessons inside it will remain safe and become unfiled.</p>
              </div>
              <button type="button" onClick={() => setDeleteFolderTarget(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close delete dialog"><X size={17} /></button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteFolderTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={handleDeleteFolder} className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-red-700">Delete folder</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
