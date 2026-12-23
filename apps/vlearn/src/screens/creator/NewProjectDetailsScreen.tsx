import { LessonThumbnail, DefaultThumbnailTitle } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { VideoUploadInput } from '../../../../../packages/legacy-shared/src/components/VideoUploadInput';
import { VideoAudioJobStatus } from '../../../../../packages/legacy-shared/src/components/VideoAudioJobStatus';
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronDown, Image, Link2, Loader2, Play, Sparkles, Youtube } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getYouTubeThumbnailUrl, parseYouTubeUrl, DEFAULT_LESSON_THUMBNAIL } from '../../../../../packages/domain/src/shared/helpers';

type YouTubeMetadata = { title: string; authorName: string; thumbnailUrl: string };

export function NewProjectDetailsScreen({ testId = 'new-project-details-screen' }: { testId?: string }) {
  const { user, accountAccess } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);
  const { draft, updateDraft, finalizeDraft } = useProjects();
  const { navigate } = useRouter();
  const [metadataMessage, setMetadataMessage] = useState('');
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showYouTubePreview, setShowYouTubePreview] = useState(false);
  const [previewStarted, setPreviewStarted] = useState(false);
  useEffect(() => setPreviewStarted(false), [draft.sourceValue]);
  const [showErrors, setShowErrors] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const fetchedSourceRef = useRef<string | null>(null);
  const latestDraftRef = useRef(draft);
  latestDraftRef.current = draft;

  const sourceType = draft.sourceType || 'youtube';
  const sourceValue = draft.sourceValue.trim();
  const youtubeVideoId = sourceType === 'youtube' ? parseYouTubeUrl(sourceValue) : null;
  const validHostedUrl = (() => {
    if (sourceType !== 'upload') return false;
    try { return new URL(sourceValue).protocol === 'https:'; } catch { return false; }
  })();
  const validSource = sourceType === 'youtube' ? Boolean(youtubeVideoId) : validHostedUrl;
  const titleValid = draft.title.trim().length >= 2;
  const canCreate = validSource && titleValid && !uploadBusy;
  const sourceLabel = sourceType === 'youtube' ? 'YouTube video' : 'Hosted video';
  const sourcePlaceholder = sourceType === 'youtube' ? 'Paste a YouTube video link' : 'https://cdn.example.com/lesson.mp4';
  const previewThumbnail = draft.thumbnailUrl.trim() || (youtubeVideoId ? getYouTubeThumbnailUrl(sourceValue) : undefined) || DEFAULT_LESSON_THUMBNAIL;

  const loadMetadata = async (force = false) => {
    if (!youtubeVideoId || !sourceValue || isLoadingMetadata) return;
    if (!force && fetchedSourceRef.current === sourceValue) return;
    fetchedSourceRef.current = sourceValue;
    setIsLoadingMetadata(true);
    setMetadataMessage('Finding video details…');
    try {
      const token = user ? await user.getIdToken() : '';
      const response = await fetch(`/api/youtube-metadata?videoUrl=${encodeURIComponent(sourceValue)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await response.json() as YouTubeMetadata & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not find video details.');
      if (latestDraftRef.current.sourceValue.trim() !== sourceValue || latestDraftRef.current.sourceType === 'upload') return;
      const current = latestDraftRef.current;
      updateDraft({
        title: current.title.trim() || data.title,
        description: current.description.trim() || `An interactive lesson based on "${data.title}" from ${data.authorName}.`,
        thumbnailUrl: current.thumbnailUrl.trim() || data.thumbnailUrl,
      });
      setMetadataMessage('Video details added. Edit anything before creating.');
    } catch (error) {
      setMetadataMessage(error instanceof Error ? error.message : 'Could not find video details. Add them manually.');
    } finally {
      setIsLoadingMetadata(false);
    }
  };

  useEffect(() => {
    if (!youtubeVideoId) return;
    const timer = window.setTimeout(() => { void loadMetadata(); }, 500);
    return () => window.clearTimeout(timer);
  }, [youtubeVideoId, sourceValue, user?.uid, isLoadingMetadata]);

  const switchSource = () => {
    const next = sourceType === 'youtube' ? 'upload' : 'youtube';
    updateDraft({ sourceType: next, sourceValue: '', thumbnailUrl: '' });
    fetchedSourceRef.current = null;
    setShowYouTubePreview(false);
    setMetadataMessage('');
    setShowErrors(false);
  };

  const handleCreate = () => {
    setShowErrors(true);
    if (!canCreate) return;
    const project = finalizeDraft();
    navigate(projectRoutes.editTimeline(project.id));
  };

  return (
    <section className="lesson-create" data-testid={testId}>
      <header className="lesson-create__header">
        <button type="button" className="lesson-create__back" onClick={() => navigate(workspaceRoutes.home)}><ArrowLeft size={16} /> Back </button>
        <h1>Bring your video to life.</h1>
        <p>Add your video and a few details. Your lesson opens in the studio, ready for checkpoints and chapters.</p>
      </header>

      <div className="lesson-create__layout">
        <div className="lesson-create__form" aria-label="Create a lesson">
          <section className="lesson-create__block" aria-labelledby="lesson-create-video-heading">
            <div className="lesson-create__block-heading"><span className="lesson-create__number">01</span><div><h2 id="lesson-create-video-heading">Your video</h2><p>The starting point for your lesson.</p></div></div>
            <div className="lesson-create__source-type"><span className="lesson-create__source-badge">{sourceType === 'youtube' ? <Youtube size={16} /> : <Link2 size={16} />}{sourceLabel}</span><button type="button" disabled={uploadBusy} onClick={switchSource}>Switch to {sourceType === 'youtube' ? 'hosted video' : 'YouTube'} <ArrowRight size={14} /></button></div>
            {sourceType === 'upload' && <VideoUploadInput onBusyChange={setUploadBusy} onUploaded={(url, name, duration) => updateDraft({ sourceValue: url, duration, title: draft.title.trim() || name })} />}
            {sourceType === 'upload' && <VideoAudioJobStatus videoUrl={draft.sourceValue} />}
            <label className="lesson-create__label" htmlFor="project-video-source">{sourceType === 'youtube' ? 'YouTube video URL' : 'Direct video URL'} <span>Required</span></label>
            <div className={`lesson-create__input-wrap${showErrors && !validSource ? ' lesson-create__input-wrap--error' : ''}`}><Link2 size={18} /><input id="project-video-source" type="url" value={draft.sourceValue} onChange={(event) => { updateDraft({ sourceValue: event.target.value }); setShowYouTubePreview(false); }} placeholder={sourcePlaceholder} autoComplete="url" /></div>
            <p className="lesson-create__field-note">{sourceType === 'youtube' ? 'Watch, Shorts, live, and share links work.' : 'Use a publicly reachable HTTPS link to the video file.'}</p>
            {showErrors && !validSource && <p className="lesson-create__error" role="alert"><AlertCircle size={14} /> {sourceType === 'youtube' ? 'Enter a valid YouTube link.' : 'Enter a valid HTTPS video URL.'}</p>}
            {validSource && <p className="lesson-create__valid"><CheckCircle2 size={15} /> Video link looks good</p>}
          </section>

          <section className="lesson-create__block" aria-labelledby="lesson-create-details-heading">
            <div className="lesson-create__block-heading"><span className="lesson-create__number">02</span><div><h2 id="lesson-create-details-heading">Lesson details</h2><p>Give learners a clear reason to watch.</p></div></div>
            <label className="lesson-create__label" htmlFor="project-title">Lesson title <span>Required</span></label>
            <input id="project-title" className={`lesson-create__input${showErrors && !titleValid ? ' lesson-create__input--error' : ''}`} type="text" value={draft.title} onChange={(event) => updateDraft({ title: event.target.value })} placeholder="What will learners learn?" maxLength={120} />
            {showErrors && !titleValid && <p className="lesson-create__error" role="alert"><AlertCircle size={14} /> Add a title with at least two characters.</p>}
            <label className="lesson-create__label lesson-create__label--spaced" htmlFor="project-description">Short description <span>Optional</span></label>
            <textarea id="project-description" className="lesson-create__textarea" value={draft.description} onChange={(event) => updateDraft({ description: event.target.value })} placeholder="A sentence about the skill or idea this lesson teaches…" rows={3} maxLength={500} />
            {sourceType === 'youtube' && <p className="lesson-create__metadata" role="status">{isLoadingMetadata ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {metadataMessage || 'Paste a YouTube link to fill the title and description automatically.'}</p>}
            <button type="button" className="lesson-create__more" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}><Image size={16} /> Thumbnail options <ChevronDown size={15} className={showMore ? 'lesson-create__chevron--open' : ''} /></button>
            {showMore && <div className="lesson-create__more-content"><label className="lesson-create__label" htmlFor="project-thumbnail">Custom thumbnail URL <span>Optional</span></label><input id="project-thumbnail" className="lesson-create__input" type="url" value={draft.thumbnailUrl} onChange={(event) => updateDraft({ thumbnailUrl: event.target.value })} placeholder="https://example.com/thumbnail.jpg" /><p className="lesson-create__field-note">YouTube thumbnails are added automatically when available.</p></div>}
          </section>
          <div className="lesson-create__footer"><p><Check size={15} /> You can edit everything later in the studio.</p><button type="button" className="lesson-create__submit" disabled={uploadBusy} onClick={handleCreate}>Create lesson <ArrowRight size={17} /></button></div>
        </div>

        <aside className="lesson-create__aside">
          <div className="lesson-create__preview-card"><div className="lesson-create__aside-top"><span>LESSON PREVIEW</span><span>{validSource ? 'VIDEO READY' : 'AWAITING VIDEO'}</span></div>
            <div className="lesson-create__preview-media" style={{ containerType: 'inline-size' }}>
              {youtubeVideoId && showYouTubePreview ? <iframe src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0`} title="YouTube video preview" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /> : previewThumbnail ? <LessonThumbnail src={previewThumbnail} title={draft.title.trim() || 'Your lesson title'} alt="Video thumbnail preview" /> : <div className="lesson-create__preview-empty"><Play size={25} fill="currentColor" /><span>Your video preview will appear here</span></div>}
              {youtubeVideoId && !showYouTubePreview && <button type="button" className="lesson-create__play" aria-label="Play video preview" onClick={() => setShowYouTubePreview(true)}><Play size={20} fill="currentColor" /></button>}
              {validHostedUrl && <video controls preload="none" poster={previewThumbnail} src={sourceValue} aria-label="Hosted video preview" onPlaying={() => setPreviewStarted(true)} />}
              {validHostedUrl && !previewStarted && previewThumbnail === DEFAULT_LESSON_THUMBNAIL && <DefaultThumbnailTitle title={draft.title.trim() || 'Your lesson title'} />}
            </div>
            <div className="lesson-create__preview-copy"><span>YOUR NEW LESSON</span><strong>{draft.title.trim() || 'Your lesson title'}</strong><p>{draft.description.trim() || 'A short description will help learners know what to expect.'}</p></div>
          </div>
          <div className="lesson-create__next"><Sparkles size={18} /><div><strong>What happens next?</strong><p>Your lesson opens in the editor. Add questions, chapters, notes, and sharing when you’re ready.</p></div></div>
        </aside>
      </div>
    </section>
  );
}
