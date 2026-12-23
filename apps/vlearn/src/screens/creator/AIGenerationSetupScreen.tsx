import { getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { DEFAULT_LESSON_THUMBNAIL } from '../../../../../packages/domain/src/shared/helpers';
import { LessonThumbnail, DefaultThumbnailTitle } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { generationCreditCost } from '../../../../../packages/domain/src/project/generationCost';
import { aiAppCheckHeaders } from '../../../../../packages/infrastructure/src/client/aiAppCheck';
import { VideoAudioJobStatus } from '../../../../../packages/legacy-shared/src/components/VideoAudioJobStatus';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent } from 'react';
import { AlignLeft, BarChart2, Bookmark, Bot, Check, CheckCircle2, Copy, CircleHelp, Clock3, Film, Info, Loader2, MessageSquare, Pause, Play, Rocket, Scale, Sparkles, Star, MousePointer, StickyNote, Terminal, Trash2, Upload, User } from 'lucide-react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useTheme } from '../../../../../packages/legacy-shared/src/app/providers/ThemeProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import type { TranscriptSegment } from '../../../../../packages/domain/src/project/types';
import { normalizePastedTranscript, parsePastedTranscript, parseTranscriptImport } from '../../../../../packages/domain/src/project/transcriptImport';
import { extractYouTubeVideoId } from './components/editor/player/useYouTubeEngine';

export type GenerationStyle = 'light' | 'balanced' | 'intensive';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type AICreationTypeKey = 'quiz' | 'blanks' | 'true-false' | 'confidence-answer' | 'prediction-pause' | 'spot-the-mistake' | 'popup-note' | 'concept-check' | 'hotspot' | 'code' | 'sticky-note' | 'chapters';

interface AICreationOption {
  key: AICreationTypeKey;
  title: string;
  subtitleDesktop: string;
  subtitleMobile: string;
  iconBgDark: string;
  iconBgLight: string;
  iconColorDark: string;
  iconColorLight: string;
  icon: typeof CircleHelp;
}

const CREATION_OPTIONS: AICreationOption[] = [
  {
    key: 'quiz',
    title: 'Quiz',
    subtitleDesktop: 'Add multiple choice questions',
    subtitleMobile: 'Ask multiple-choice questions',
    iconBgDark: '#312e81',
    iconBgLight: '#ede9fe',
    iconColorDark: '#a5b4fc',
    iconColorLight: '#7c3aed',
    icon: CircleHelp,
  },
  {
    key: 'blanks',
    title: 'Blanks',
    subtitleDesktop: 'Fill in the blanks questions',
    subtitleMobile: 'Fill in the blank questions',
    iconBgDark: '#064e3b',
    iconBgLight: '#ccfbf1',
    iconColorDark: '#6ee7b7',
    iconColorLight: '#0d9488',
    icon: AlignLeft,
  },
  {
    key: 'true-false',
    title: 'True/False',
    subtitleDesktop: 'Add true or false statements',
    subtitleMobile: 'Ask true or false questions',
    iconBgDark: '#78350f',
    iconBgLight: '#ffedd5',
    iconColorDark: '#fcd34d',
    iconColorLight: '#ea580c',
    icon: CheckCircle2,
  },
  { key: 'confidence-answer', title: 'Confidence + Answer', subtitleDesktop: 'Check understanding and confidence', subtitleMobile: 'Answer with confidence', iconBgDark: '#4c1d95', iconBgLight: '#f3e8ff', iconColorDark: '#ddd6fe', iconColorLight: '#7c3aed', icon: Sparkles },
  { key: 'prediction-pause', title: 'Predict', subtitleDesktop: 'Ask learners to predict what happens next', subtitleMobile: 'Predict what happens next', iconBgDark: '#164e63', iconBgLight: '#cffafe', iconColorDark: '#a5f3fc', iconColorLight: '#0891b2', icon: Sparkles },
  { key: 'spot-the-mistake', title: 'Spot Mistake', subtitleDesktop: 'Find issues in a visual scene', subtitleMobile: 'Find the mistake', iconBgDark: '#7f1d1d', iconBgLight: '#fee2e2', iconColorDark: '#fecaca', iconColorLight: '#dc2626', icon: MousePointer },
  {
    key: 'popup-note',
    title: 'Pop-up Note',
    subtitleDesktop: 'Add a note that appears during the video',
    subtitleMobile: 'Show a pop-up explanation',
    iconBgDark: '#0c4a6e',
    iconBgLight: '#e0f2fe',
    iconColorDark: '#7dd3fc',
    iconColorLight: '#0284c7',
    icon: MessageSquare,
  },
  {
    key: 'concept-check',
    title: 'Concept Check',
    subtitleDesktop: 'Add AI-powered tutor interaction',
    subtitleMobile: 'Get AI-powered explanations',
    iconBgDark: '#713f12',
    iconBgLight: '#fef3c7',
    iconColorDark: '#fde047',
    iconColorLight: '#d97706',
    icon: Bot,
  },
  {
    key: 'hotspot',
    title: 'Hotspot',
    subtitleDesktop: 'Invite visual exploration',
    subtitleMobile: 'Explore visual details',
    iconBgDark: '#3f1d5a',
    iconBgLight: '#f3e8ff',
    iconColorDark: '#d8b4fe',
    iconColorLight: '#9333ea',
    icon: MousePointer,
  },
  {
    key: 'code',
    title: 'Code practice',
    subtitleDesktop: 'Add a hands-on code exercise',
    subtitleMobile: 'Try a code exercise',
    iconBgDark: '#1e293b',
    iconBgLight: '#e2e8f0',
    iconColorDark: '#cbd5e1',
    iconColorLight: '#334155',
    icon: Terminal,
  },
  {
    key: 'sticky-note',
    title: 'Sticky note',
    subtitleDesktop: 'Capture a memorable takeaway',
    subtitleMobile: 'Save a key takeaway',
    iconBgDark: '#713f12',
    iconBgLight: '#fef3c7',
    iconColorDark: '#fde68a',
    iconColorLight: '#b45309',
    icon: StickyNote,
  },
  {
    key: 'chapters',
    title: 'Chapters',
    subtitleDesktop: 'Add chapters based on key topics',
    subtitleMobile: 'Add chapters automatically',
    iconBgDark: '#1e3a5f',
    iconBgLight: '#fef9c3',
    iconColorDark: '#93c5fd',
    iconColorLight: '#ca8a04',
    icon: Bookmark,
  },
];

function formatTime(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '--:--';

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function AIGenerationSetupScreen({ embedded = false, onComplete, actionContainer }: { embedded?: boolean; onComplete?: () => void; actionContainer?: HTMLElement | null } = {}) {
  const { match, navigate } = useRouter();
  const { projects, selectedProjectId, setSelectedProjectId, updateProject, reloadProject, getSaveState } = useProjects();
  const { theme } = useTheme();
  const { refreshCredits, user } = useAuth();

  const projectId = match.kind === 'editor' ? match.projectId : selectedProjectId;
  // Never fall back to another project when a deep-linked project is still
  // loading or unavailable. A fallback could generate interactions into the
  // wrong lesson.
  const project = projects.find((item) => item.id === projectId);
  const [videoDuration, setVideoDuration] = useState(project?.duration ?? 0);
  const [previewStarted, setPreviewStarted] = useState(false);
  useEffect(() => setPreviewStarted(false), [project?.videoUrl]);

  useEffect(() => {
    setVideoDuration(project?.duration ?? 0);
  }, [project?.id, project?.duration]);

  // Selection states
  const [selectedTypes, setSelectedTypes] = useState<Record<AICreationTypeKey, boolean>>({
    quiz: true,
    blanks: true,
    'true-false': true,
    'confidence-answer': true,
    'prediction-pause': true,
    'spot-the-mistake': true,
    'popup-note': true,
    'concept-check': true,
    hotspot: true,
    code: true,
    'sticky-note': true,
    chapters: true,
  });

  const [style, setStyle] = useState<GenerationStyle>('balanced');
  const [adaptivePractice, setAdaptivePractice] = useState(true);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [pauseAtInteractions, setPauseAtInteractions] = useState(true);
  const [avoidDuplicateTimestamps, setAvoidDuplicateTimestamps] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const generationRun = useRef(0);
  useEffect(() => () => { generationRun.current += 1; }, [projectId]);
  const [generationStep, setGenerationStep] = useState<string>('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isTranscriptConfirmationOpen, setIsTranscriptConfirmationOpen] = useState(false);
  const transcriptFileRef = useRef<HTMLInputElement>(null);
  const [transcriptImportError, setTranscriptImportError] = useState<string | null>(null);
  const [transcriptStatus, setTranscriptStatus] = useState<string | null>(null);
  const [pastedTranscript, setPastedTranscript] = useState('');
  const [isVideoUrlCopied, setIsVideoUrlCopied] = useState(false);

  if (!project) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-sm text-slate-400">No project selected.</p>
        <button
          type="button"
          className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-bold"
          onClick={() => navigate('/app/projects')}
        >
          Return to Projects
        </button>
      </div>
    );
  }

  const youtubeVideoId = project.videoType === 'youtube'
    ? extractYouTubeVideoId(project.videoUrl)
    : null;
  const youtubeThumbnailUrl = youtubeVideoId
    ? `https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`
    : undefined;

  const handleVideoMetadata = (duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;

    const roundedDuration = Math.round(duration);
    setVideoDuration(roundedDuration);

    if (Math.round(project.duration) !== roundedDuration) {
      updateProject(project.id, (current) => ({
        ...current,
        duration: roundedDuration,
      }));
    }
  };

  const toggleType = (key: AICreationTypeKey) => {
    setSelectedTypes((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const setCreationPreset = (keys: AICreationTypeKey[]) => {
    setSelectedTypes(
      Object.fromEntries(CREATION_OPTIONS.map(({ key }) => [key, keys.includes(key)])) as Record<AICreationTypeKey, boolean>,
    );
  };

  const handleTranscriptUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setTranscriptImportError('Transcript files must be smaller than 2 MB.');
      return;
    }

    try {
      const transcript: TranscriptSegment[] = parseTranscriptImport(file.name, await file.text());
      updateProject(project.id, (current) => ({
        ...current,
        transcript,
        updatedTimestamp: Date.now(),
      }));
      setTranscriptImportError(null);
      setTranscriptStatus(`Saved ${transcript.length} timed captions.`);
    } catch (error) {
      setTranscriptImportError(
        error instanceof Error ? error.message : 'Unable to import this transcript file.',
      );
    }
  };

  const handlePastedTranscript = () => {
    if (pastedTranscript.length > 2 * 1024 * 1024) {
      setTranscriptImportError('Pasted transcripts must be smaller than 2 MB.');
      return;
    }

    try {
      const formattedTranscript = normalizePastedTranscript(pastedTranscript);
      const transcript = parsePastedTranscript(formattedTranscript, videoDuration || project.duration);
      if (!transcript.length) throw new Error('Paste transcript text before importing it.');
      updateProject(project.id, (current) => ({ ...current, transcript, updatedTimestamp: Date.now() }));
      setPastedTranscript(formattedTranscript);
      setTranscriptImportError(null);
      setTranscriptStatus(`Saved ${transcript.length} timed captions from pasted text.`);
    } catch (error) {
      setTranscriptImportError(error instanceof Error ? error.message : 'Unable to import the pasted transcript.');
    }
  };

  const handleRemoveTranscript = () => {
    updateProject(project.id, (current) => ({ ...current, transcript: [], updatedTimestamp: Date.now() }));
    setPastedTranscript('');
    setTranscriptImportError(null);
    setTranscriptStatus('Transcript removed. Paste or upload a fresh copy when ready.');
  };

  const handleTranscriptPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData('text');
    const formatted = normalizePastedTranscript(pasted);
    if (formatted === pasted) return;

    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    setPastedTranscript((current) => `${current.slice(0, selectionStart)}${formatted}${current.slice(selectionEnd)}`);
  };

  const enabledTypeCount = Object.values(selectedTypes).filter(Boolean).length;
  // Estimates scale with timeline length and caption volume.
  const sectionEstimate = Math.max(1, Math.ceil((project.duration || 0) / 240), Math.ceil((project.transcript || []).reduce((sum, segment) => sum + segment.text.length, 0) / 7000));
  const perSection = style === 'light' ? 2 : style === 'intensive' ? 6 : 4;
  const creditEstimate = generationCreditCost(project.transcript || [], style, adaptivePractice);
  const interactionEstimate = `up to ${sectionEstimate * perSection}`;

  const hasTranscript = Boolean(project.transcript?.length);

  const copyVideoUrl = async () => {
    if (!project.videoUrl) return;
    try {
      await navigator.clipboard.writeText(project.videoUrl);
      setIsVideoUrlCopied(true);
      window.setTimeout(() => setIsVideoUrlCopied(false), 1800);
    } catch {
      setIsVideoUrlCopied(false);
    }
  };

  const handleStartGenerating = async () => {
    if (isGenerating) return;
    if (!hasTranscript) {
      setIsTranscriptConfirmationOpen(true);
      return;
    }

    // The server checks the current personal/workspace balance and member
    // allocation. A client estimate can be stale and organization creators
    // cannot access Billing; redirecting there would send them home.

    const run = ++generationRun.current;
    setIsGenerating(true);
    setGenerationError(null);
    setGenerationStep('Analyzing video transcript & key concepts...');

    try {
      if (getSaveState(project.id).status !== 'saved') throw new Error('Wait for your project to finish saving before generating.');
      const token = await user?.getIdToken();
      const key = `vlearn:generation:${user?.uid}:${project.id}`;
      let jobId = window.localStorage.getItem(key);
      if (!jobId) {
        const requestKey = window.localStorage.getItem(`${key}:request`) || crypto.randomUUID();
        window.localStorage.setItem(`${key}:request`, requestKey);
        const response = await fetch('/api/generate-interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await aiAppCheckHeaders()), Authorization: `Bearer ${token}`, 'Idempotency-Key': requestKey },
          body: JSON.stringify({ projectId: project.id, style, difficulty, adaptivePractice,
            types: Object.entries(selectedTypes).filter(([, enabled]) => enabled).map(([type]) => type), pauseAtInteractions, avoidDuplicateTimestamps }),
        });
        const data = await response.json();
        if (!response.ok || !data.jobId) throw new Error(data.message || data.error || 'Unable to queue generation');
        jobId = data.jobId;
        window.localStorage.setItem(key, jobId!);
      }
      while (generationRun.current === run) {
        const freshToken = await user?.getIdToken();
        const response = await fetch(`/api/generate-interactions/${jobId}`, { headers: { Authorization: `Bearer ${freshToken}` } });
        const data = await response.json();
        if (generationRun.current !== run) return;
        if (!response.ok) throw new Error(data.error || 'Unable to load generation progress');
        setGenerationStep(data.status === 'generating' ? `Generating ${data.completedChunks}/${data.totalChunks} timeline sections...` : `${data.status.charAt(0).toUpperCase()}${data.status.slice(1)}...`);
        if (data.status === 'failed') { window.localStorage.removeItem(key); window.localStorage.removeItem(`${key}:request`); await refreshCredits().catch(() => 0); throw new Error(data.error || 'Generation failed'); }
        if (data.status === 'completed') {
          await reloadProject(project.id);
          window.localStorage.removeItem(key); window.localStorage.removeItem(`${key}:request`);
          await refreshCredits().catch(() => 0);
          break;
        }
        await new Promise(resolve => window.setTimeout(resolve, 2000));
      }

      if (generationRun.current !== run) return;
      setSelectedProjectId(project.id);
      // Generated interactions are immediately editable in the main editor.
      // Keep the old review route parked for a future workflow.
      if (onComplete) onComplete(); else navigate(projectRoutes.editTimeline(project.id));
    } catch (err) {
      console.error(err);
      setGenerationError(
        err instanceof Error ? err.message : 'Unable to generate interactions. Please try again.',
      );
    } finally {
      if (generationRun.current === run) setIsGenerating(false);
    }
  };

  const handleGenerateClick = () => {
    if (!hasTranscript) {
      setIsTranscriptConfirmationOpen(true);
      return;
    }

    void handleStartGenerating();
  };

  const isLight = theme === 'light';

  return (
    <div
      className={`ai-setup ai-setup--${theme} ${embedded ? '' : 'min-h-screen'} w-full font-sans transition-colors duration-200 ${
        isLight ? 'bg-[#f8fafc] text-[#0f172a]' : 'bg-[#07111f] text-[#f8fafc]'
      }`}
      data-testid="ai-generation-setup-screen"
    >
      {/* Main Container */}
      <main className="max-w-[1340px] mx-auto px-0 py-0">
        {/* Modal / Card Container */}
        <div
          className={`rounded-2xl border p-3 sm:p-4 md:p-5 relative shadow-xl transition-all ${
            isLight
              ? 'bg-white border-slate-200/90 shadow-slate-200/50'
              : 'bg-[#0b1626] border-white/10 shadow-black/40'
          }`}
        >
          <div className="mb-4 border-b border-inherit pb-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#14b8a6]">AI auto-generate all interactions</p>
            <p className={`mt-0.5 text-[11px] leading-5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Choose types and coverage, then review the generated checkpoints.
            </p>
          </div>

          {/* Body: Split Columns on Desktop */}
          <div className={embedded ? "min-w-0" : "grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-6 lg:gap-8 items-start"}>
            {/* Left Rail / Video Details */}
            {!embedded && <div
              className={`rounded-xl p-3.5 md:p-4 border transition-all ${
                isLight ? 'bg-slate-50/70 border-slate-200/80' : 'bg-[#081220] border-white/10'
              }`}
            >
              <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 shadow-sm mb-3 group" style={{ containerType: 'inline-size' }}>
                {project.videoType === 'direct' ? (
                  <video
                    src={project.videoUrl}
                    poster={getProjectThumbnailUrl(project)}
                    muted
                    playsInline
                    preload="metadata"
                    aria-label={`${project.title || 'Project'} video preview`}
                    className="w-full h-full object-cover"
                    onLoadedMetadata={(event) => handleVideoMetadata(event.currentTarget.duration)}
                    onPlaying={() => setPreviewStarted(true)}
                  />
                ) : (
                  <LessonThumbnail src={getProjectThumbnailUrl(project)} title={project.title} alt={`${project.title || 'Project'} video thumbnail`} />
                )}
                {project.videoType === 'direct' && !previewStarted && getProjectThumbnailUrl(project) === DEFAULT_LESSON_THUMBNAIL && <DefaultThumbnailTitle title={project.title} />}
                <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                  <span className="w-10 h-10 rounded-full bg-black/60 border-2 border-white text-white flex items-center justify-center shadow-lg backdrop-blur-xs">
                    <Play className="w-4 h-4 fill-white ml-0.5" />
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-sm leading-snug line-clamp-2">
                  {project.title || 'Untitled project'}
                </h4>

                <div className="flex items-center justify-between pt-2 border-t border-inherit text-xs">
                  <span className="inline-flex items-center gap-1 text-slate-400 font-medium">
                    <Film className="w-3.5 h-3.5 text-slate-400" />
                    Full video
                  </span>
                  <span
                    className={`font-bold px-2.5 py-0.5 rounded-full font-mono text-[11px] ${
                      isLight ? 'bg-blue-50 text-blue-600 border border-blue-200/60' : 'bg-[#0f2442] text-[#38bdf8] border border-blue-500/20'
                  }`}
                >
                    {formatTime(videoDuration)}
                  </span>
                </div>
              </div>
            </div>}

            {/* Right Configuration Section */}
            <div className="space-y-6">
              {(project.videoType === 'youtube' || project.videoType === 'direct') && (
                <section
                  className={`rounded-xl border p-4 ${
                    isLight ? 'border-slate-200 bg-slate-50/60' : 'border-white/10 bg-[#081220]'
                  }`}
                >
                  <input
                    ref={transcriptFileRef}
                    type="file"
                    accept=".srt,.vtt,.txt,text/plain,text/vtt,application/x-subrip"
                    className="hidden"
                    onChange={handleTranscriptUpload}
                  />
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Upload className="h-4 w-4 text-[#14b8a6]" />
                        <h4 className="text-sm font-bold tracking-tight">Video transcript</h4>
                      </div>
                      <p className={`mt-1 text-xs leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {project.transcript?.length
                          ? `${project.transcript.length} timed captions ready for AI generation.`
                          : 'Upload your downloaded captions if YouTube subtitles cannot be fetched.'}
                      </p>
                      {!project.transcript?.length && (
                        <p className={`mt-2 max-w-md text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          Need a transcript?{' '}
                          <a
                            href="https://tactiq.io/tools/youtube-transcript"
                            target="_blank"
                            rel="noreferrer"
                            className="font-bold text-[#0f766e] underline underline-offset-2 hover:text-[#115e59]"
                          >
                            Download one from Tactiq
                          </a>{' '}
                          and upload the SRT, VTT, or TXT file here.
                        </p>
                      )}
                      {!project.transcript?.length && project.videoUrl && (
                        <div className={`mt-3 flex min-w-0 items-center gap-2 rounded-lg border p-2 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-slate-950/40'}`}>
                          <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-500" title={project.videoUrl}>
                            {project.videoUrl}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyVideoUrl()}
                            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-slate-200 px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/10"
                            aria-label="Copy YouTube link"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            {isVideoUrlCopied ? 'Copied' : 'Copy link'}
                          </button>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0f766e] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#115e59]"
                      onClick={() => transcriptFileRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {project.transcript?.length ? 'Replace transcript' : 'Upload transcript'}
                    </button>
                  </div>
                  <div className="mt-3 border-t border-inherit pt-3">
                    <label htmlFor="pasted-transcript" className="text-xs font-bold">
                      Or paste transcript text
                    </label>
                    <textarea
                      id="pasted-transcript"
                      value={pastedTranscript}
                      onChange={(event) => setPastedTranscript(event.target.value)}
                      onPaste={handleTranscriptPaste}
                      rows={5}
                      placeholder="Paste captions or transcript text here. Timestamps are optional."
                      className={`mt-2 w-full resize-y rounded-lg border p-2.5 text-xs leading-relaxed outline-none transition focus:border-[#14b8a6] focus:ring-2 focus:ring-[#14b8a6]/20 ${isLight ? 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400' : 'border-white/10 bg-slate-950/30 text-slate-100 placeholder:text-slate-500'}`}
                    />
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                        Supports SRT, VTT, and timestamped TXT files. Plain text is spaced across the video automatically.
                      </p>
                      <button
                        type="button"
                        onClick={handlePastedTranscript}
                        disabled={!pastedTranscript.trim()}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-[#0f766e] px-3 py-2 text-xs font-bold text-[#0f766e] transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-teal-950/30"
                      >
                        <AlignLeft className="h-3.5 w-3.5" />
                        Use pasted transcript
                      </button>
                    </div>
                  </div>
                  {project.transcript?.length ? (
                    <div className={`mt-3 rounded-lg border p-2.5 text-xs ${isLight ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-emerald-900/70 bg-emerald-950/30 text-emerald-100'}`}>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold" role="status">
                          <Check className="h-3.5 w-3.5" />
                          Saved transcript: {project.transcript.length} timed captions ready for AI generation.
                        </span>
                        <button
                          type="button"
                          onClick={handleRemoveTranscript}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-emerald-700/30 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove transcript
                        </button>
                      </div>
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[11px] font-bold">View saved captions</summary>
                        <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-emerald-700/15 bg-white/65 p-2 font-mono text-[10px] leading-5 text-[#24594d] dark:bg-slate-950/25 dark:text-emerald-100">
                          {project.transcript.map((segment) => `${formatTime(segment.startTime)} ${segment.text}`).join('\n')}
                        </pre>
                      </details>
                    </div>
                  ) : null}
                  <VideoAudioJobStatus videoUrl={project.videoUrl} hasTranscript={Boolean(project.transcript?.length)} onUseTranscript={transcript => updateProject(project.id, current => current.transcript?.length ? current : ({ ...current, transcript, updatedTimestamp: Date.now() }))} />
                  {transcriptStatus && (
                    <p className={`mt-2 text-xs font-medium ${transcriptImportError ? 'text-red-500' : isLight ? 'text-emerald-700' : 'text-emerald-300'}`} role="status">
                      {transcriptStatus}
                    </p>
                  )}
                  {transcriptImportError && (
                    <p className="mt-2 text-xs font-medium text-red-500" role="alert">
                      {transcriptImportError}
                    </p>
                  )}
                </section>
              )}

              {/* A compact picker keeps every interaction type discoverable without making setup feel long. */}
              <div className={`rounded-2xl border p-3 sm:p-4 ${isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#091526]/70'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-teal-500/15 text-[#14b8a6] flex items-center justify-center"><Sparkles className="w-4 h-4" /></span>
                    <div>
                      <h4 className="text-sm md:text-base font-bold tracking-tight">What should AI create?</h4>
                      <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{enabledTypeCount} of {CREATION_OPTIONS.length} selected</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setCreationPreset(CREATION_OPTIONS.map(({ key }) => key))} className={`rounded-md px-2 py-1 text-[11px] font-bold ${isLight ? 'text-teal-700 hover:bg-teal-50' : 'text-teal-300 hover:bg-teal-400/10'}`}>All</button>
                    <button type="button" onClick={() => setCreationPreset([])} className={`rounded-md px-2 py-1 text-[11px] font-bold ${isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/5'}`}>Clear</button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  <button type="button" onClick={() => setCreationPreset(['quiz', 'blanks', 'true-false'])} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50' : 'border-white/10 text-slate-300 hover:border-teal-400/50 hover:bg-teal-400/10'}`}>Assess understanding</button>
                  <button type="button" onClick={() => setCreationPreset(['popup-note', 'hotspot', 'sticky-note', 'concept-check', 'chapters'])} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50' : 'border-white/10 text-slate-300 hover:border-teal-400/50 hover:bg-teal-400/10'}`}>Guide learners</button>
                  <button type="button" onClick={() => setCreationPreset(['quiz', 'true-false'])} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50' : 'border-white/10 text-slate-300 hover:border-teal-400/50 hover:bg-teal-400/10'}`}>Quick check</button>
                  <button type="button" onClick={() => setCreationPreset(['popup-note', 'sticky-note', 'concept-check'])} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50' : 'border-white/10 text-slate-300 hover:border-teal-400/50 hover:bg-teal-400/10'}`}>Explain & reflect</button>
                  <button type="button" onClick={() => setCreationPreset(['hotspot', 'code', 'chapters'])} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50' : 'border-white/10 text-slate-300 hover:border-teal-400/50 hover:bg-teal-400/10'}`}>Explore & practise</button>
                  <button type="button" onClick={() => setCreationPreset(CREATION_OPTIONS.map(({ key }) => key))} className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${isLight ? 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100' : 'border-teal-400/30 bg-teal-400/10 text-teal-200 hover:bg-teal-400/20'}`}>Full lesson</button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                  {CREATION_OPTIONS.map((item) => {
                    const Icon = item.icon;
                    const isSelected = selectedTypes[item.key];

                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => toggleType(item.key)}
                        className={`relative text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2.5 min-h-[64px] group ${
                          isSelected
                            ? isLight
                              ? 'bg-white border-teal-500/80 ring-2 ring-teal-500/20 shadow-xs'
                              : 'bg-[#0f1f35] border-[#14b8a6] ring-1 ring-[#14b8a6]/40 shadow-sm'
                            : isLight
                            ? 'bg-white/60 border-slate-200 hover:border-slate-300 opacity-75'
                            : 'bg-[#091526]/60 border-white/10 hover:border-white/20 opacity-60'
                        }`}
                      >
                        <div
                            className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center shadow-2xs"
                            style={{
                              backgroundColor: isLight ? item.iconBgLight : item.iconBgDark,
                              color: isLight ? item.iconColorLight : item.iconColorDark,
                            }}
                          >
                            <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <strong className="block text-xs font-bold mb-0.5 truncate">{item.title}</strong>
                          <p
                            className={`text-[10px] leading-tight truncate ${
                              isLight ? 'text-slate-500' : 'text-slate-400'
                            }`}
                          >
                            <span className="hidden sm:inline">{item.subtitleDesktop}</span>
                            <span className="sm:hidden">{item.subtitleMobile}</span>
                          </p>
                        </div>
                        <div className={`w-4 h-4 shrink-0 rounded-full flex items-center justify-center transition-all ${isSelected ? 'bg-[#14b8a6] text-white' : isLight ? 'border border-slate-300 bg-white' : 'border border-slate-600 bg-slate-800'}`}>
                          {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Middle Configuration Controls: 3 Columns on Desktop */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                {/* Generation Style */}
                <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                    isLight ? 'bg-slate-50/50 border-slate-200' : 'bg-[#081220] border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#14b8a6]" />
                      <span className="text-xs font-bold tracking-tight">Generation style</span>
                      <Info className="w-3 h-3 text-slate-400 ml-auto cursor-help" />
                    </div>

                    <div
                      className={`grid grid-cols-3 p-1 rounded-lg border text-xs font-semibold ${
                        isLight ? 'bg-white border-slate-200' : 'bg-[#0b182b] border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setStyle('light')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          style === 'light'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        Light
                      </button>
                      <button
                        type="button"
                        onClick={() => setStyle('balanced')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          style === 'balanced'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Scale className="w-3 h-3" />
                        Balanced
                      </button>
                      <button
                        type="button"
                        onClick={() => setStyle('intensive')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          style === 'intensive'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Rocket className="w-3 h-3" />
                        Intensive
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 mt-2.5 leading-snug">
                    {style === 'light' && 'Light coverage focusing on major checkpoints.'}
                    {style === 'balanced' && 'Balanced coverage with recommended variety.'}
                    {style === 'intensive' && 'High density checkpoints throughout the whole lesson.'}
                    <span className="mt-2 block font-semibold">Estimated cost: {creditEstimate} AI credits. Longer lessons use more credits.</span>
                  </p>
                </div>

                {/* Difficulty */}
                <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                    isLight ? 'bg-slate-50/50 border-slate-200' : 'bg-[#081220] border-white/10'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 mb-2.5">
                      <BarChart2 className="w-3.5 h-3.5 text-[#14b8a6]" />
                      <span className="text-xs font-bold tracking-tight">Difficulty</span>
                      <Info className="w-3 h-3 text-slate-400 ml-auto cursor-help" />
                    </div>

                    <div
                      className={`grid grid-cols-3 p-1 rounded-lg border text-xs font-semibold ${
                        isLight ? 'bg-white border-slate-200' : 'bg-[#0b182b] border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setDifficulty('beginner')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          difficulty === 'beginner'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <User className="w-3 h-3" />
                        Beginner
                      </button>
                      <button
                        type="button"
                        onClick={() => setDifficulty('intermediate')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          difficulty === 'intermediate'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <BarChart2 className="w-3 h-3" />
                        Intermediate
                      </button>
                      <button
                        type="button"
                        onClick={() => setDifficulty('advanced')}
                        className={`py-1.5 rounded-md flex items-center justify-center gap-1 transition-all ${
                          difficulty === 'advanced'
                            ? isLight
                              ? 'bg-teal-50 border border-teal-500 text-teal-700 shadow-2xs font-bold'
                              : 'bg-[#132c44] border border-[#14b8a6] text-[#14b8a6] font-bold'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className="w-3 h-3" />
                        Advanced
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 mt-2.5 leading-snug">
                    {difficulty === 'beginner' && 'Straightforward recall and clarity questions.'}
                    {difficulty === 'intermediate' && 'Suitable for learners with some prior knowledge.'}
                    {difficulty === 'advanced' && 'Challenging questions with analytical depth.'}
                  </p>
                </div>

                <label className={`p-3.5 rounded-xl border text-xs ${isLight ? 'bg-slate-50/50 border-slate-200' : 'bg-[#081220] border-white/10'}`}>
                  <span className="flex items-center gap-2 font-bold"><input type="checkbox" checked={adaptivePractice} onChange={event => setAdaptivePractice(event.target.checked)} />Adaptive practice personalization</span>
                  <span className="mt-2 block leading-relaxed">Generate concept tags and six follow-ups across beginner, intermediate and advanced for quiz, true/false and fill-in-the-blank checkpoints. Practice is ungraded. Review questions before publishing; certification stays unchanged.</span>
                </label>

                {/* Video Behavior */}
                <div
                    className={`p-3.5 rounded-xl border flex flex-col justify-between ${
                    isLight ? 'bg-slate-50/50 border-slate-200' : 'bg-[#081220] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Pause className="w-3.5 h-3.5 text-[#14b8a6]" />
                    <span className="text-xs font-bold tracking-tight">Video behavior</span>
                    <Info className="w-3 h-3 text-slate-400 ml-auto cursor-help" />
                  </div>

                  <div className="space-y-3 pt-1">
                    <label className="flex items-center justify-between cursor-pointer gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                        <Pause className="w-3.5 h-3.5 text-slate-400" />
                        Pause video at interactions
                      </span>
                      <input
                        type="checkbox"
                        checked={pauseAtInteractions}
                        onChange={(e) => setPauseAtInteractions(e.target.checked)}
                        className="sr-only"
                      />
                      <div
                        onClick={() => setPauseAtInteractions(!pauseAtInteractions)}
                        className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                          pauseAtInteractions ? 'bg-[#14b8a6]' : isLight ? 'bg-slate-300' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-transform ${
                            pauseAtInteractions ? 'left-5' : 'left-0.5'
                          }`}
                        />
                      </div>
                    </label>

                    <label className="flex items-center justify-between cursor-pointer gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                        <Clock3 className="w-3.5 h-3.5 text-slate-400" />
                        Avoid duplicate timestamps
                      </span>
                      <input
                        type="checkbox"
                        checked={avoidDuplicateTimestamps}
                        onChange={(e) => setAvoidDuplicateTimestamps(e.target.checked)}
                        className="sr-only"
                      />
                      <div
                        onClick={() => setAvoidDuplicateTimestamps(!avoidDuplicateTimestamps)}
                        className={`w-10 h-5.5 rounded-full transition-colors relative cursor-pointer ${
                          avoidDuplicateTimestamps ? 'bg-[#14b8a6]' : isLight ? 'bg-slate-300' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white absolute top-0.5 transition-transform ${
                            avoidDuplicateTimestamps ? 'left-5' : 'left-0.5'
                          }`}
                        />
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              {/* Mobile Estimated Output Pill */}
              <div
                className={`md:hidden p-3.5 rounded-xl border flex items-center justify-center gap-3 text-xs font-semibold ${
                  isLight
                    ? 'bg-blue-50/80 border-blue-200/80 text-slate-800'
                    : 'bg-[#09182d] border-blue-500/20 text-slate-200'
                }`}
              >
                <span className="inline-flex items-center gap-1 text-[#14b8a6] font-bold">
                  <Sparkles className="w-3.5 h-3.5" />
                  {interactionEstimate} interactions
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Action Footer Bar */}
          <div
            className={`mt-4 pt-4 border-t flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 ${
              isLight ? 'border-slate-200' : 'border-white/10'
            }`}
          >
            {/* Desktop Estimated Output Box */}
            <div className="hidden md:flex items-center">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-500/15 text-[#14b8a6] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <span className="text-[11px] block text-slate-400 font-medium">Estimated output</span>
                  <strong className="text-sm font-bold text-[#14b8a6]">{interactionEstimate} interactions</strong>
                </div>
              </div>

            </div>

            {/* Actions */}
            {actionContainer ? createPortal(
<div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <button
                type="button"
                onClick={handleGenerateClick}
                disabled={isGenerating || enabledTypeCount === 0}
                className="inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-xl text-xs md:text-sm font-bold text-white bg-gradient-to-r from-[#fc7303] to-[#fc7303] shadow-md hover:brightness-105 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{generationStep || 'Generating...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate</span>
                  </>
                )}
              </button>
            </div>
, actionContainer) : (
<div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <button
                type="button"
                onClick={handleGenerateClick}
                disabled={isGenerating || enabledTypeCount === 0}
                className="inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-xl text-xs md:text-sm font-bold text-white bg-gradient-to-r from-[#fc7303] to-[#fc7303] shadow-md hover:brightness-105 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{generationStep || 'Generating...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate</span>
                  </>
                )}
              </button>
            </div>
)}
            {generationError && (
              <p role="alert" className="text-xs font-semibold text-red-600 md:max-w-sm md:text-right">
                {generationError}
              </p>
            )}
            {isGenerating && <p role="status" className="text-xs text-slate-500">Generation can take 3–5 minutes. Processing continues if you leave. Return and resume to check progress.</p>}
          </div>
        </div>
      </main>

      {isTranscriptConfirmationOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end bg-slate-950/55 p-3 backdrop-blur-sm sm:items-center sm:justify-center sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-transcript-confirmation-title"
        >
          <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl sm:p-6 ${
            isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/10 bg-[#0b1626] text-white'
          }`}>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Info className="h-5 w-5" />
              </div>
              <div>
                <h2 id="ai-transcript-confirmation-title" className="text-base font-bold">
                  Add a transcript to ground your questions
                </h2>
                <p className={`mt-1.5 text-sm leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  No transcript file or timed captions are available. Add captions from the actual video before generating questions so the answers reflect what learners hear.
                </p>
                <p className={`mt-2 text-xs leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  A title or description is not a transcript. No AI credits have been used.
                </p>
                <div className={`mt-4 rounded-xl border p-3 text-xs leading-relaxed ${isLight ? 'border-teal-100 bg-teal-50 text-teal-900' : 'border-teal-900/60 bg-teal-950/30 text-teal-100'}`}>
                  <p className="font-bold">Quick way to get YouTube captions</p>
                  <p className="mt-1">Open Tactiq’s YouTube Transcript tool, paste the video URL, download the transcript, then upload it in the editor.</p>
                  <a
                    href="https://tactiq.io/tools/youtube-transcript"
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex min-h-10 items-center font-bold text-[#0f766e] underline underline-offset-2 hover:text-[#115e59]"
                  >
                    Open Tactiq transcript tool <span aria-hidden="true" className="ml-1">↗</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setIsTranscriptConfirmationOpen(false)}
                className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                  isLight ? 'text-slate-600 hover:bg-slate-100' : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsTranscriptConfirmationOpen(false);
                  if (onComplete) onComplete(); else navigate(projectRoutes.editTimeline(project.id));
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#e36300]"
              >
                <Upload className="h-4 w-4" />
                Return to editor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
