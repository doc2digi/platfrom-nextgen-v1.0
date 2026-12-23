import { auth } from './firebase';
import type { LearnerFolders, LearnerFolderAction } from '../../../domain/src/project/learnerFolders';

export async function learnerFolders(action?: LearnerFolderAction): Promise<LearnerFolders> {
  const uid = auth.currentUser?.uid;
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to organize your lessons.');
  const response = await fetch('/api/learner-folders', { method: action ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(action ? { 'Content-Type': 'application/json' } : {}) }, ...(action ? { body: JSON.stringify(action) } : {}) });
  const unavailable = () => new Error('The folder service is unavailable. Refresh the page and try again.');
  if (!response.headers.get('content-type')?.includes('application/json')) throw unavailable();
  let data;
  try { data = await response.json(); } catch { throw unavailable(); }
  if (uid !== auth.currentUser?.uid) throw new Error('Your account changed. Reload your folders.');
  if (!response.ok) throw new Error(data.message || 'Unable to organize your lessons.');
  if (!data || !Array.isArray(data.folders) || !data.lessonFolders || typeof data.lessonFolders !== 'object' || Array.isArray(data.lessonFolders)) throw unavailable();
  return data;
}
