import type { TranscriptSegment } from '../../../domain/src/project/types';
import { auth } from './firebase';

export type VideoUploadLimits = { planId: string; workspaceKind?: 'individual' | 'organization'; maxFileBytes: number; storageBytes: number; usedBytes: number };
async function request(path: string, body?: unknown) {
  if (!auth.currentUser) throw new Error('Sign in to upload videos.');
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(`/api/video-uploads${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Video upload failed.');
  return result;
}
export const fetchVideoUploadLimits = (): Promise<VideoUploadLimits> => request('/limits');
export type VideoAudioJob = {
  id: string; status: 'queued' | 'running' | 'completed' | 'failed'; stage: string;
  attempts: number; processedChunks: number; chunkCount: number; error: string | null;
  durationSeconds: number | null; updatedAt: number;
  transcription?: { status: 'queued' | 'running' | 'completed' | 'failed' | 'blocked'; error: string | null; nextChunk: number; chunkCount: number; segmentCount: number } | null;
};
export const fetchVideoAudioJob = (id: string): Promise<VideoAudioJob> => request(`/${encodeURIComponent(id)}/audio`);
export function uploadedVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'firebasestorage.googleapis.com') return null;
    const objectPath = decodeURIComponent(parsed.pathname.split('/o/')[1] || '');
    const match = /^lesson-videos\/[^/]+\/([0-9a-f-]{36})$/i.exec(objectPath);
    return match?.[1] || null;
  } catch { return null; }
}
export async function uploadLessonVideo(file: File, onProgress: (percent: number) => void, signal: AbortSignal) {
  const contentType = file.type || (file.name.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4');
  const { id, uploadUrl } = await request('', { name: file.name, size: file.size, contentType });
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('PUT', uploadUrl);
    xhr.timeout = 30 * 60_000;
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.setRequestHeader('x-goog-if-generation-match', '0');
    const cleanup = () => signal.removeEventListener('abort', abort);
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => { cleanup(); xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('Upload failed. Check your connection and retry.')); };
    xhr.onerror = () => { cleanup(); reject(new Error('Upload failed. Check your connection and retry.')); };
    xhr.ontimeout = () => { cleanup(); reject(new Error('Upload timed out. Please retry.')); };
    xhr.onabort = () => { cleanup(); reject(new Error('Upload cancelled.')); };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { cleanup(); reject(new Error('Upload cancelled.')); return; }
    xhr.send(file);
  });
  const { url } = await request(`/${id}/complete`, {});
  return url as string;
}

export const fetchVideoTranscript = (id: string): Promise<{ segments: TranscriptSegment[] }> => request(`/${encodeURIComponent(id)}/transcript`);
export const queueVideoTranscription = (id: string) => request(`/${encodeURIComponent(id)}/transcription`, {});
