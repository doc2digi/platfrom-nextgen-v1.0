export type LearnerFolder = { id: string; name: string; parentId?: string };
export type LearnerFolders = { folders: LearnerFolder[]; lessonFolders: Record<string, string> };
export type LearnerFolderAction = { action: 'create'; name: string; parentId?: string } | { action: 'rename'; folderId: string; name: string } | { action: 'delete'; folderId: string } | { action: 'move'; deploymentId: string; folderId: string | null };
export const emptyLearnerFolders = (): LearnerFolders => ({ folders: [], lessonFolders: {} });

export const MAX_LEARNER_FOLDER_DEPTH = 3;

export function learnerFolderPath(folders: LearnerFolder[], folderId: string): LearnerFolder[] {
  const path: LearnerFolder[] = [];
  const seen = new Set<string>();
  let current = folders.find(folder => folder.id === folderId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    const parentId = current.parentId;
    current = folders.find(folder => folder.id === parentId);
  }
  return path;
}

export function updateLearnerFolders(current: LearnerFolders, input: LearnerFolderAction, newId: string): LearnerFolders {
  const invalid = (message: string): never => { throw Object.assign(new Error(message), { status: 400 }); };
  const folders = current.folders.map(folder => ({ ...folder }));
  const lessonFolders = { ...current.lessonFolders };
  if (!input || typeof input !== 'object') invalid('Choose a folder action.');
  if (input.action === 'create' || input.action === 'rename') {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name || name.length > 60) invalid('Folder names must contain 1–60 characters.');
    const existing = input.action === 'rename' ? folders.find(folder => folder.id === input.folderId) : undefined;
    if (input.action === 'rename' && !existing) invalid('Folder not found. Refresh your folders.');
    const parentId = input.action === 'create' ? input.parentId : existing?.parentId;
    if (input.action === 'create' && parentId !== undefined) {
      if (typeof parentId !== 'string' || !folders.some(folder => folder.id === parentId)) invalid('Parent folder not found. Refresh your folders.');
      if (learnerFolderPath(folders, parentId).length >= MAX_LEARNER_FOLDER_DEPTH) invalid('Folders can have up to 3 levels.');
    }
    if (folders.some(folder => folder.parentId === parentId && folder.id !== existing?.id && folder.name.toLowerCase() === name.toLowerCase())) {
      invalid('A folder with this name already exists here.');
    }
    if (existing) existing.name = name;
    else {
      if (folders.length >= 100) invalid('You can create up to 100 folders.');
      folders.push({id: newId, name, ...(parentId ? {parentId} : {})});
    }
  } else if (input.action === 'delete') {
    const folder = folders.find(item => item.id === input.folderId);
    if (!folder) return invalid('Folder not found. Refresh your folders.');
    const siblingNames = new Set(folders.filter(item => item.id !== folder.id && item.parentId === folder.parentId).map(item => item.name.toLowerCase()));
    const children = folders.filter(item => item.parentId === folder.id);
    if (children.some(child => siblingNames.has(child.name.toLowerCase()))) {
      invalid('Rename the conflicting subfolder before deleting this folder.');
    }
    for (const child of children) {
      if (folder.parentId) child.parentId = folder.parentId;
      else delete child.parentId;
    }
    for (const [deploymentId, assignedFolder] of Object.entries(lessonFolders)) {
      if (assignedFolder !== folder.id) continue;
      if (folder.parentId) lessonFolders[deploymentId] = folder.parentId;
      else delete lessonFolders[deploymentId];
    }
    return {folders: folders.filter(item => item.id !== folder.id), lessonFolders};
  } else if (input.action === 'move') {
    if (typeof input.deploymentId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/.test(input.deploymentId)) invalid('Invalid lesson.');
    if (input.folderId !== null && !folders.some(folder => folder.id === input.folderId)) invalid('Folder not found. Refresh your folders.');
    if (input.folderId === null) delete lessonFolders[input.deploymentId];
    else {
      if (!Object.hasOwn(lessonFolders, input.deploymentId) && Object.keys(lessonFolders).length >= 2000) invalid('Folder organization supports up to 2,000 lessons.');
      return { folders, lessonFolders: { ...lessonFolders, [input.deploymentId]: input.folderId } };
    }
  } else invalid('Choose a valid folder action.');
  return { folders, lessonFolders };
}
