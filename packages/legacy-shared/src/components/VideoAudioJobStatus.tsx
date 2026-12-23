import type { TranscriptSegment } from '../../../domain/src/project/types';
import { useEffect, useState } from 'react';
import { fetchVideoAudioJob, fetchVideoTranscript, queueVideoTranscription, uploadedVideoId, type VideoAudioJob } from '../../../infrastructure/src/client/videoUploadService';

export function VideoAudioJobStatus({ videoUrl, hasTranscript = false, onUseTranscript }: { videoUrl: string; hasTranscript?: boolean; onUseTranscript?: (segments: TranscriptSegment[]) => void }) {
  const id = uploadedVideoId(videoUrl);
  const [job, setJob] = useState<VideoAudioJob | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [requestedId, setRequestedId] = useState<string | null>(null);
  useEffect(() => {
    setJob(null); setUnavailable(false);
    if (!id || requestedId !== id || hasTranscript) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    let awaitingQueue = 0;
    let queued = false;
    const poll = async () => {
      try {
        const result = await fetchVideoAudioJob(id);
        if (!active) return;
        setJob(result); setUnavailable(false); failures = 0;
        if (result.status === 'completed' && !result.transcription && !queued) {
          queued = true;
          try { await queueVideoTranscription(id); }
          catch (error) {
            if (active) setActionError(error instanceof Error ? error.message : 'Could not start transcription. Please retry.');
            return;
          }
          if (!active) return;
        }
        if (result.status === 'queued' || result.status === 'running' || ['queued', 'running'].includes(result.transcription?.status || '') || (result.status === 'completed' && !result.transcription && ++awaitingQueue <= 12)) timer = setTimeout(poll, 5000);
      } catch {
        if (!active) return;
        failures += 1;
        if (failures < 3) timer = setTimeout(poll, 5000);
        else setUnavailable(true);
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [id, requestedId, hasTranscript, reload]);
  if (!id || hasTranscript || !onUseTranscript) return null;
  if (requestedId !== id) return <button type="button" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700" onClick={() => { setActionError(''); setRequestedId(id); }}>Generate transcript</button>;
  const messages: Record<string, string> = {
    NO_AUDIO_STREAM: 'This video has no audio track. You can add a transcript manually.',
    VIDEO_TOO_LONG: 'Automatic transcription supports videos up to four hours long.',
    TRANSCRIPTION_LIMIT: 'Your monthly transcription allowance has been reached. You can add a transcript manually.',
    TRANSCRIPTION_SUBSCRIPTION_REQUIRED: 'An active paid subscription is required for automatic transcription.',
    GROQ_AUTH_FAILED: 'Automatic transcription is temporarily unavailable. You can add a transcript manually.',
    INVALID_MEDIA: 'This video could not be decoded. Try uploading another MP4 or WebM file.',
  };
  const transcription = job?.transcription;
  const useTranscript = async () => {
    setBusy(true); setActionError('');
    try {
      const result = await fetchVideoTranscript(id);
      if (!hasTranscript) onUseTranscript?.(result.segments);
    } catch { setActionError('Could not load the transcript. Please retry.'); }
    finally { setBusy(false); }
  };
  const queue = async () => {
    setBusy(true); setActionError('');
    try { await queueVideoTranscription(id); setReload(value => value + 1); }
    catch (error) { setActionError(error instanceof Error ? error.message : 'Could not start transcription.'); }
    finally { setBusy(false); }
  };
  return <div role="status" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
    {unavailable ? <button type="button" className="underline" onClick={() => setReload(value => value + 1)}>Check transcript progress</button>
      : !job ? 'Checking transcript progress…'
      : job.status === 'completed' ? <>
          {transcription?.status === 'completed' ? (transcription.segmentCount ? 'Transcript ready.' : 'No speech was detected. You can add a transcript manually.')
            : transcription?.status === 'failed' || transcription?.status === 'blocked' ? messages[transcription.error || ''] || 'Automatic transcription failed after retries. You can add a transcript manually.'
            : transcription ? `Transcribing audio (${transcription.nextChunk}/${transcription.chunkCount} chunks). You can keep editing.` : 'Preparing your transcript. You can keep editing.'}
          {transcription?.status === 'completed' && transcription.segmentCount > 0 && onUseTranscript && !hasTranscript && <button type="button" disabled={busy} className="ml-2 underline" onClick={() => void useTranscript()}>Use generated transcript</button>}
          {transcription?.status === 'blocked' && <button type="button" disabled={busy} className="ml-2 underline" onClick={() => void queue()}>Check allowance again</button>}
        </>
      : job.status === 'failed' ? messages[job.error || ''] || 'Could not prepare your transcript. You can still add a transcript manually.'
      : job.status === 'queued' ? 'Your transcript is queued. You can keep editing.'
      : 'Preparing your transcript. You can keep editing.'}
    {actionError && <p role="alert">{actionError} <button type="button" className="underline" disabled={busy} onClick={() => void queue()}>Try again</button></p>}
  </div>;
}
