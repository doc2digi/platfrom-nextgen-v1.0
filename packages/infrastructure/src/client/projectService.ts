import { collection, deleteDoc, doc, getDocs, getDoc, query, runTransaction, setDoc, where } from 'firebase/firestore';
import type { InteractiveVideoProject } from '../../../domain/src/project/types';
import { auth, db } from './firebase';
import type { ProjectSummary } from '../../../domain/src/project/projectSummary';

const PROJECTS_COLLECTION = 'projects';
const PROJECT_TEMPLATES_COLLECTION = 'projectTemplates';
const LESSON_FOLDERS_COLLECTION = 'lessonFolders';

export async function listProjectLibrary(): Promise<{ projects: ProjectSummary[]; templates: ProjectSummary[] }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('AUTHENTICATION_REQUIRED');
  const response = await fetch('/api/project-library', { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to load lesson library.');
  return data;
}

export async function loadProjectTemplate(id: string): Promise<InteractiveVideoProject> {
  const response = await lessonTemplateRequest<{ template: InteractiveVideoProject }>(encodeURIComponent(id));
  return response.template;
}

export async function lessonTemplateRequest<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to use lesson examples.');
  const response = await fetch('/api/lesson-templates/' + path, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body && { method: 'POST', body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.message || 'Unable to process the lesson example.');
  return data;
}
export type LessonFolderRecord = { id: string; name: string; createdTimestamp: number; creatorId: string };

function removeUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => removeUndefined(item)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, removeUndefined(item)]),
    ) as T;
  }
  return value;
}

function withOwner(
  project: InteractiveVideoProject,
  owner: { uid: string; email?: string },
): InteractiveVideoProject {
  return {
    ...project,
    creatorId: owner.uid,
    creatorEmail: owner.email || project.creatorEmail,
    updatedTimestamp: project.updatedTimestamp || Date.now(),
  };
}

export async function listUserProjects(uid: string): Promise<InteractiveVideoProject[]> {
  const projectsRef = collection(db, PROJECTS_COLLECTION);
  const snapshot = await getDocs(query(projectsRef, where('creatorId', '==', uid)));
  return snapshot.docs
    .map((item) => ({ ...(item.data() as InteractiveVideoProject), id: item.id }))
    .sort((a, b) => (b.updatedTimestamp || 0) - (a.updatedTimestamp || 0));
}

export async function saveUserProject(
  project: InteractiveVideoProject,
  owner: { uid: string; email?: string },
  options?: { expectedUpdatedTimestamp?: number },
): Promise<InteractiveVideoProject> {
  // Firestore rejects undefined values, so optional project fields are omitted.
  const ownedProject = removeUndefined(withOwner(project, owner));
  const projectRef = doc(db, PROJECTS_COLLECTION, ownedProject.id);
  if (typeof options?.expectedUpdatedTimestamp !== 'number') {
    await setDoc(projectRef, ownedProject);
    return ownedProject;
  }

  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(projectRef);
    const remoteTimestamp = Number(existing.data()?.updatedTimestamp || 0);
    if (existing.exists() && remoteTimestamp > options.expectedUpdatedTimestamp!) {
      throw new Error('PROJECT_CONFLICT');
    }
    transaction.set(projectRef, ownedProject);
  });
  return ownedProject;
}

export async function deleteUserProject(projectId: string): Promise<void> {
  await deleteDoc(doc(db, PROJECTS_COLLECTION, projectId));
}

export async function listLessonFolders(uid: string): Promise<LessonFolderRecord[]> {
  const snapshot = await getDocs(query(collection(db, LESSON_FOLDERS_COLLECTION), where('creatorId', '==', uid)));
  return snapshot.docs
    .map((item) => ({ ...(item.data() as LessonFolderRecord), id: item.id }))
    .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

export async function saveLessonFolder(folder: { id: string; name: string; createdTimestamp: number }, uid: string): Promise<void> {
  await setDoc(doc(db, LESSON_FOLDERS_COLLECTION, folder.id), removeUndefined({ ...folder, creatorId: uid }), { merge: true });
}

export async function deleteLessonFolder(folderId: string): Promise<void> {
  await deleteDoc(doc(db, LESSON_FOLDERS_COLLECTION, folderId));
}

export async function listProjectTemplates(): Promise<InteractiveVideoProject[]> {
  const snapshot = await getDocs(query(collection(db, PROJECT_TEMPLATES_COLLECTION), where('templateMeta.visibility', '==', 'platform')));

  return snapshot.docs
    .map((item) => item.data() as InteractiveVideoProject)
    .sort((a, b) => (b.templateMeta?.promotedAt || b.updatedTimestamp || 0) - (a.templateMeta?.promotedAt || a.updatedTimestamp || 0));
}

export async function promoteProjectToTemplate(
  project: InteractiveVideoProject,
  promoter: { uid: string; email?: string },
  options?: { category?: string; visibility?: 'platform' | 'organization'; audience?: 'creator' | 'learner' },
): Promise<InteractiveVideoProject> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('AUTHENTICATION_REQUIRED');
  const response = await fetch('/api/platform/templates/promote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ sourceProjectId: project.id, category: options?.category, audience: options?.audience, visibility: options?.visibility || 'platform' }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data.message || data.error || 'TEMPLATE_PROMOTION_FAILED'));
  return data.template as InteractiveVideoProject;
}

export async function loadUserProject(id: string): Promise<InteractiveVideoProject> {
  const snap = await getDoc(doc(db, PROJECTS_COLLECTION, id));
  if (!snap.exists()) throw new Error("Project not found");
  return { ...snap.data(), id: snap.id } as InteractiveVideoProject;
}
