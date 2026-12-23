import { aiAppCheckHeaders } from '../../../../../packages/infrastructure/src/client/aiAppCheck';
import { useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Loader2, Sparkles } from 'lucide-react';
import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { parseTranscriptImport } from '../../../../../packages/domain/src/project/transcriptImport';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';

type ProcessingStatus = 'awaiting' | 'processing' | 'ready' | 'error';

export function NewProjectProcessingScreen() {
  const { navigate } = useRouter();
  const { draft, updateDraft } = useProjects();
  const [status, setStatus] = useState<ProcessingStatus>(draft.transcript.length ? 'ready' : 'awaiting');
  const [message, setMessage] = useState(draft.transcript.length ? 'Uploaded transcript is ready.' : 'Upload a transcript or generate one with AI.');
  const [warning, setWarning] = useState('');

  const acceptTranscript = (segments: typeof draft.transcript, source: string) => {
    updateDraft({ transcript: segments, duration: Number(segments.at(-1)?.endTime) || draft.duration });
    setStatus('ready');
    setWarning(source === 'ai' ? 'AI-generated transcript: review every segment before publishing.' : 'Uploaded transcript accepted. Review timing and wording in the editor.');
    setMessage(`${segments.length} timed transcript segments are ready.`);
  };

  const handleUpload = async (file?: File) => {
    if (!file) return;
    try { acceptTranscript(parseTranscriptImport(file.name, await file.text()), 'upload'); }
    catch (error) { setStatus('error'); setMessage(error instanceof Error ? error.message : 'Unable to read this transcript.'); }
  };

  const generateFallbackTranscript = async () => {
    setStatus('processing'); setWarning(''); setMessage('Generating a draft transcript with AI...');
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/generate-transcript-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await aiAppCheckHeaders()), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ videoTitle: draft.title, videoTopic: draft.description, videoDuration: draft.duration || 120 }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(data.transcript) || !data.transcript.length) throw new Error(data.error || 'AI transcript generation failed.');
      acceptTranscript(data.transcript, 'ai');
    } catch (error) { setStatus('error'); setMessage(error instanceof Error ? error.message : 'Unable to generate an AI transcript.'); }
  };

  return (
    <AppScreen eyebrow="Processing" title="Prepare your lesson transcript." description="Upload timed captions first. If unavailable, generate an AI draft and review it before publishing." testId="new-project-processing-screen">
      <div className="panel stack">
        <div className="metric"><strong>{status === 'processing' ? 'Generating transcript' : status === 'ready' ? 'Transcript ready' : status === 'error' ? 'Transcript issue' : 'Transcript required'}</strong><span className="muted">{message}</span></div>
        {warning && <p className="new-project-details__warning" role="alert"><AlertCircle size={14} />{warning}</p>}
        {status === 'processing' && <p className="row muted"><Loader2 size={16} className="animate-spin" /> This may use organization AI credits.</p>}
        <label className="secondary-btn" style={{ cursor: 'pointer', justifyContent: 'center' }}><FileUp size={16} /> Upload SRT, VTT, or timestamped TXT<input type="file" accept=".srt,.vtt,.txt,text/plain" className="sr-only" onChange={(event) => void handleUpload(event.target.files?.[0])} /></label>
        <button className="secondary-btn" type="button" disabled={status === 'processing'} onClick={() => void generateFallbackTranscript()}><Sparkles size={16} /> Generate AI transcript fallback</button>
        <div className="row" style={{ justifyContent: 'space-between' }}><button className="secondary-btn" type="button" onClick={() => navigate('/app/projects/new/details')}>Back to details</button><button className="primary-btn" type="button" disabled={status !== 'ready'} onClick={() => navigate('/app/projects/new/success')}><CheckCircle2 size={16} /> Continue</button></div>
      </div>
    </AppScreen>
  );
}
