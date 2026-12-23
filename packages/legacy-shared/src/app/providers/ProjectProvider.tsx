import type { PropsWithChildren } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { InteractiveVideoProject } from '../../../../domain/src/project/types';
import type { TranscriptSegment } from '../../../../domain/src/project/types';
import { deleteUserProject, deleteLessonFolder, listLessonFolders, listProjectLibrary, loadProjectTemplate, loadUserProject, promoteProjectToTemplate as promoteProjectToTemplateDocument, saveUserProject, saveLessonFolder } from '../../../../infrastructure/src/client/projectService';
import { getYouTubeThumbnailUrl } from '../../../../domain/src/shared/helpers';
import { useAuth } from './AuthProvider';
import { summarizeProject, type ProjectSummary } from '../../../../domain/src/project/projectSummary';

type ProjectDraft = {
  sourceType: 'youtube' | 'upload' | null;
  sourceValue: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  transcript: TranscriptSegment[];
  duration: number;
};

export type LessonFolder = { id: string; name: string; createdTimestamp: number };

export type ProjectSaveStatus = 'saved' | 'saving' | 'offline' | 'failed' | 'conflict';
export type ProjectSaveState = { status: ProjectSaveStatus; error?: string; lastSavedAt?: number };

type ProjectContextValue = {
  projects: InteractiveVideoProject[];
  templates: InteractiveVideoProject[];
  projectSummaries: ProjectSummary[];
  templateSummaries: ProjectSummary[];
  libraryLoading: boolean;
  libraryError: string | null;
  retryLibrary: () => void;
  ensureProject: (id: string) => Promise<InteractiveVideoProject>;
  moveProjectToFolder: (id: string, folderId?: string) => Promise<void>;
  draft: ProjectDraft;
  selectedProjectId: string;
  setSelectedProjectId: (projectId: string) => void;
  updateProject: (projectId: string, updater: (project: InteractiveVideoProject) => InteractiveVideoProject) => void;
  updateDraft: (patch: Partial<ProjectDraft>) => void;
  finalizeDraft: () => InteractiveVideoProject;
  duplicateProject: (projectId: string) => Promise<InteractiveVideoProject | null>;
  deleteProject: (projectId: string) => void;
  promoteProjectToTemplate: (projectId: string, options?: { category?: string; audience?: 'creator' | 'learner' }) => Promise<InteractiveVideoProject | null>;
  createProjectFromTemplate: (templateId: string) => Promise<InteractiveVideoProject | null>;
  getProjectById: (projectId: string) => InteractiveVideoProject | null;
  reloadProject: (projectId: string) => Promise<void>;
  getSaveState: (projectId: string) => ProjectSaveState;
  retryProjectSave: (projectId: string, options?: { force?: boolean }) => void;
  folders: LessonFolder[];
  createFolder: (name: string) => LessonFolder | null;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
};

const ProjectContext = createContext<ProjectContextValue | null>(null);

const initialDraft: ProjectDraft = {
  sourceType: null,
  sourceValue: '',
  title: '',
  description: '',
  thumbnailUrl: '',
  transcript: [],
  duration: 0,
};

type ProjectProviderProps = PropsWithChildren<{ initialProjects?: InteractiveVideoProject[]; initialTemplates?: InteractiveVideoProject[] }>;

export function ProjectProvider(props: ProjectProviderProps) {
  const { user } = useAuth();
  return <ProjectProviderState key={user?.uid || "anonymous"} {...props} />;
}

function ProjectProviderState({
  children,
  initialProjects = [],
  initialTemplates = [],
}: PropsWithChildren<{
  initialProjects?: InteractiveVideoProject[];
  initialTemplates?: InteractiveVideoProject[];
}>) {
  const { email, user, userProfile, isAuthenticated, accountAccess } = useAuth();
  const [projects, setProjects] = useState<InteractiveVideoProject[]>(initialProjects);

  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => {
    return projects[0]?.id || '';
  });
  // Keep locally-created lessons visible while their Firestore write is in
  // flight. Account hydration can trigger a second project fetch during this
  // short window.
  type PendingWrite = { project: InteractiveVideoProject; expectedUpdatedTimestamp?: number };
  const pendingProjectWrites = useRef(new Map<string, PendingWrite>());
  const inFlightProjectWrites = useRef(new Set<string>());
  const [saveStates, setSaveStates] = useState<Record<string, ProjectSaveState>>({});

  const initialTemplatesRef = useRef(initialTemplates);
  const [templates, setTemplates] = useState<InteractiveVideoProject[]>(initialTemplates);
  const [folders, setFolders] = useState<LessonFolder[]>([]);
  const [projectSummaries, setProjectSummaries] = useState<ProjectSummary[]>(initialProjects.map(summarizeProject));
  const [templateSummaries, setTemplateSummaries] = useState<ProjectSummary[]>(initialTemplates.map(summarizeProject));
  const [libraryLoading, setLibraryLoading] = useState(Boolean(user?.uid));
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const projectsRef = useRef(projects); projectsRef.current = projects;
  const templatesRef = useRef(templates); templatesRef.current = templates;
  const summariesRef = useRef(templateSummaries); summariesRef.current = templateSummaries;
  const accountRef = useRef(user?.uid); accountRef.current = user?.uid;
  const reads = useRef(new Map<string, Promise<InteractiveVideoProject>>());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const ensureProject = useCallback((id: string): Promise<InteractiveVideoProject> => {
    const existing = projectsRef.current.find(project => project.id === id) || templatesRef.current.find(project => project.id === id);
    if (existing) return Promise.resolve(existing);
    const key = `${user?.uid || ''}:${id}`;
    if (reads.current.has(key)) return reads.current.get(key)!;
    const uid = user?.uid;
    const isTemplate = summariesRef.current.some(template => template.id === id);
    const promise = (isTemplate ? loadProjectTemplate(id) : loadUserProject(id)).then(project => {
      if (!mounted.current || accountRef.current !== uid) throw new Error('Account changed while loading the lesson.');
      const update = (current: InteractiveVideoProject[]) => current.some(item => item.id === id) ? current : [...current, project];
      if (isTemplate) setTemplates(update); else setProjects(update);
      return project;
    }).finally(() => reads.current.delete(key));
    reads.current.set(key, promise);
    return promise;
  }, [user?.uid]);


  const [draft, setDraft] = useState<ProjectDraft>(initialDraft);

  const owner = useMemo(
    () =>
      user?.uid
        ? {
            uid: user.uid,
            email: email || user.email || undefined,
          }
        : null,
    [email, user?.email, user?.uid],
  );

  useEffect(() => {
    let cancelled = false;
    if (!owner?.uid) {
      setFolders([]);
      return () => { cancelled = true; };
    }
    void listLessonFolders(owner.uid).then((loaded) => {
      if (!cancelled) setFolders(loaded.map(({ id, name, createdTimestamp }) => ({ id, name, createdTimestamp })));
    }).catch((error) => console.warn('Failed to load lesson folders from database', error));
    return () => { cancelled = true; };
  }, [owner?.uid]);

  useEffect(() => {
    let cancelled = false;
    if (!user?.uid) {
      setProjects(initialProjects);
      setTemplates(initialTemplatesRef.current);
      setProjectSummaries(initialProjects.map(summarizeProject));
      setTemplateSummaries(initialTemplatesRef.current.map(summarizeProject));
      setLibraryLoading(false); setLibraryError(null);
      return;
    }
    setLibraryLoading(true); setLibraryError(null);
    void listProjectLibrary().then(library => {
      if (cancelled) return;
      setProjectSummaries(library.projects);
      setTemplateSummaries(library.templates);
      setSelectedProjectId(current => current || library.projects[0]?.id || '');
    }).catch(error => {
      if (!cancelled) setLibraryError(error instanceof Error ? error.message : 'Unable to load lessons.');
    }).finally(() => { if (!cancelled) setLibraryLoading(false); });
    return () => { cancelled = true; };
  }, [isAuthenticated, user?.uid, userProfile?.onboardingCompleted, accountAccess.role, libraryRevision]);

  const queueStorageKey = owner?.uid ? `vlearn:project-save-queue:${owner.uid}` : null;
  const persistQueue = () => {
    if (!queueStorageKey || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(queueStorageKey, JSON.stringify([...pendingProjectWrites.current.values()]));
    } catch (error) {
      console.warn('Unable to persist offline project queue', error);
    }
  };

  const flushProject = async (projectId: string) => {
    if (!owner || inFlightProjectWrites.current.has(projectId)) return;
    const pending = pendingProjectWrites.current.get(projectId);
    if (!pending) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSaveStates((current) => ({ ...current, [projectId]: { status: 'offline', error: 'Waiting for an internet connection.' } }));
      return;
    }
    inFlightProjectWrites.current.add(projectId);
    setSaveStates((current) => ({ ...current, [projectId]: { status: 'saving' } }));
    let shouldFlushAgain = false;
    try {
      let saved: InteractiveVideoProject | null = null;
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          saved = await saveUserProject(pending.project, owner, { expectedUpdatedTimestamp: pending.expectedUpdatedTimestamp });
          break;
        } catch (error) {
          lastError = error;
          if (error instanceof Error && error.message === 'PROJECT_CONFLICT') break;
          if (attempt < 2) await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (!saved) {
        const isConflict = lastError instanceof Error && lastError.message === 'PROJECT_CONFLICT';
        setSaveStates((current) => ({ ...current, [projectId]: { status: isConflict ? 'conflict' : 'failed', error: isConflict ? 'A newer server version exists.' : 'Save failed after 3 attempts.' } }));
        return;
      }
      const nextPending = pendingProjectWrites.current.get(projectId);
      if (nextPending === pending) {
        pendingProjectWrites.current.delete(projectId);
      } else if (nextPending && nextPending.expectedUpdatedTimestamp === pending.expectedUpdatedTimestamp) {
        nextPending.expectedUpdatedTimestamp = saved.updatedTimestamp;
      }
      shouldFlushAgain = Boolean(nextPending && nextPending !== pending);
      persistQueue();
      setSaveStates((current) => ({ ...current, [projectId]: { status: 'saved', lastSavedAt: Date.now() } }));
    } finally {
      inFlightProjectWrites.current.delete(projectId);
      if (shouldFlushAgain) void flushProject(projectId);
    }
  };

  useEffect(() => {
    pendingProjectWrites.current.clear();
    setSaveStates({});
    if (!queueStorageKey) return;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(queueStorageKey) || '[]') as unknown;
      const queued = (Array.isArray(parsed) ? parsed : []) as PendingWrite[];
      queued.forEach((item) => {
        if (item?.project?.id) pendingProjectWrites.current.set(item.project.id, item);
      });
      if (queued.length > 0) {
        setProjects((current) => {
          const byId = new Map(current.map((project) => [project.id, project]));
          queued.forEach((item) => {
            if (item?.project?.id) byId.set(item.project.id, item.project);
          });
          return [...byId.values()].sort((a, b) => (b.updatedTimestamp || 0) - (a.updatedTimestamp || 0));
        });
      }
      pendingProjectWrites.current.forEach((_item, projectId) => void flushProject(projectId));
    } catch (error) {
      console.warn('Unable to restore offline project queue', error);
    }
  }, [queueStorageKey]);

  useEffect(() => {
    const onOnline = () => pendingProjectWrites.current.forEach((_item, projectId) => void flushProject(projectId));
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [owner?.uid]);

  const persistProjects = (newProjects: InteractiveVideoProject[], changedProject?: InteractiveVideoProject, expectedUpdatedTimestamp?: number) => {
    setProjects(newProjects);
    if (changedProject && owner) {
      pendingProjectWrites.current.set(changedProject.id, { project: changedProject, expectedUpdatedTimestamp });
      persistQueue();
      setSaveStates((current) => ({ ...current, [changedProject.id]: { status: 'saving' } }));
      void flushProject(changedProject.id);
    }
  };

  const removePersistedProject = (projectId: string) => {
    pendingProjectWrites.current.delete(projectId);
    persistQueue();
    if (owner) {
      void deleteUserProject(projectId).catch((e) => {
        console.warn('Failed to delete project from database', e);
      });
    }
  };

  const mergedProjectSummaries = useMemo(() => [...new Map([...projectSummaries, ...projects.map(summarizeProject)].map(project => [project.id, project])).values()].sort((a, b) => b.updatedTimestamp - a.updatedTimestamp), [projectSummaries, projects]);
  const mergedTemplateSummaries = useMemo(() => [...new Map([...templateSummaries, ...templates.map(summarizeProject)].map(project => [project.id, project])).values()].sort((a, b) => (b.templateMeta?.promotedAt || b.updatedTimestamp) - (a.templateMeta?.promotedAt || a.updatedTimestamp)), [templateSummaries, templates]);

  const value = useMemo<ProjectContextValue>(
    () => {
      const createProjectCopy = (project: InteractiveVideoProject, overrides?: Partial<InteractiveVideoProject>) => {
        const nextId = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        return {
          ...project,
          ...overrides,
          id: nextId,
          templateMeta: overrides?.templateMeta,
          title: overrides?.title ?? (project.title.includes('(') ? project.title : `${project.title} (My Copy)`),
          createdTimestamp: Date.now(),
          updatedTimestamp: Date.now(),
        } satisfies InteractiveVideoProject;
      };

      return {
        projects,
        templates,
        projectSummaries: mergedProjectSummaries,
        templateSummaries: mergedTemplateSummaries,
        libraryLoading, libraryError,
        retryLibrary: () => setLibraryRevision(current => current + 1),
        ensureProject,
        moveProjectToFolder: async (id, folderId) => {
          const project = await ensureProject(id);
          const changed = { ...project, folderId, updatedTimestamp: Date.now() };
          persistProjects(projectsRef.current.map(item => item.id === id ? changed : item).concat(projectsRef.current.some(item => item.id === id) ? [] : [changed]), changed, project.updatedTimestamp);
        },
        folders,
        draft,
        selectedProjectId,
        setSelectedProjectId,
        getProjectById: (projectId: string) => {
          return projects.find((p) => p.id === projectId) || templates.find((t) => t.id === projectId) || null;
        },
        updateProject: (projectId, updater) => {
          let changedProject: InteractiveVideoProject | undefined;
          let expectedUpdatedTimestamp: number | undefined;
          const updated = projects.map((project) => {
            if (project.id !== projectId) return project;
            expectedUpdatedTimestamp = project.updatedTimestamp;
            changedProject = {
              ...updater(project),
              updatedTimestamp: Date.now(),
            };
            return changedProject;
          });
          persistProjects(updated, changedProject, expectedUpdatedTimestamp);
        },
        updateDraft: (patch) => setDraft((current) => ({ ...current, ...patch })),
        finalizeDraft: () => {
          const nextId = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
          const createdProject: InteractiveVideoProject = {
            id: nextId,
            creatorId: owner?.uid,
            creatorEmail: owner?.email,
            title: draft.title.trim(),
            description: draft.description.trim(),
            videoUrl: draft.sourceValue.trim(),
            videoType: draft.sourceType === 'youtube' ? 'youtube' : 'direct',
            thumbnailUrl: draft.thumbnailUrl || (
              draft.sourceType === 'youtube' ? getYouTubeThumbnailUrl(draft.sourceValue) : undefined
            ),
            aspectRatio: '16:9',
            duration: draft.duration || 0,
            interactions: [],
            bookmarks: [],
            transcript: draft.transcript,
            notes: [],
            personaTag: 'educator',
            createdTimestamp: Date.now(),
            updatedTimestamp: Date.now(),
          };

          const updated = [createdProject, ...projects.filter((p) => p.id !== createdProject.id)];
          persistProjects(updated, createdProject);
          setSelectedProjectId(createdProject.id);
          setDraft(initialDraft);
          return createdProject;
        },
        duplicateProject: async (projectId) => {
          const source = await ensureProject(projectId);
          if (!source) return null;
          const duplicate = createProjectCopy(source, {
            templateMeta: undefined,
            creatorId: owner?.uid,
            creatorEmail: owner?.email,
          });
          const updated = [duplicate, ...projectsRef.current.filter(project => project.id !== duplicate.id)];
          persistProjects(updated, duplicate);
          setSelectedProjectId(duplicate.id);
          return duplicate;
        },
        deleteProject: (projectId) => {
          const remaining = projects.filter((project) => project.id !== projectId);
          persistProjects(remaining);
          removePersistedProject(projectId);
          setProjectSummaries(current => current.filter(project => project.id !== projectId));
          if (selectedProjectId === projectId) {
            setSelectedProjectId(remaining[0]?.id || '');
          }
        },
        promoteProjectToTemplate: async (projectId, options) => {
          if (!owner) return null;
          const source = await ensureProject(projectId);
          const promoted = await promoteProjectToTemplateDocument(source, owner, {
            category: options?.category,
            audience: options?.audience,
            visibility: 'platform',
          });
          const nextTemplates = [promoted, ...templates.filter((template) => template.id !== promoted.id)];
          setTemplates(nextTemplates);
          return promoted;
        },
        createProjectFromTemplate: async (templateId) => {
          const template = await ensureProject(templateId);
          if (!template) return null;
          const createdProject = createProjectCopy(template, {
            title: `${template.title} (My Project)`,
            templateMeta: undefined,
            creatorId: owner?.uid,
            creatorEmail: owner?.email,
          });
          const updated = [createdProject, ...projectsRef.current.filter(project => project.id !== createdProject.id)];
          persistProjects(updated, createdProject);
          setSelectedProjectId(createdProject.id);
          return createdProject;
        },
        reloadProject: async (projectId) => {
          if (pendingProjectWrites.current.has(projectId) || inFlightProjectWrites.current.has(projectId)) throw new Error('Save pending local edits before refreshing the generated lesson.');
          const remote = await loadUserProject(projectId);
          if (pendingProjectWrites.current.has(projectId) || inFlightProjectWrites.current.has(projectId)) throw new Error('Local edits were made while refreshing. Save them before loading the generated lesson.');
          setProjects(current => current.map(p => p.id === projectId ? remote : p));
          setSaveStates(current => ({ ...current, [projectId]: { status: 'saved', lastSavedAt: remote.updatedTimestamp } }));
        },
        getSaveState: (projectId) => saveStates[projectId] || { status: 'saved' },
        retryProjectSave: (projectId, options) => {
          if (options?.force) {
            const pending = pendingProjectWrites.current.get(projectId);
            if (pending) pending.expectedUpdatedTimestamp = undefined;
          }
          setSaveStates((current) => ({ ...current, [projectId]: { status: 'saving' } }));
          void flushProject(projectId);
        },
        createFolder: (name) => {
          const trimmed = name.trim().slice(0, 80);
          if (!trimmed || folders.some((folder) => folder.name.toLowerCase() === trimmed.toLowerCase())) return null;
          const folder = { id: `folder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: trimmed, createdTimestamp: Date.now() };
          setFolders((current) => [...current, folder]);
          if (owner) void saveLessonFolder(folder, owner.uid).catch((error) => console.warn('Failed to save lesson folder', error));
          return folder;
        },
        renameFolder: (folderId, name) => {
          const trimmed = name.trim().slice(0, 80);
          if (!trimmed) return;
          setFolders((current) => current.map((folder) => folder.id === folderId ? { ...folder, name: trimmed } : folder));
          const folder = folders.find((item) => item.id === folderId);
          if (folder && owner) void saveLessonFolder({ ...folder, name: trimmed }, owner.uid).catch((error) => console.warn('Failed to rename lesson folder', error));
        },
        deleteFolder: (folderId) => {
          setFolders((current) => current.filter((folder) => folder.id !== folderId));
          if (owner) void deleteLessonFolder(folderId).catch((error) => console.warn('Failed to delete lesson folder', error));
          setProjectSummaries(current => current.map(project => project.folderId === folderId ? { ...project, folderId: undefined } : project));
          const ids = [...new Set([...projectSummaries, ...projects].filter(project => project.folderId === folderId).map(project => project.id))];
          void Promise.all(ids.map(async id => {
            const project = await ensureProject(id);
            const updated = { ...project, folderId: undefined, updatedTimestamp: Date.now() };
            setProjects(current => current.some(item => item.id === id) ? current.map(item => item.id === id ? updated : item) : [...current, updated]);
            if (owner) {
              pendingProjectWrites.current.set(id, { project: updated, expectedUpdatedTimestamp: project.updatedTimestamp });
              persistQueue(); void flushProject(id);
            }
          })).catch(error => setLibraryError(error instanceof Error ? error.message : 'Unable to move lessons out of the folder.'));
        },
      };
    },
    [draft, flushProject, folders, owner, projects, saveStates, selectedProjectId, templates, projectSummaries, templateSummaries, libraryLoading, libraryError, ensureProject, mergedProjectSummaries, mergedTemplateSummaries],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjects() {
  const context = useContext(ProjectContext);
  if (!context) {
    throw new Error('useProjects must be used within ProjectProvider');
  }
  return context;
}

/** Read-only consumers such as analytics can render while account providers hydrate. */
export function useProjectsOptional() {
  return useContext(ProjectContext);
}
