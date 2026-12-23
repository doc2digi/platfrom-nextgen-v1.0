import { useEffect, useRef, useState } from 'react';
import { fetchVideoUploadLimits, uploadLessonVideo, type VideoUploadLimits } from '../../../infrastructure/src/client/videoUploadService';

const formatBytes = (bytes: number) => bytes >= 1024 ** 3 ? `${Math.round(bytes / 1024 ** 3 * 10) / 10} GiB` : `${Math.round(bytes / 1024 ** 2)} MiB`;
export function VideoUploadInput({ onUploaded, onBusyChange }: {
  onUploaded: (url: string, name: string, duration: number) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [limits, setLimits] = useState<VideoUploadLimits | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    fetchVideoUploadLimits().then(value => { if (active) setLimits(value); }).catch(reason => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => () => { abort.current?.abort(); }, []);
  useEffect(() => {
    if (progress === null) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [progress !== null]);
  async function upload(file: File) {
    setError('');
    if (!limits || !limits.maxFileBytes) return;
    if (file.size > limits.maxFileBytes || file.size + limits.usedBytes > limits.storageBytes) { setError('This file exceeds your file size or available storage limit.'); return; }
    if (!/\.(mp4|webm)$/i.test(file.name)) { setError('Choose an MP4 or WebM file.'); return; }
    const controller = new AbortController();
    abort.current = controller;
    setProgress(0);
    onBusyChange(true);
    try {
      // Read local metadata before consuming an upload reservation.
      const duration = await new Promise<number>((resolve, reject) => {
        const video = document.createElement('video');
        const localUrl = URL.createObjectURL(file);
        const finish = (value?: number) => { clearTimeout(timer); URL.revokeObjectURL(localUrl); video.removeAttribute('src'); video.load(); value ? resolve(value) : reject(new Error('Cannot read this video. Choose a browser-compatible MP4 or WebM file.')); };
        const timer = setTimeout(() => finish(), 15_000);
        video.preload = 'metadata';
        video.onloadedmetadata = () => finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined);
        video.onerror = () => finish();
        video.src = localUrl;
      });
      if (controller.signal.aborted) return;
      const url = await uploadLessonVideo(file, setProgress, controller.signal);
      if (!controller.signal.aborted) onUploaded(url, file.name.replace(/\.[^.]+$/, ''), duration);
    } catch (reason) { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Upload failed.'); }
    finally { setProgress(null); onBusyChange(false); setReload(value => value + 1); }
  }
  return <div className="my-4 rounded-xl border border-slate-200 p-4">
    <strong className="text-sm">Upload a video file</strong>
    {!limits ? <p className="mt-2 text-xs">Checking upload access…</p> : !limits.maxFileBytes
      ? <p className="mt-2 text-sm">{limits.workspaceKind === 'organization'
        ? 'Video file uploads require an active subscription for your organization. Contact your organization or platform administrator to check the workspace subscription.'
        : 'Video uploads require an active Creator, Academy, or Organisation subscription.'} You can still use YouTube and hosted video links.</p>
      : <><p className="my-2 text-xs">MP4 or WebM · Up to {formatBytes(limits.maxFileBytes)} per file · {formatBytes(limits.usedBytes)} of {formatBytes(limits.storageBytes)} used (including pending uploads).</p>
        <input aria-label="Upload video file" type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={progress !== null} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
      </>}
    {progress !== null && <div role="status" className="mt-3 text-sm"><progress max={100} value={progress} aria-label="Video upload progress" /> {progress === 100 ? 'Validating video…' : `${progress}% uploaded`} <button type="button" onClick={() => abort.current?.abort()} className="ml-3 underline">Cancel</button></div>}
    {error && <p role="alert" className="mt-2 text-sm text-red-700">{error} {!limits && <button type="button" className="underline" onClick={() => setReload(value => value + 1)}>Retry</button>}</p>}
  </div>;
}
