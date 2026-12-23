import type { AIQASettings } from '../../../../../packages/domain/src/project/aiQA';
import { AIQASettingsPanel } from './components/editor/AIQASettingsPanel';
import { aiAppCheckHeaders } from '../../../../../packages/infrastructure/src/client/aiAppCheck';
import { VideoAudioJobStatus } from '../../../../../packages/legacy-shared/src/components/VideoAudioJobStatus';
import { AssessmentQuestionInput, type AssessmentResponse } from '../public/AssessmentQuestionInput';
import { AIGenerationSetupScreen } from './AIGenerationSetupScreen';
import { StudyMaterialsWorkspace } from './components/editor/StudyMaterialsWorkspace';
import { runAssessmentGeneration, individualGenerationRequest } from "../../../../../packages/infrastructure/src/client/aiGenerationService";
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AssessmentWorkspace } from './components/editor/AssessmentWorkspace';
import { WorkspaceNavigation } from './components/editor/WorkspaceNavigation';
import type { AnyInteraction, VideoNote, ProjectPublishingConfig, LearnerExperienceConfig, Bookmark as ProjectBookmark, TranscriptSegment } from '../../../../../packages/domain/src/project/types';
import { buildPublishedVideoManifest } from '../../../../../packages/domain/src/publishing';
import { toPublishedRuntimeProject, type PublishedDeployment } from '../../../../../packages/domain/src/deployment';
import { parseTranscriptImport } from '../../../../../packages/domain/src/project/transcriptImport';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { InteractionEditorModal } from './components/editor/InteractionEditorModal';
import { MobileLessonWorkspace } from './components/editor/MobileLessonWorkspace';
import { OnDemandAIQAModal } from './components/editor/OnDemandAIQAModal';
import { LessonDetailsDialog, type LessonDetailsValues } from './components/editor/LessonDetailsDialog';
import { PublishDialog } from './components/publishing/PublishDialog';
import { CertificateCard } from '../public/CertificateDocument';
import { PublishedEmbedRuntime } from '../public/PublishedEmbedScreen';
import { InteractiveVideoPlayer, type InteractiveVideoPlayerHandle } from './components/editor/player/VideoPlayer';
import { detectVideoType, formatTime, getYouTubeThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { VLearnLogo, VLearnLogoMark } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { ArrowLeft, Bot, CheckCircle2, ChevronDown, CirclePlus, Copy, FileText, Pencil, Search, Share2, Sparkles, Trash2, Upload } from 'lucide-react';

type WorkspaceTab = 'generate' | 'questions' | 'assessment' | 'ai' | 'notes' | 'captions' | 'chapters' | 'summaries' | 'resources';
type WorkspaceMode = 'editor' | 'learner';
type InteractionFilter =
  | 'all'
  | 'quiz'
  | 'blanks'
  | 'true-false'
  | 'pop-ups'
  | 'hotspots'
  | 'concept-check';

const filterOptions: Array<{ id: InteractionFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'blanks', label: 'Blanks' },
  { id: 'true-false', label: 'True/False' },
  { id: 'pop-ups', label: 'Pop-ups' },
  { id: 'hotspots', label: 'Hotspots' },
  { id: 'concept-check', label: 'Concept Check' },
];

function getInteractionMeta(type: AnyInteraction['type']) {
  switch (type) {
    case 'multiple-choice':
      return { label: 'Quiz', short: 'Q' };
    case 'fill-blank':
      return { label: 'Fill Blank', short: 'B' };
    case 'true-false':
      return { label: 'True / False', short: 'T' };
    case 'popup-text':
      return { label: 'Pop-up', short: 'P' };
    case 'sticky-note':
      return { label: 'Sticky Note', short: 'N' };
    case 'hotspot':
      return { label: 'Hotspot', short: 'H' };
    case 'concept-check':
      return { label: 'Concept Check', short: 'C' };
    case 'code':
      return { label: 'Code Sandbox', short: '</>' };
    default:
      return { label: 'Interaction', short: 'â€¢' };
  }
}

export function LessonWorkspaceScreen({
  defaultTab = 'questions',
  learnerOnly = false,
  insideAppShell = false,
}: {
  defaultTab?: WorkspaceTab;
  learnerOnly?: boolean;
  insideAppShell?: boolean;
}) {
  const {
    projects,
    templates,
    selectedProjectId,
    setSelectedProjectId,
    updateProject,
    getSaveState,
    retryProjectSave,
    reloadProject,
  } = useProjects();
  const { match, navigate } = useRouter();
  const { user, displayName, accountAccess, refreshCredits } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);

  const projectId = 'projectId' in match ? match.projectId : selectedProjectId;
  const project = projects.find((item) => item.id === projectId) ?? templates.find((item) => item.id === projectId);

  if (!project) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-sm text-slate-400">No lesson selected.</p>
        <button
          type="button"
          className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-bold"
          onClick={() => navigate('/app/projects')}
        >
          Return to Lessons
        </button>
      </div>
    );
  }

  const playerRef = useRef<InteractiveVideoPlayerHandle>(null);
  const transcriptFileRef = useRef<HTMLInputElement>(null);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(learnerOnly ? 'learner' : 'editor');
  const [aiActionContainer, setAIActionContainer] = useState<HTMLDivElement | null>(null);
  const manualPlayerRef = useRef<InteractiveVideoPlayerHandle>(null);
  const [manualTime, setManualTime] = useState(0);
  const [manualTimestamp, setManualTimestamp] = useState(0);
  const [generationChoice, setGenerationChoice] = useState<'ai' | 'manual' | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(learnerOnly ? 'chapters' : defaultTab);
  const [certificationEnabled, setCertificationEnabled] = useState(Boolean(project.publishing?.certification?.enabled));
  const [isAssessmentPreviewOpen, setIsAssessmentPreviewOpen] = useState(false);
  const [assessmentPreviewAnswers, setAssessmentPreviewAnswers] = useState<Record<string, AssessmentResponse>>({});
  const [assessmentPreviewScore, setAssessmentPreviewScore] = useState<number | null>(null);
  const [generatingCertification, setGeneratingCertification] = useState(false);
  const [certificationGenerationProgress, setCertificationGenerationProgress] = useState('');
  const certificationGenerationAbort = useRef<AbortController | null>(null);
  useEffect(() => {
    setGeneratingCertification(false);
    return () => certificationGenerationAbort.current?.abort();
  }, [project.id]);
  const [certificationGenerationError, setCertificationGenerationError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<InteractionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedInteractionId, setSelectedInteractionId] = useState<string | null>(null);
  const [isEditorModalOpen, setIsEditorModalOpen] = useState(false);
  const [editingInteraction, setEditingInteraction] = useState<AnyInteraction | null>(null);
  const [isAskAIOpen, setIsAskAIOpen] = useState(false);
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isLessonDetailsOpen, setIsLessonDetailsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [editorAnchorRect, setEditorAnchorRect] = useState<DOMRect | null>(null);
  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);
  const [isLearnerSettingsOpen, setIsLearnerSettingsOpen] = useState(false);

  const [newNoteInput, setNewNoteInput] = useState('');
  const [previewLearnerNotes, setPreviewLearnerNotes] = useState<VideoNote[]>(project.notes ?? []);
  const [newChapterInput, setNewChapterInput] = useState('');
  const [transcriptImportError, setTranscriptImportError] = useState<string | null>(null);

  const sequentialViewingEnabled = Boolean(
    project.playbackRestrictions?.sequentialViewing,
  );
  const aiTutorEnabled = Boolean(project.aiTutorEnabled);
  const learnerExperience: LearnerExperienceConfig = {
    showSummaries: project.publishing?.learnerExperience?.showSummaries ?? true,
    showResources: project.publishing?.learnerExperience?.showResources ?? true,
    showChapters: project.publishing?.learnerExperience?.showChapters ?? true,
    showCaptions: project.publishing?.learnerExperience?.showCaptions ?? true,
    showNotes: project.publishing?.learnerExperience?.showNotes ?? true,
    allowNotes: project.publishing?.learnerExperience?.allowNotes ?? true,
    showAskAI: project.publishing?.learnerExperience?.showAskAI ?? aiTutorEnabled,
  };
  useEffect(() => {
    if (!learnerOnly && workspaceMode !== 'learner') return;
    const firstVisibleTab: WorkspaceTab = learnerExperience.showChapters
      ? 'chapters'
      : learnerExperience.showCaptions
        ? 'captions'
        : 'notes';
    if ((activeTab === 'chapters' && !learnerExperience.showChapters) || (activeTab === 'captions' && !learnerExperience.showCaptions) || (activeTab === 'notes' && !learnerExperience.showNotes)) setActiveTab(firstVisibleTab);
  }, [activeTab, learnerExperience.showCaptions, learnerExperience.showChapters, learnerExperience.showNotes, learnerOnly, workspaceMode]);
  const hasActiveAITutorInteraction = project.interactions.some(
    (interaction) => interaction.type === 'concept-check' && interaction.active !== false,
  );

  const saveState = getSaveState(project.id);
  const markSaving = () => undefined;

  const saveLessonDetails = (values: LessonDetailsValues) => {
    const sourceChanged = values.videoUrl !== project.videoUrl.trim();
    if (sourceChanged) {
      playerRef.current?.pause();
      setCurrentTime(0);
    }
    updateProject(project.id, (current) => {
      const previousAutomaticThumbnail = getYouTubeThumbnailUrl(current.videoUrl);
      const hasCustomThumbnail = Boolean(current.thumbnailUrl && current.thumbnailUrl !== previousAutomaticThumbnail);
      return {
        ...current,
        title: values.title,
        description: values.description,
        longDescription: values.longDescription,
        videoUrl: values.videoUrl,
        videoType: sourceChanged ? detectVideoType(values.videoUrl) : current.videoType,
        thumbnailUrl: sourceChanged && !hasCustomThumbnail ? getYouTubeThumbnailUrl(values.videoUrl) : current.thumbnailUrl,
        duration: sourceChanged ? 0 : current.duration,
      };
    });
    setIsLessonDetailsOpen(false);
  };

  const toggleSequentialViewing = () => {
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      playbackRestrictions: {
        ...current.playbackRestrictions,
        sequentialViewing: !current.playbackRestrictions?.sequentialViewing,
      },
      updatedTimestamp: Date.now(),
    }));
  };

  const toggleAITutor = () => {
    if (hasActiveAITutorInteraction) return;

    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      aiTutorEnabled: !current.aiTutorEnabled,
      updatedTimestamp: Date.now(),
    }));
  };

  const updateLearnerExperience = (patch: Partial<LearnerExperienceConfig>) => {
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      ...(patch.showAskAI === true ? { aiTutorEnabled: true } : {}),
      publishing: {
        ...current.publishing,
        learnerExperience: {
          showSummaries: current.publishing?.learnerExperience?.showSummaries ?? true,
          showResources: current.publishing?.learnerExperience?.showResources ?? true,
          showChapters: current.publishing?.learnerExperience?.showChapters ?? true,
          showCaptions: current.publishing?.learnerExperience?.showCaptions ?? true,
          showNotes: current.publishing?.learnerExperience?.showNotes ?? true,
          allowNotes: current.publishing?.learnerExperience?.allowNotes ?? true,
          showAskAI: current.publishing?.learnerExperience?.showAskAI ?? Boolean(current.aiTutorEnabled),
          ...patch,
        },
      },
      updatedTimestamp: Date.now(),
    }));
  };

  const updateAIQASettings = (patch: Partial<AIQASettings>) => {
    markSaving();
    updateProject(project.id,current => ({ ...current, publishing:{ ...current.publishing, aiQA:{ ...current.publishing?.aiQA,...patch } }, updatedTimestamp:Date.now() }));
  };

  const handlePublishingConfigChange = (config: ProjectPublishingConfig) => {
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      publishing: config,
      updatedTimestamp: Date.now(),
    }));
  };

  const certificationQuestionIds = project.publishing?.certification?.questionIds ?? [];
  const certificationQuestions = project.interactions.filter((interaction) =>
    ['multiple-choice', 'true-false', 'fill-blank'].includes(interaction.type),
  );
  const certificationQuestionBank = project.publishing?.certification?.questions ?? [];

  const updateCertification = (patch: Partial<NonNullable<ProjectPublishingConfig['certification']>>) => {
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      publishing: {
        ...current.publishing,
        certification: {
          enabled: certificationEnabled,
          questionIds: certificationQuestionIds,
          passingScorePercent: 70,
          timeLimitMinutes: 15,
          maxAttempts: 2,
          cooldownMinutes: 0,
          randomizeQuestions: true,
          randomizeOptions: true,
          ...current.publishing?.certification,
          ...patch,
        },
      },
    }));
  };

  const regenerateAssessmentQuestion = async (questionId: string) => {
    if (!user) throw new Error('Sign in before regenerating a question.');
    if (getSaveState(project.id).status !== 'saved') throw new Error('Wait for the lesson to finish saving, then try again.');
    const body = JSON.stringify({ projectId: project.id, questionId });
    const request = await individualGenerationRequest(body, user.uid);
    const response = await fetch('/api/regenerate-assessment-question', { method: 'POST', signal: AbortSignal.timeout(45_000), headers: { 'Content-Type': 'application/json', ...(await aiAppCheckHeaders()), Authorization: `Bearer ${await user.getIdToken()}`, 'Idempotency-Key': request.key }, body });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.candidate) {
      if (data.error !== 'GENERATION_IN_PROGRESS') localStorage.removeItem(request.storageKey);
      await refreshCredits().catch(() => {});
      throw new Error(data.message || data.error || 'Unable to regenerate this question.');
    }
    localStorage.removeItem(request.storageKey);
    await refreshCredits().catch(() => {});
    return data;
  };

  const generateCertificationQuestions = async () => {
    if (generatingCertification) return;
    setGeneratingCertification(true); setCertificationGenerationError(null);setCertificationGenerationProgress('Queued...');
    const controller = new AbortController();
    certificationGenerationAbort.current = controller;
    try {
      if (!user) throw new Error('Sign in before generating an assessment.');
      if (getSaveState(project.id).status !== 'saved') throw new Error('Wait for your lesson to finish saving before generating an assessment.');
      const blueprintCount = Object.values(project.publishing?.certification?.blueprint || {}).reduce((total, count) => total + (count || 0), 0);
      if (blueprintCount && (blueprintCount < 3 || blueprintCount > 20)) throw new Error('Choose a blueprint with 3â€“20 questions before generating.');
      await runAssessmentGeneration({projectId:project.id,uid:user.uid,count:project.publishing?.certification?.questionCount ?? (blueprintCount || 8),getToken:()=>user.getIdToken(),signal:controller.signal,
        onProgress:progress => {
          if (controller.signal.aborted) return;
          setCertificationGenerationProgress(progress.status === 'analyzing' ? `Analyzing ${progress.analyzedChunks || 0}/${progress.totalChunks || 0} lesson sections...` : progress.status === 'generating' ? `Generating ${progress.generatedQuestions || 0}/${progress.questionCount || 8} questions...` : `${progress.status.charAt(0).toUpperCase()}${progress.status.slice(1)}...`);
        },onCompleted:()=>reloadProject(project.id)});
    } catch (reason) { if (!controller.signal.aborted) setCertificationGenerationError(reason instanceof Error ? reason.message : 'Unable to generate assessment questions.'); }
    finally { if (!controller.signal.aborted) { setGeneratingCertification(false);await refreshCredits().catch(()=>0); } }
  };

  const previewAssessment = () => {
    setAssessmentPreviewAnswers({});
    setAssessmentPreviewScore(null);
    setIsAssessmentPreviewOpen(true);
  };

  const gradeAssessmentPreview = () => {
    const correctAnswers = certificationQuestionBank.filter((question) => {
      const answer = assessmentPreviewAnswers[question.id];
      if (question.type === 'multiple-choice') return question.options.some((option) => option.isCorrect && option.id === answer);
      if (question.type === 'true-false') return answer === String(question.isTrue);
      if (question.type !== 'fill-blank') return false;
      return question.correctAnswers.some((value) => value.trim().toLowerCase() === String(answer || '').trim().toLowerCase());
    }).reduce((total, question) => total + (question.points || 1), 0);
    const availablePoints = certificationQuestionBank.reduce((total, question) => total + (question.points || 1), 0);
    setAssessmentPreviewScore(availablePoints ? Math.round(correctAnswers / availablePoints * 100) : 0);
  };

  const toggleCertification = (enabled: boolean) => {
    setCertificationEnabled(enabled);
    updateCertification({ enabled });
  };

  const handleDurationChange = (duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0 || Math.abs(duration - project.duration) <= 0.5) return;
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      duration: Math.round(duration * 10) / 10,
      updatedTimestamp: Date.now(),
    }));
  };

  useEffect(() => {
    if (project.id && project.id !== selectedProjectId) {
      setSelectedProjectId(project.id);
    }
  }, [project.id, selectedProjectId, setSelectedProjectId]);

  useEffect(() => {
    setSelectedInteractionId(null);
  }, [project.id]);

  const filteredInteractions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return project.interactions.filter((item) => {
      if (activeFilter === 'quiz' && item.type !== 'multiple-choice') return false;
      if (activeFilter === 'blanks' && item.type !== 'fill-blank') return false;
      if (activeFilter === 'true-false' && item.type !== 'true-false') return false;
      if (
        activeFilter === 'pop-ups' &&
        item.type !== 'popup-text' &&
        item.type !== 'sticky-note'
      ) {
        return false;
      }
      if (activeFilter === 'hotspots' && item.type !== 'hotspot') return false;
      if (activeFilter === 'concept-check' && item.type !== 'concept-check') return false;

      if (!query) return true;

      return (
        item.title.toLowerCase().includes(query) ||
        item.type.toLowerCase().includes(query) ||
        getInteractionMeta(item.type).label.toLowerCase().includes(query)
      );
    });
  }, [activeFilter, project.interactions, searchQuery]);

  const activeCaptionId = useMemo(() => {
    return project.transcript?.find((segment, index) => {
      const end = segment.endTime ?? segment.startTime + 4;
      return currentTime >= segment.startTime && currentTime <= end;
    })?.id ?? null;
  }, [currentTime, project.transcript]);

  const handleSeek = (time: number) => {
    playerRef.current?.seek(time);
  };

  const handleSaveInteraction = (saved: AnyInteraction) => {
    markSaving();
    updateProject(project.id, (current) => {
      const exists = current.interactions.some((item) => item.id === saved.id);
      const interactions = exists
        ? current.interactions.map((item) => (item.id === saved.id ? saved : item))
        : [...current.interactions, saved];

      return {
        ...current,
        interactions: interactions.sort((a, b) => a.timestamp - b.timestamp),
        updatedTimestamp: Date.now(),
      };
    });

    setSelectedInteractionId(saved.id);
    setIsEditorModalOpen(false);
    setEditingInteraction(null);
    handleSeek(saved.timestamp);
  };

  const handleDeleteInteraction = (interactionId: string) => {
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      interactions: current.interactions.filter((item) => item.id !== interactionId),
      updatedTimestamp: Date.now(),
    }));

    if (selectedInteractionId === interactionId) {
      setSelectedInteractionId(null);
    }
  };

  const handleInteractionTimestampUpdate = (interaction: AnyInteraction, timestamp: number) => {
    const nextTimestamp = Math.round(Math.max(0, Math.min(playerRef.current?.getDuration() || project.duration || timestamp, timestamp)) * 10) / 10;
    if (nextTimestamp === interaction.timestamp) return;
    markSaving();
    updateProject(project.id, (current) => ({
      ...current,
      interactions: current.interactions
        .map((item) => item.id === interaction.id ? { ...item, timestamp: nextTimestamp } : item)
        .sort((a, b) => a.timestamp - b.timestamp),
      updatedTimestamp: Date.now(),
    }));
    setSelectedInteractionId(interaction.id);
    handleSeek(nextTimestamp);
  };

  const handleDuplicateInteraction = (interaction: AnyInteraction) => {
    const duplicate: AnyInteraction = {
      ...interaction,
      id: `int-${Date.now().toString(36)}`,
      title: `${interaction.title} (Copy)`,
      timestamp: Math.min(
        playerRef.current?.getDuration() || project.duration || interaction.timestamp + 4,
        interaction.timestamp + 4,
      ),
    };

    handleSaveInteraction(duplicate);
  };

  const handleAddNote = (event: FormEvent) => {
    event.preventDefault();
    const text = newNoteInput.trim();
    if (!text) return;

    markSaving();
    const note: VideoNote = {
      id: `note-${Date.now().toString(36)}`,
      timestamp: Math.round(currentTime),
      text,
      tag: 'important',
      color: 'yellow',
      createdAt: Date.now(),
    };

    updateProject(project.id, (current) => ({
      ...current,
      notes: [...(current.notes ?? []), note],
      updatedTimestamp: Date.now(),
    }));

    setNewNoteInput('');
  };

  const addPreviewLearnerNote = () => {
    const text = window.prompt('Write a note for this preview moment');
    if (!text?.trim()) return;
    setPreviewLearnerNotes((current) => [...current, { id: `preview-note-${Date.now().toString(36)}`, timestamp: Math.round(currentTime), text: text.trim(), tag: 'important', color: 'yellow', createdAt: Date.now() }]);
  };

  const handleDeleteNote = (noteId: string) => {
    updateProject(project.id, (current) => ({
      ...current,
      notes: (current.notes ?? []).filter((note) => note.id !== noteId),
      updatedTimestamp: Date.now(),
    }));
  };

  const handleAddChapter = (event: FormEvent) => {
    event.preventDefault();
    const label = newChapterInput.trim();
    if (!label) return;

    markSaving();
    const bookmark: ProjectBookmark = {
      id: `bm-${Date.now().toString(36)}`,
      label,
      timestamp: Math.round(currentTime),
    };

    updateProject(project.id, (current) => ({
      ...current,
      bookmarks: [...current.bookmarks, bookmark].sort((a, b) => a.timestamp - b.timestamp),
      updatedTimestamp: Date.now(),
    }));

    setNewChapterInput('');
  };

  const handleDeleteChapter = (bookmarkId: string) => {
    updateProject(project.id, (current) => ({
      ...current,
      bookmarks: current.bookmarks.filter((bookmark) => bookmark.id !== bookmarkId),
      updatedTimestamp: Date.now(),
    }));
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
      markSaving();
      updateProject(project.id, (current) => ({
        ...current,
        transcript,
        updatedTimestamp: Date.now(),
      }));
      setTranscriptImportError(null);
    } catch (error) {
      setTranscriptImportError(
        error instanceof Error ? error.message : 'Unable to import this transcript file.',
      );
    }
  };

  const openAskAI = () => {
    playerRef.current?.pause();
    setIsAskAIOpen(true);
  };

  const openNewInteraction = (trigger?: HTMLElement | null) => {
    playerRef.current?.pause();
    setEditorAnchorRect(trigger?.getBoundingClientRect() ?? null);
    setEditingInteraction(null);
    setActiveTab('generate');
    setGenerationChoice('manual');
    setManualTime(currentTime);
    setIsEditorModalOpen(false);
  };

  const openEditInteraction = (
    interaction: AnyInteraction,
    trigger?: HTMLElement | null,
  ) => {
    playerRef.current?.pause();
    handleSeek(interaction.timestamp);
    setEditorAnchorRect(trigger?.getBoundingClientRect() ?? null);
    setSelectedInteractionId(interaction.id);
    setEditingInteraction(interaction);
    setIsEditorModalOpen(true);
  };

  const tabs: Array<{ id: WorkspaceTab; label: string; count: number }> = [
    { id: 'questions', label: 'Interactions Studio', count: project.interactions.length },
    { id: 'generate', label: 'Generate', count: 0 },
    { id: 'assessment', label: 'Assessment', count: certificationQuestionBank.length },
    { id: 'ai', label: 'AI Q&A', count: 0 },
    { id: 'summaries', label: 'Summary', count: project.publishing?.studyMaterials?.sectionSummaries?.length ?? 0 },
    { id: 'notes', label: 'Notes', count: project.notes?.length ?? 0 },
    { id: 'captions', label: 'Captions', count: project.transcript?.length ?? 0 },
    { id: 'resources', label: 'Extra Resources', count: project.publishing?.studyMaterials?.resources?.length ?? 0 },
    { id: 'chapters', label: 'Chapters', count: project.bookmarks.length },
  ];

  if (learnerOnly || workspaceMode === 'learner') {
    const previewDeployment: PublishedDeployment = {
      id: `preview-${project.id}`,
      creatorName: displayName || user?.displayName || 'VLearn creator',
      status: 'published',
      targetPlatform: 'web',
      deliveryMode: 'share-link',
      learnerVisibility: 'invite_only',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      manifest: buildPublishedVideoManifest(project),
      projectSnapshot: toPublishedRuntimeProject(project),
    };

    return (
      <div className="relative min-h-screen bg-[#0b0f14]">
        <div className="border-b border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => learnerOnly ? navigate('/app/projects') : setWorkspaceMode('editor')}
            className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs font-extrabold text-white shadow-lg backdrop-blur transition hover:bg-black/80"
          >
            Exit learner view
          </button>
        </div>
        <PublishedEmbedRuntime deployment={previewDeployment} learnerSessionId={`preview-${project.id}`} preview onExitPreview={() => setWorkspaceMode('editor')} />
      </div>
    );

    /* Legacy inline learner markup retained below until removed. */
    const learnerTabs = ([
      { id: 'chapters', label: 'Chapters', count: project.bookmarks.length },
      { id: 'captions', label: 'Captions', count: project.transcript?.length ?? 0 },
      { id: 'notes', label: 'Notes', count: previewLearnerNotes.length },
    ] as Array<{ id: Extract<WorkspaceTab, 'notes' | 'captions' | 'chapters'>; label: string; count: number }>).filter((tab) => tab.id === 'chapters' ? learnerExperience.showChapters : tab.id === 'captions' ? learnerExperience.showCaptions : learnerExperience.showNotes);

    return (
      <div
        className="min-h-screen bg-[#0b0f14] font-sans text-white"
        data-testid="learner-watch-screen"
      >
        {!learnerOnly && (
          <div className="fixed left-3 top-3 z-[80] sm:left-5 sm:top-5">
            <button type="button" onClick={() => setWorkspaceMode('editor')} className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs font-extrabold text-white shadow-lg backdrop-blur transition hover:bg-black/80">
              Exit learner view
            </button>
          </div>
        )}
        <main className={`mx-auto grid min-h-screen w-full max-w-7xl grid-cols-1 gap-3 px-0 py-0 sm:px-4 sm:py-5 lg:items-center lg:px-6 ${project.videoType === 'youtube' ? 'lg:grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_420px]'}`}>
          <section className="min-w-0">
            {(project.duration <= 0 || project.interactions.length === 0) && (
              <div className="mx-3 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100 sm:mx-0" role="status">
                <span>{project.duration <= 0 ? 'Video duration is still loading.' : 'This lesson has no interactive checkpoints yet.'}</span>
                <button type="button" className="font-extrabold underline" onClick={() => navigate(projectRoutes.editTimeline(project.id))}>Return to editor</button>
              </div>
            )}
            <InteractiveVideoPlayer
              ref={playerRef}
              project={project}
              mode="learner"
              selectedInteractionId={null}
              onSelectInteraction={setSelectedInteractionId}
              onTimeChange={setCurrentTime}
              onDurationChange={handleDurationChange}
              overlayControls
              onAskAITutor={
                aiTutorEnabled && learnerExperience.showAskAI && !hasActiveAITutorInteraction
                  ? openAskAI
                  : undefined
              }
              fullscreenOverlay={
                <OnDemandAIQAModal projectId={project.id} settings={project.publishing?.aiQA}
                  isOpen={isAskAIOpen}
                  onClose={() => setIsAskAIOpen(false)}
                  onResumeVideo={() => {
                    void playerRef.current?.play();
                  }}
                  currentTime={currentTime}
                  videoTitle={project.title}
                  videoDescription={project.description}
                  transcript={project.transcript}
                />
              }
              className="w-full [&_[data-interaction-stage]]:rounded-none sm:[&_[data-interaction-stage]]:rounded-2xl sm:[&_[data-interaction-stage]]:ring-1 sm:[&_[data-interaction-stage]]:ring-white/10"
            />
          </section>

          <aside className="mx-3 mb-4 min-h-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] shadow-2xl shadow-black/20 backdrop-blur sm:mx-0 sm:mb-0 lg:max-h-[calc(100dvh-2.5rem)]">
            <div className="border-b border-white/10 px-4 py-3">
              <p className="truncate text-sm font-extrabold">{project.title}</p>
              <p className="mt-1 text-xs text-white/55">{formatTime(currentTime)} watched</p>
              {aiTutorEnabled && learnerExperience.showAskAI && !hasActiveAITutorInteraction && (
                <button
                  type="button"
                  onClick={openAskAI}
                  className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#e36300]"
                >
                  <Bot size={15} />
                  Ask AI
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 border-b border-white/10 p-2">
              {learnerTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-10 rounded-lg px-2 text-xs font-extrabold transition ${activeTab === tab.id
                      ? 'bg-white text-[#111827]'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                >
                  {tab.label}
                  <span className="ml-1 text-[10px] opacity-60">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="max-h-[42dvh] overflow-y-auto p-3 lg:max-h-[calc(100dvh-11rem)]">
              {activeTab === 'chapters' && learnerExperience.showChapters && (
                <div className="space-y-2">
                  {project.bookmarks.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No chapters available for this lesson.</p>
                  ) : (
                    [...project.bookmarks].sort((a, b) => a.timestamp - b.timestamp).map((bookmark) => (
                      <button
                        key={bookmark.id}
                        type="button"
                        onClick={() => handleSeek(bookmark.timestamp)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:bg-white/10"
                      >
                        <span className="min-w-0 truncate text-sm font-bold">{bookmark.label}</span>
                        <span className="shrink-0 text-xs font-extrabold text-white/55">{formatTime(bookmark.timestamp)}</span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'captions' && learnerExperience.showCaptions && (
                <div className="space-y-2">
                  {(project.transcript ?? []).length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No captions available for this lesson.</p>
                  ) : (
                    (project.transcript ?? []).map((segment, index) => {
                      const isActive = currentTime >= segment.startTime && currentTime <= segment.endTime;
                      return (
                        <button
                          key={segment.id ?? `${segment.startTime}-${index}`}
                          type="button"
                          onClick={() => handleSeek(segment.startTime)}
                          className={`w-full rounded-xl border p-3 text-left transition ${isActive
                              ? 'border-[#fc7303]/60 bg-[#fc7303]/20'
                              : 'border-white/10 bg-black/20 hover:bg-white/10'
                            }`}
                        >
                          <span className="text-xs font-extrabold text-white/50">{formatTime(segment.startTime)} - {formatTime(segment.endTime)}</span>
                          <p className="mt-1 text-sm leading-relaxed text-white/85">{segment.text}</p>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {activeTab === 'notes' && learnerExperience.showNotes && (
                <div className="space-y-2">
                  {learnerExperience.allowNotes && !learnerOnly && <button type="button" onClick={addPreviewLearnerNote} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-3 text-xs font-extrabold text-white"><FileText size={14} /> Add note at {formatTime(currentTime)}</button>}
                  {previewLearnerNotes.length === 0 ? (
                    <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-white/60">No notes available for this lesson.</p>
                  ) : (
                    [...previewLearnerNotes].sort((a, b) => a.timestamp - b.timestamp).map((note) => (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => handleSeek(note.timestamp)}
                        className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-left transition hover:bg-white/10"
                      >
                        <span className="text-xs font-extrabold text-white/50">{formatTime(note.timestamp)}{note.tag ? ` - ${note.tag}` : ''}</span>
                        <p className="mt-1 text-sm leading-relaxed text-white/85">{note.text}</p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        </main>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[#F6F6F4] font-sans text-[#101010] ${insideAppShell ? 'md:min-h-full' : 'md:min-h-dvh'}`}
      data-testid="project-workspace-screen"
    >
      {/* Desktop header */}
      {!insideAppShell && <header className="sticky top-0 z-40 hidden h-16 items-center justify-between border-b border-[#E8E8E5] bg-white/95 px-6 backdrop-blur md:flex">
        <button
          type="button"
          onClick={() => navigate(workspaceRoutes.home)}
          className="flex items-center gap-2 text-sm font-semibold text-[#62666D] transition hover:text-[#101010]"
        >
          <ArrowLeft size={17} />
          <span>Back to Dashboard</span>
        </button>

        <div className="flex items-center gap-2.5">
          <VLearnLogo size={30} />
          <span className="text-lg font-extrabold tracking-tight">VLearn Studio</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsPublishOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-[#fc7303] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#e36300]"
          >
            <Share2 size={14} />
            Publish
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setIsProfileOpen((open) => !open)}
              className="flex items-center gap-1.5 rounded-xl p-1 transition hover:bg-[#F7F7F5]"
              aria-label="Open account menu"
              aria-expanded={isProfileOpen}
            >
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt="User"
                  className="h-8 w-8 rounded-full object-cover ring-2 ring-[#fc7303]/15"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#fff0e5] text-xs font-black text-[#fc7303] ring-2 ring-[#fc7303]/15">
                  {(user?.displayName || user?.email || 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              <ChevronDown size={14} className={`text-[#90949B] transition-transform ${isProfileOpen ? 'rotate-180' : ''}`} />
            </button>

            {isProfileOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-[#E5E5E2] bg-white p-1.5 shadow-xl">
                <div className="border-b border-[#F0F0EE] px-3 py-2">
                  <p className="truncate text-xs font-extrabold text-[#101010]">{user?.displayName || 'My account'}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#777C84]">{user?.email}</p>
                </div>
                <button type="button" onClick={() => { setIsProfileOpen(false); navigate('/app/account'); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-bold text-[#4F555C] transition hover:bg-[#FFF0E5] hover:text-[#D65E00]">
                  <FileText size={14} /> My profile
                </button>
              </div>
            )}
          </div>
        </div>
      </header>}

      {/* Mobile header */}
      <header className={`sticky ${insideAppShell ? 'top-0' : 'top-0'} z-40 flex h-14 items-center justify-between border-b border-[#E8E8E5] bg-white/95 px-3 backdrop-blur md:hidden`}>
        <button
          type="button"
          onClick={() => navigate(workspaceRoutes.home)}
          className="flex h-10 w-10 items-center justify-center rounded-full text-[#5A606A] hover:bg-[#F5F5F5]"
          aria-label="Back to dashboard"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex min-w-0 items-center gap-1"><h1 className="max-w-[45vw] truncate text-sm font-extrabold">{project.title}</h1><button type="button" onClick={() => setIsLessonDetailsOpen(true)} aria-label="Edit lesson details" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#6b7470] hover:bg-[#f4f6f2]"><Pencil size={14} /></button></div>

        <button
          type="button"
          onClick={() => setIsPublishOpen(true)}
          className="flex min-h-9 items-center gap-1.5 rounded-xl bg-[#fc7303] px-3 text-[10px] font-extrabold text-white"
        >
          <Share2 size={12} />
          Publish
        </button>
      </header>

      <main className={`mx-auto w-full max-w-[1600px] space-y-4 bg-[#f7f8fa] p-3 sm:p-5 md:flex md:flex-col md:gap-5 md:space-y-0 lg:px-6 lg:py-5 ${insideAppShell ? 'md:min-h-screen' : 'md:min-h-[calc(100dvh-4rem)]'}`}>
        <VideoAudioJobStatus videoUrl={project.videoUrl} hasTranscript={Boolean(project.transcript?.length)} onUseTranscript={transcript => updateProject(project.id, current => current.transcript?.length ? current : ({ ...current, transcript, updatedTimestamp: Date.now() }))} />
        {/* Workspace title / mode */}
        <section className="hidden shrink-0 flex-col gap-4 md:flex md:flex-row md:items-center md:justify-between">
          <div className="hidden min-w-0 md:block">
            <p className="mb-2 flex items-center gap-2 text-[10px] font-bold text-slate-400"><button type="button" onClick={() => navigate(workspaceRoutes.home)} className="hover:text-slate-700">Workspace</button><span>/</span>Lesson editor</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="max-w-[min(42vw,640px)] truncate text-2xl font-extrabold tracking-tight text-slate-900" title={project.title}>{project.title}</h1>
              <button type="button" onClick={() => setIsLessonDetailsOpen(true)} className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#e2e7df] bg-white px-2.5 text-[11px] font-extrabold text-[#536459] hover:border-[#bed1bc] hover:bg-[#f4f8f1]"><Pencil size={12} /> Lesson details</button>
              <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${saveState.status === 'saving' ? 'border border-amber-200 bg-amber-50 text-amber-700' : saveState.status === 'saved' ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-rose-200 bg-rose-50 text-rose-700'}`}>
                <CheckCircle2 size={12} />
                {saveState.status === 'saving' ? 'Savingâ€¦' : saveState.status === 'offline' ? 'Offline â€” queued' : saveState.status === 'conflict' ? 'Save conflict' : saveState.status === 'failed' ? 'Save failed' : 'Saved'}
              </span>
              {saveState.status !== 'saved' && saveState.status !== 'saving' && (
                <button type="button" onClick={() => retryProjectSave(project.id, { force: saveState.status === 'conflict' })} className="text-[10px] font-extrabold text-rose-700 underline underline-offset-2" title={saveState.error}>
                  {saveState.status === 'conflict' ? 'Keep local changes' : 'Retry'}
                </button>
              )}
            </div>
            <p className="mt-1 max-w-3xl truncate text-xs text-[#777C84]">{project.description}</p>
          </div>
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <div className="flex items-center gap-1 rounded-lg border border-[#E5E5E2] bg-white p-0.5" aria-label="Workspace mode">
              {(['editor', 'learner'] as WorkspaceMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    playerRef.current?.pause();
                    playerRef.current?.clearInteraction();
                    setSelectedInteractionId(null);
                    setWorkspaceMode(mode);
                  }}
                  className={`min-h-9 rounded-md px-3 py-1.5 text-xs font-extrabold capitalize transition ${workspaceMode === mode
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-[#62666D] hover:bg-[#F7F7F5] hover:text-[#101010]'
                    }`}
                >
                  {mode === 'editor' ? 'Editor' : 'Preview lesson'}
                </button>
              ))}
            </div>
            {insideAppShell && (
              <button
                type="button"
                onClick={() => setIsPublishOpen(true)}
                className="flex min-h-10 items-center gap-1.5 rounded-xl bg-[#fc7303] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#e36300]"
              >
                <Share2 size={14} />
                Publish
              </button>
            )}
          </div>
        </section>

        <div className={`shrink-0 md:sticky md:z-30 ${insideAppShell ? 'md:top-0' : 'md:top-16'}`}><WorkspaceNavigation active={activeTab} sections={tabs} onSelect={(tab) => { playerRef.current?.pause(); setActiveTab(tab); }} settingsOpen={isLearnerSettingsOpen} onSettings={() => setIsLearnerSettingsOpen(open => !open)} /></div>

        {workspaceMode === 'editor' && isLearnerSettingsOpen && (
          <section className="shrink-0 rounded-2xl border border-[#d9e9e2] bg-[#f7fbf9] p-3 lg:mx-auto lg:w-full lg:max-w-[1600px] xl:max-w-[1524px]">
            <button type="button" onClick={() => setIsLearnerSettingsOpen((open) => !open)} className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={isLearnerSettingsOpen} aria-controls="learner-experience-settings">
              <span className="min-w-0"><span className="block text-xs font-extrabold text-[#173b31]">Learner experience settings</span><span className="mt-1 block text-[11px] text-[#5d756c]">Choose which tools are available on the published learner link. Changes apply to the next publication.</span></span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-[#e6f4ef] px-2 py-1 text-[9px] font-black text-[#16766a]">{[learnerExperience.showChapters, learnerExperience.showCaptions, learnerExperience.showNotes, learnerExperience.showSummaries, learnerExperience.showResources].filter(Boolean).length}/5 panels</span>
                <ChevronDown size={16} className={`text-[#16766a] transition-transform ${isLearnerSettingsOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {isLearnerSettingsOpen && (
              <div id="learner-experience-settings" className="mt-3 grid gap-4 border-t border-[#cfe8df] pt-4">
                <fieldset className="rounded-xl border border-[#d9e9e2] bg-white/70 p-3">
                  <legend className="px-1 text-[11px] font-extrabold text-[#173b31]">Learner panels</legend>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] text-[#5d756c]">Choose which supporting panels appear beside or below the learner player.</p>
                    <span className="shrink-0 rounded-full bg-[#e6f4ef] px-2 py-1 text-[9px] font-black text-[#16766a]">{[learnerExperience.showChapters, learnerExperience.showCaptions, learnerExperience.showNotes, learnerExperience.showSummaries, learnerExperience.showResources].filter(Boolean).length} of 5 visible</span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {([
                      ['showSummaries', 'Section summaries', 'Let learners review the key ideas in each timed section.'],
                      ['showResources', 'Extra resources', 'Provide related readings, examples, and practice links.'],
                      ['showChapters', 'Chapters', 'Let learners browse and jump to chapter markers.'],
                      ['showCaptions', 'Captions', 'Show time-linked captions outside the video.'],
                      ['showNotes', 'Notes', 'Show saved lesson and learner notes.'],
                    ] as Array<[keyof LearnerExperienceConfig, string, string]>).map(([key, label, description]) => (
                      <label key={key} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition ${learnerExperience[key] ? 'border-[#85c7b6] bg-[#edf8f4]' : 'border-[#d9e9e2] bg-white hover:border-[#afd7cc]'}`}>
                        <input type="checkbox" checked={learnerExperience[key]} onChange={(event) => updateLearnerExperience({ [key]: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[#16766a]" />
                        <span><span className="block text-[11px] font-extrabold text-[#173b31]">{label}</span><span className="mt-1 block text-[10px] leading-relaxed text-[#5d756c]">{description}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="rounded-xl border border-[#d9e9e2] bg-white p-4">
                  <legend className="px-1 text-sm font-extrabold text-[#173b31]">Completion &amp; assessment access</legend>
                  <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[#d9e9e2] bg-[#f7fbf9] p-3 text-xs font-bold text-[#173b31]">
                    <input type="checkbox" aria-label="Enable assessment" checked={certificationEnabled} onChange={event => toggleCertification(event.target.checked)} className="h-4 w-4 shrink-0 accent-[#16766a]" />
                    <span><span className="block">Enable assessment</span><span className="mt-1 block font-normal leading-relaxed text-[#5d756c]">Offer a final assessment after learners complete the lesson requirements. Configure questions in the Assessment tab.</span></span>
                  </label>
                  <p className="text-xs leading-relaxed text-[#5d756c]">The assessment is visible from the start, stays locked while learners practise, and unlocks after the server verifies their progress. Learners must reach the end of the video to start it.</p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {([['requiredWatchPercent', 'Required watch-time (%)', 90], ['passingScorePercent', 'Checkpoint pass mark (%)', 70]] as const).map(([key, label, fallback]) => <label key={key} className="text-xs font-bold text-[#173b31]">{label}<input type="number" min={0} max={100} value={project.publishing?.completion?.[key] ?? fallback} onChange={event => { const value = Math.min(100, Math.max(0, Number(event.target.value))); markSaving(); updateProject(project.id, current => ({ ...current, publishing: { ...current.publishing, completion: { ...current.publishing?.completion, [key]: value } }, updatedTimestamp: Date.now() })); }} className="mt-2 min-h-11 w-full rounded-xl border border-[#d9e9e2] bg-[#f7fbf9] px-3 text-sm" /></label>)}
                    {([['requireRequiredInteractions', 'Complete all required checkpoints'], ['requirePassingScore', 'Meet the checkpoint pass mark']] as const).map(([key, label]) => <label key={key} className="flex min-h-11 items-center gap-3 rounded-xl bg-[#f7fbf9] p-3 text-xs font-bold text-[#173b31]"><input type="checkbox" checked={project.publishing?.completion?.[key] ?? true} onChange={event => { const checked = event.target.checked; markSaving(); updateProject(project.id, current => ({ ...current, publishing: { ...current.publishing, completion: { ...current.publishing?.completion, [key]: checked } }, updatedTimestamp: Date.now() })); }} className="h-4 w-4 accent-[#16766a]" />{label}</label>)}
                  </div>
                  <p className="mt-3 text-xs text-[#5d756c]">The final assessment pass mark and question blueprint are configured in the Assessment tab.</p>
                </fieldset>
                <fieldset className="rounded-xl border border-[#d9e9e2] bg-white/70 p-3">
                  <legend className="text-[11px] font-extrabold text-[#173b31]">Learner tools</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#d9e9e2] bg-white p-3">
                      <input type="checkbox" checked={sequentialViewingEnabled} onChange={toggleSequentialViewing} className="mt-0.5 h-4 w-4 shrink-0 accent-[#16766a]" />
                      <span><span className="block text-[11px] font-extrabold text-[#173b31]">Guided watching</span><span className="mt-1 block text-[10px] leading-relaxed text-[#5d756c]">Keep learners on the watched timeline. YouTube native controls remain available; progress is verified separately.</span></span>
                    </label>
                    <label className={`flex items-start gap-2 rounded-xl border border-[#d9e9e2] bg-white p-3 ${learnerExperience.showNotes ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                      <input type="checkbox" checked={learnerExperience.allowNotes} disabled={!learnerExperience.showNotes} onChange={(event) => updateLearnerExperience({ allowNotes: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[#16766a]" />
                      <span><span className="block text-[11px] font-extrabold text-[#173b31]">Create notes</span><span className="mt-1 block text-[10px] leading-relaxed text-[#5d756c]">Allow new notes when the Notes panel is visible.</span></span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#d9e9e2] bg-white p-3">
                      <input type="checkbox" checked={learnerExperience.showAskAI} onChange={(event) => updateLearnerExperience({ showAskAI: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[#16766a]" />
                      <span><span className="block text-[11px] font-extrabold text-[#173b31]">Enable learner AI chat</span><span className="mt-1 block text-[10px] leading-relaxed text-[#5d756c]">Answer questions using only the lesson transcript watched so far.</span></span>
                    </label>
                  </div>
                </fieldset>
                <details className="rounded-xl border border-[#d9e9e2] bg-white p-4">
                  <summary className="cursor-pointer text-sm font-bold text-[#173b31]">AI Q&A configuration</summary>
                  <AIQASettingsPanel value={project.publishing?.aiQA} onChange={updateAIQASettings} />
                </details>
              </div>
            )}
          </section>
        )}

        <section className="grid min-h-0 flex-1 grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)] xl:grid-cols-[minmax(0,1.8fr)_minmax(380px,1fr)]">
          {/* Player column */}
          <div className={(activeTab === 'assessment' || activeTab === 'ai' || activeTab === 'generate') ? 'hidden' : 'min-w-0 space-y-3 lg:sticky lg:top-16 lg:flex lg:w-full lg:flex-col lg:space-y-0 lg:gap-3 lg:self-start'}>
            <MobileLessonWorkspace
              workspaceMode={workspaceMode}
              onWorkspaceModeChange={(mode) => {
                playerRef.current?.pause();
                playerRef.current?.clearInteraction();
                setSelectedInteractionId(null);
                setWorkspaceMode(mode);
              }}
              sequentialViewingEnabled={sequentialViewingEnabled}
              onToggleSequentialViewing={toggleSequentialViewing}
              aiTutorEnabled={aiTutorEnabled}
              hasActiveAITutorInteraction={hasActiveAITutorInteraction}
              onToggleAITutor={toggleAITutor}
              onAskAI={openAskAI}
              onGenerateWithAI={() => setActiveTab('generate')}
              onAddInteraction={openNewInteraction}
              toolsOpen={isMobileToolsOpen}
              onToolsOpenChange={setIsMobileToolsOpen}
              hasOpenInteraction={workspaceMode === 'editor' && selectedInteractionId !== null}
            >
              <div className="relative z-10 block w-full shrink-0 bg-[#F6F6F4] px-1 pb-1 pt-0 md:static md:mx-0 md:bg-transparent md:p-0">
                <InteractiveVideoPlayer
                  ref={playerRef}
                  project={project}
                  mode={workspaceMode}
                  selectedInteractionId={selectedInteractionId}
                  onSelectInteraction={setSelectedInteractionId}
                  onTimeChange={setCurrentTime}
                  onDurationChange={handleDurationChange}
                  overlayControls={false}
                  showCaptionsControl={false}
                  playerIdentity={(
                    <div className="flex min-w-0 shrink-0 items-center gap-2 whitespace-nowrap text-[10px] leading-none text-white/65 sm:text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e36300] bg-[#fc7303] px-2 py-1 font-black text-white shadow-[0_0_12px_rgba(252,115,3,0.28)]">
                        <VLearnLogoMark size={12} />
                        <span>VLearn Studio</span>
                      </span>
                    </div>
                  )}
                  onAskAITutor={
                    aiTutorEnabled && !hasActiveAITutorInteraction
                      ? openAskAI
                      : undefined
                  }
                  fullscreenOverlay={
                    <OnDemandAIQAModal projectId={project.id} settings={project.publishing?.aiQA}
                      isOpen={isAskAIOpen}
                      onClose={() => setIsAskAIOpen(false)}
                      onResumeVideo={() => {
                        void playerRef.current?.play();
                      }}
                      currentTime={currentTime}
                      videoTitle={project.title}
                      videoDescription={project.description}
                      transcript={project.transcript}
                    />
                  }
                  onInteractionEdit={openEditInteraction}
                  onInteractionDelete={handleDeleteInteraction}
                  onInteractionTimestampUpdate={handleInteractionTimestampUpdate}
                  onInteractionPositionUpdate={(id, x, y) => {
                    updateProject(project.id, (current) => ({
                      ...current,
                      interactions: current.interactions.map((interaction) =>
                        interaction.id === id ? { ...interaction, x, y } : interaction,
                      ),
                      updatedTimestamp: Date.now(),
                    }));
                  }}
                  onInteractionSizeUpdate={(id, width, height) => {
                    updateProject(project.id, (current) => ({
                      ...current,
                      interactions: current.interactions.map((interaction) =>
                        interaction.id === id ? { ...interaction, width, height } : interaction,
                      ),
                      updatedTimestamp: Date.now(),
                    }));
                  }}
                  className="block w-full lg:shrink-0 lg:self-center lg:[&_[data-interaction-stage]]:w-full lg:[&_[data-interaction-stage]]:rounded-2xl lg:[&_[data-interaction-stage]]:ring-1 lg:[&_[data-interaction-stage]]:ring-black/10"
                />
              </div>
            </MobileLessonWorkspace>



          </div>

          {/* Workspace panel */}
          <aside className={`min-w-0 pb-24 lg:pb-0 ${(activeTab === 'assessment' || activeTab === 'ai' || activeTab === 'generate') ? 'lg:col-span-2' : ''}`}>
            <div className="overflow-hidden rounded-2xl border border-[#E5E5E2] bg-white shadow-sm">
              {(activeTab !== 'assessment' && activeTab !== 'ai' && activeTab !== 'generate') && <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-4"><div><h2 className="text-base font-extrabold text-slate-900">{tabs.find(tab => tab.id === activeTab)?.label}</h2><p className="mt-1 text-xs leading-relaxed text-slate-400">{activeTab === 'questions' ? 'Select a checkpoint to preview or edit it.' : activeTab === 'captions' ? 'Manage the time-linked lesson transcript.' : activeTab === 'chapters' ? 'Organize the lesson into navigable sections.' : activeTab === 'summaries' ? 'Write clear takeaways for each lesson section.' : activeTab === 'resources' ? 'Add supporting materials linked to a video time range.' : 'Capture ideas and notes at a video timestamp.'}</p></div><span className="rounded-lg bg-slate-50 px-2.5 py-1 text-xs font-bold tabular-nums text-slate-500">{tabs.find(tab => tab.id === activeTab)?.count}</span></div>}

              <div className={`p-3 sm:p-4 ${(activeTab !== 'assessment' && activeTab !== 'ai' && activeTab !== 'generate') ? 'lg:max-h-[calc(100dvh-280px)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-gutter:stable]' : ''}`}>
                {(activeTab === 'summaries' || activeTab === 'resources') && <StudyMaterialsWorkspace key={activeTab} mode={activeTab} projectId={project.id} materials={project.publishing?.studyMaterials} duration={project.duration} currentTime={currentTime} onSeek={handleSeek} onChange={materials => { markSaving(); const key = activeTab === 'summaries' ? 'sectionSummaries' : 'resources'; updateProject(project.id, current => ({ ...current, publishing: { ...current.publishing, studyMaterials: { ...current.publishing?.studyMaterials, [key]: materials[key], ...(activeTab === 'summaries' ? { lessonSummary: materials.lessonSummary, lessonSummarySource: materials.lessonSummarySource } : {}) } }, updatedTimestamp: Date.now() })); }} />}
                {activeTab === 'generate' && <section aria-label="Generate interactions" className="space-y-4">
                  <div><h2 className="text-lg font-extrabold text-slate-900">Create lesson interactions</h2><p className="mt-1 text-sm text-slate-600">Choose how you want to build your lesson checkpoints.</p></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => setGenerationChoice('ai')} aria-pressed={generationChoice === 'ai'} className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-left hover:border-orange-400"><Sparkles size={22} className="text-orange-600" /><span className="mt-1 block text-sm font-bold text-slate-900">Generate all interactions using AI</span><span className="mt-1 block text-sm text-slate-600">Choose interaction types and coverage using your lesson transcript.</span></button>
                    <button type="button" onClick={event => { openNewInteraction(event.currentTarget); }} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left hover:border-slate-400"><CirclePlus size={22} className="text-emerald-700" /><span className="mt-1 block text-sm font-bold text-slate-900">Manually create interaction</span><span className="mt-1 block text-sm text-slate-600">Choose a type and write your own checkpoint at a video timestamp.</span></button>
                  </div>
                  {generationChoice && <div className="grid items-start gap-4 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
                    <section aria-label="Choose interaction timestamp" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 lg:sticky lg:top-16">
                      <InteractiveVideoPlayer ref={manualPlayerRef} project={{ ...project, interactions: [] }} mode="editor" onTimeChange={setManualTime} overlayControls={false} showCaptionsControl={false} className="w-full" />
                      <div className="flex items-center justify-between text-xs font-bold text-slate-600"><span>Interaction timeline</span><span className="font-mono">{formatTime(manualTime)} / {formatTime(project.duration)}</span></div>
                      <div className="relative"><input type="range" aria-label="Manual interaction timestamp" min={0} max={Math.max(0, project.duration - 1)} step={0.1} value={manualTime} onChange={event => { const time = Number(event.target.value); setManualTime(time); manualPlayerRef.current?.seek(time); }} className="w-full accent-orange-500" /><div className="relative h-3">{project.interactions.map(item => <button key={item.id} type="button" title={`${item.title || 'Interaction'} at ${formatTime(item.timestamp)}`} aria-label={`Seek to interaction at ${formatTime(item.timestamp)}`} onClick={() => { setManualTime(item.timestamp); manualPlayerRef.current?.seek(item.timestamp); }} style={{ left: `${Math.min(100, item.timestamp / Math.max(1, project.duration) * 100)}%` }} className="absolute h-2 w-2 -translate-x-1/2 rounded-full bg-emerald-600" />)}</div></div>
                      {generationChoice === 'manual' && <button type="button" onClick={() => { manualPlayerRef.current?.pause(); setManualTimestamp(manualTime); setIsEditorModalOpen(true); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#fc7303] px-3 text-sm font-bold text-white"><CirclePlus size={16} />Add here ? {formatTime(manualTime)}</button>}
                      {generationChoice === 'ai' && <div ref={setAIActionContainer} className="[&_button]:w-full" />}
                    </section>
                    {generationChoice === 'ai' ? <AIGenerationSetupScreen embedded actionContainer={aiActionContainer} onComplete={() => setActiveTab('questions')} /> : isEditorModalOpen ? <InteractionEditorModal projectId={project.id} interactions={project.interactions} bookmarks={project.bookmarks} embedded isOpen onClose={() => setIsEditorModalOpen(false)} onSave={handleSaveInteraction} currentVideoTime={manualTimestamp} transcript={project.transcript} videoTitle={project.title} videoDescription={project.description} videoDuration={project.duration} /> : <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-500">Watch or scrub to the right moment, then select Add here to configure your interaction.</p>}
                  </div>}
                </section>}
                {activeTab === 'ai' && <div className="space-y-4">
                  <section className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4" aria-label="Learner AI chat settings">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="max-w-2xl"><h2 className="text-lg font-extrabold text-slate-900">AI Q&A</h2><p className="mt-1 text-sm leading-relaxed text-slate-600">Choose whether learners can use the lesson Q&A chatbot while watching.</p></div>
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-bold text-emerald-900"><input type="checkbox" checked={learnerExperience.showAskAI} onChange={event => updateLearnerExperience({ showAskAI: event.target.checked })} className="h-4 w-4 accent-[#16766a]" />Enable learner AI chat</label>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-slate-600">Learner answers use only the lesson transcript watched so far. Unrelated questions are redirected to the lesson. This setting applies when you publish.</p>
                    <AIQASettingsPanel value={project.publishing?.aiQA} onChange={updateAIQASettings} />
                  </section>

                </div>}
                {activeTab === 'assessment' && <AssessmentWorkspace config={project.publishing?.certification} enabled={certificationEnabled} onEnabled={toggleCertification} onChange={updateCertification} generating={generatingCertification} progress={certificationGenerationProgress} error={certificationGenerationError} onGenerate={() => void generateCertificationQuestions()} onPreview={previewAssessment} onRegenerate={regenerateAssessmentQuestion} />}
                {activeTab === 'questions' && (
                  <div className="space-y-3">
                    <div className="-mx-1 space-y-2 bg-white px-1 pb-2 pt-0">
                      <div className="flex items-center gap-2">
                        <label className="flex flex-1 items-center gap-2 rounded-xl border border-[#E6E6E3] bg-white px-3 py-2.5 shadow-sm focus-within:border-[#fc7303]">
                          <Search size={15} className="shrink-0 text-[#969AA1]" />
                          <input
                            type="search"
                            aria-label="Search interactions"
                            value={searchQuery}
                            onChange={(event) => setSearchQuery(event.target.value)}
                            placeholder="Search interactions"
                            className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[#A4A7AC] sm:text-sm"
                          />
                        </label>
                        <select aria-label="Filter interactions by type" value={activeFilter} onChange={event => setActiveFilter(event.target.value as InteractionFilter)} className="min-h-11 max-w-32 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold text-slate-600 focus:border-orange-400 focus:outline-none">
                          {filterOptions.map(option => <option key={option.id} value={option.id}>{option.id === 'all' ? 'All types' : option.label}</option>)}
                        </select>
                      </div>
                      <p className="px-1 text-[10px] font-semibold text-slate-400">{filteredInteractions.length} of {project.interactions.length} interactions Â· Ordered by video time</p>
                    </div>

                    <div className="space-y-2.5 pb-24 sm:pb-28 lg:pb-4">
                      {filteredInteractions.length === 0 ? (
                        <div className="space-y-3"><EmptyPanel title={project.interactions.length ? 'No matching interactions' : 'Build your first checkpoint'} description={project.interactions.length ? 'Try a different search or question type.' : 'Pause at an important moment, then add a question or overlay to your lesson.'} />{project.interactions.length ? <button type="button" onClick={() => { setSearchQuery(''); setActiveFilter('all'); }} className="min-h-10 w-full rounded-xl border border-slate-200 text-xs font-bold text-slate-600">Clear filters</button> : <button type="button" onClick={event => openNewInteraction(event.currentTarget)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange-50 text-xs font-bold text-orange-700"><CirclePlus size={15} />Add your first interaction</button>}</div>
                      ) : (
                        filteredInteractions.map((interaction, index) => {
                          const meta = getInteractionMeta(interaction.type);
                          const selected = selectedInteractionId === interaction.id;

                          return (
                            <article
                              key={interaction.id}
                              onClick={() => {
                                setSelectedInteractionId(interaction.id);
                                playerRef.current?.openInteraction(interaction.id);
                              }}
                              className={`group relative flex cursor-pointer gap-3 rounded-2xl border p-3 transition sm:gap-4 sm:p-3.5 ${selected
                                  ? 'border-[#fc7303] bg-[linear-gradient(110deg,#fffaf6_0%,#fff4ec_100%)] shadow-[0_10px_24px_rgba(252,115,3,0.10)]'
                                  : interaction.active === false
                                    ? 'border-[#E8E8E5] bg-[#F7F8F7] opacity-65 hover:border-[#fc7303]/40 hover:opacity-90'
                                    : 'border-[#E8E8E5] bg-white hover:border-[#fc7303]/40 hover:shadow-sm'
                                }`}
                            >
                              <div className="relative flex w-7 shrink-0 justify-center">
                                <span className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-black ${selected ? 'border-[#fc7303] bg-white text-[#fc7303]' : 'border-[#DCE0DB] bg-white text-[#6F7772]'}`}>
                                  {index + 1}
                                </span>
                                {index < filteredInteractions.length - 1 && <span className="absolute top-7 h-[calc(100%+1.15rem)] w-px bg-[#E5E8E3]" />}
                              </div>

                              <div className="flex min-w-0 flex-1 flex-col gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                                    <span className={`font-mono text-[11px] font-black ${selected ? 'text-[#4338ca]' : 'text-[#4F5752]'}`}>
                                      {formatTime(interaction.timestamp)}
                                    </span>
                                    <span className="rounded-md bg-[#eef2ff] px-2 py-0.5 text-[10px] font-bold text-[#4338ca]">
                                      {meta.label}
                                    </span>
                                    {interaction.pauseVideo && (
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                        Pauses video
                                      </span>
                                    )}
                                  </div>

                                  <h3 className="text-sm font-extrabold leading-relaxed text-[#17231F]">
                                    <button type="button" onClick={event => { event.stopPropagation(); setSelectedInteractionId(interaction.id); playerRef.current?.openInteraction(interaction.id); }} className="max-w-full whitespace-normal break-words text-left hover:text-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500" aria-label={`Preview ${interaction.title} at ${formatTime(interaction.timestamp)}`}>{interaction.title}</button>
                                  </h3>

                                  <p className="mt-1 text-[11px] text-[#858A91]">
                                    {interaction.pauseVideo
                                      ? 'Blocking learner checkpoint'
                                      : `Non-blocking overlay${interaction.duration ? ` for ${interaction.duration}s` : ''}`}
                                  </p>
                                </div>

                                <div className="flex shrink-0 items-center gap-0.5" onClick={(event) => event.stopPropagation()}>
                                  {workspaceMode === 'editor' && (
                                    <>
                                      <IconAction
                                        title="Edit interaction"
                                        onClick={(event) => openEditInteraction(interaction, event.currentTarget)}
                                      >
                                        <Pencil size={15} />
                                      </IconAction>
                                      <IconAction
                                        title="Duplicate interaction"
                                        onClick={() => handleDuplicateInteraction(interaction)}
                                      >
                                        <Copy size={15} />
                                      </IconAction>
                                      <IconAction
                                        title="Delete interaction"
                                        danger
                                        onClick={() => handleDeleteInteraction(interaction.id)}
                                      >
                                        <Trash2 size={15} />
                                      </IconAction>
                                    </>
                                  )}
                                  <span className={`hidden rounded-full px-2 py-1 text-[10px] font-bold lg:inline ${interaction.active === false ? 'border border-slate-200 bg-slate-100 text-slate-500' : 'border border-emerald-100 bg-emerald-50 text-emerald-700'}`}>
                                    {interaction.active === false ? 'Inactive' : 'Active'}
                                  </span>
                                </div>
                              </div>
                            </article>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'notes' && (
                  <div className="space-y-3">
                    <form onSubmit={handleAddNote} className="rounded-2xl border border-[#E8E8E5] bg-[#FAFAF8] p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">Add note</span>
                        <span className="rounded-md bg-[#fff0e5] px-2 py-0.5 font-mono text-[10px] font-black text-[#fc7303]">
                          {formatTime(currentTime)}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={newNoteInput}
                          onChange={(event) => setNewNoteInput(event.target.value)}
                          placeholder="Write a note at the current time..."
                          className="min-w-0 flex-1 rounded-xl border border-[#E4E4E1] bg-white px-3 py-2 text-xs outline-none focus:border-[#fc7303]"
                        />
                        <button
                          type="submit"
                          disabled={!newNoteInput.trim()}
                          className="rounded-xl bg-[#fc7303] px-3 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    </form>

                    {(project.notes ?? []).length === 0 ? (
                      <EmptyPanel
                        title="No notes yet"
                        description="Create timestamped notes while reviewing the lesson."
                      />
                    ) : (
                      (project.notes ?? [])
                        .slice()
                        .sort((a, b) => a.timestamp - b.timestamp)
                        .map((note) => (
                          <article
                            key={note.id}
                            onClick={() => handleSeek(note.timestamp)}
                            className="cursor-pointer rounded-2xl border border-[#E8E8E5] bg-white p-3.5 transition hover:border-[#fc7303]/35"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-md bg-[#fc7303] px-2 py-0.5 font-mono text-[10px] font-black text-white">
                                {formatTime(note.timestamp)}
                              </span>
                              <IconAction
                                title="Delete note"
                                danger
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleDeleteNote(note.id);
                                }}
                              >
                                <Trash2 size={14} />
                              </IconAction>
                            </div>
                            <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-[#30343A] sm:text-sm">
                              {note.text}
                            </p>
                          </article>
                        ))
                    )}
                  </div>
                )}

                {activeTab === 'captions' && (
                  <div className="space-y-2.5">
                    {workspaceMode === 'editor' && (
                      <>
                        <input
                          ref={transcriptFileRef}
                          type="file"
                          accept=".srt,.vtt,.txt,text/plain,text/vtt,application/x-subrip"
                          className="hidden"
                          onChange={handleTranscriptUpload}
                        />
                        <section className="rounded-2xl border border-[#D9DCD6] bg-[#FCFCFA] p-3.5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-sm font-bold text-[#202329]">Import transcript</p>
                              <p className="mt-0.5 text-xs leading-relaxed text-[#62666D]">
                                Upload SRT, VTT, or timestamped TXT. This replaces the current captions.
                              </p>
                            </div>
                            <button
                              type="button"
                              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#202329] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#353941]"
                              onClick={() => transcriptFileRef.current?.click()}
                            >
                              <Upload size={15} />
                              {project.transcript?.length ? 'Replace transcript' : 'Upload transcript'}
                            </button>
                          </div>
                          {transcriptImportError && (
                            <p className="mt-2 text-xs font-medium text-red-600" role="alert">
                              {transcriptImportError}
                            </p>
                          )}
                        </section>
                      </>
                    )}
                    {(project.transcript ?? []).length === 0 ? (
                      <EmptyPanel
                        title="No captions available"
                        description="Imported or generated transcript segments will appear here."
                      />
                    ) : (
                      (project.transcript ?? []).map((segment, index) => {
                        const end = segment.endTime ?? segment.startTime + 4;
                        const active =
                          currentTime >= segment.startTime && currentTime <= end;

                        return (
                          <article
                            key={segment.id ?? index}
                            id={segment.id === activeCaptionId ? 'active-caption' : undefined}
                            onClick={() => handleSeek(segment.startTime)}
                            className={`cursor-pointer rounded-2xl border p-3.5 transition ${active
                                ? 'border-[#fc7303]/55 bg-[#fff6ef] shadow-sm'
                                : 'border-[#E8E8E5] bg-white hover:border-[#fc7303]/30'
                              }`}
                          >
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-black ${active
                                  ? 'bg-[#fc7303] text-white'
                                  : 'bg-[#F1F1EF] text-[#676C73]'
                                }`}
                            >
                              {formatTime(segment.startTime)}
                            </span>
                            <p className="mt-2 text-xs leading-relaxed text-[#30343A] sm:text-sm">
                              {segment.text}
                            </p>
                          </article>
                        );
                      })
                    )}
                  </div>
                )}

                {activeTab === 'chapters' && (
                  <div className="space-y-3">
                    {workspaceMode === 'editor' && (
                      <form
                        onSubmit={handleAddChapter}
                        className="rounded-2xl border border-[#E8E8E5] bg-[#FAFAF8] p-3"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold">Add chapter</span>
                          <span className="rounded-md bg-[#fff0e5] px-2 py-0.5 font-mono text-[10px] font-black text-[#fc7303]">
                            {formatTime(currentTime)}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={newChapterInput}
                            onChange={(event) => setNewChapterInput(event.target.value)}
                            placeholder="Chapter title..."
                            className="min-w-0 flex-1 rounded-xl border border-[#E4E4E1] bg-white px-3 py-2 text-xs outline-none focus:border-[#fc7303]"
                          />
                          <button
                            type="submit"
                            disabled={!newChapterInput.trim()}
                            className="rounded-xl bg-[#fc7303] px-3 py-2 text-xs font-extrabold text-white disabled:opacity-40"
                          >
                            Add
                          </button>
                        </div>
                      </form>
                    )}

                    {project.bookmarks.length === 0 ? (
                      <EmptyPanel
                        title="No chapters yet"
                        description="Add chapter markers to make long lessons easier to navigate."
                      />
                    ) : (
                      project.bookmarks
                        .slice()
                        .sort((a, b) => a.timestamp - b.timestamp)
                        .map((bookmark, index) => (
                          <article
                            key={bookmark.id}
                            onClick={() => handleSeek(bookmark.timestamp)}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#E8E8E5] bg-white p-3.5 transition hover:border-[#fc7303]/35"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fff0e5] text-[10px] font-black text-[#fc7303]">
                                {index + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-extrabold sm:text-sm">{bookmark.label}</p>
                                <p className="mt-0.5 font-mono text-[10px] text-[#858A91]">
                                  {formatTime(bookmark.timestamp)}
                                </p>
                              </div>
                            </div>

                            {workspaceMode === 'editor' && (
                              <IconAction
                                title="Delete chapter"
                                danger
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleDeleteChapter(bookmark.id);
                                }}
                              >
                                <Trash2 size={14} />
                              </IconAction>
                            )}
                          </article>
                        ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </section>
      </main>

      {isAssessmentPreviewOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <section className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 text-[#17231f] shadow-2xl sm:p-6" role="dialog" aria-modal="true" aria-label="Assessment preview">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-widest text-[#16766a]">Creator dry run</p><h2 className="mt-1 text-xl font-black">Preview certification assessment</h2><p className="mt-1 text-xs text-[#69746e]">This preview is local only. It does not create an attempt or use learner credits.</p></div><button type="button" onClick={() => setIsAssessmentPreviewOpen(false)} className="rounded-lg px-3 py-2 text-xs font-bold text-[#69746e] hover:bg-[#f3f6f4]">Close</button></div>
            <div className="mt-5 space-y-4">{certificationQuestionBank.map((question, index) => <div key={question.id} className="rounded-2xl bg-[#141c1a] p-3 text-white"><p className="text-sm font-bold">{index + 1}. {question.question}</p>{'scenario' in question && question.scenario && <p className="mt-2 text-sm">{question.scenario}</p>}<AssessmentQuestionInput index={index} question={{ ...question, ...(question.type === 'true-false' ? { options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }] } : {}), ...('pairs' in question && question.pairs ? { pairs: question.pairs.map(pair => ({ id: pair.id, left: pair.left })), matchingOptions: question.pairs.map(pair => ({ id: pair.rightId, text: pair.right })).reverse() } : {}), ...('items' in question && question.items ? { items: question.items.slice().reverse() } : {}) }} value={assessmentPreviewAnswers[question.id]} onChange={value => setAssessmentPreviewAnswers(current => ({ ...current, [question.id]: value }))} /></div>)}</div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><button type="button" disabled={certificationQuestionBank.some(question => !['multiple-choice', 'true-false', 'fill-blank'].includes(question.type))} onClick={gradeAssessmentPreview} className="rounded-xl bg-[#16766a] px-4 py-2.5 text-xs font-extrabold text-white">Check preview</button>{certificationQuestionBank.some(question => !['multiple-choice', 'true-false', 'fill-blank'].includes(question.type)) && <p className="text-xs text-slate-500">Preview checks layout only. These question types are scored in the learner assessment.</p>}{assessmentPreviewScore !== null && <p className="text-sm font-extrabold text-[#16766a]">Score: {assessmentPreviewScore}% Â· {assessmentPreviewScore >= (project.publishing?.certification?.passingScorePercent ?? 70) ? 'Pass' : 'Below pass mark'}</p>}</div>
            {assessmentPreviewScore !== null && assessmentPreviewScore >= (project.publishing?.certification?.passingScorePercent ?? 70) && <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-base font-black text-emerald-900">Assessment passed â€” achievement state</p><p className="mt-1 text-xs text-emerald-800">Learners will see this success state and a certificate download after passing.</p><CertificateCard showActions={false} certificate={{ valid: true, certificateId: 'preview-certificate', verificationCode: 'PREVIEW', issuedAt: Date.now(), score: assessmentPreviewScore, learnerName: user?.displayName || 'Preview learner', lessonTitle: project.title, issuerName: 'VLearn Studio', versionLabel: project.publishing?.versionLabel || '1.0' }} /><p className="mt-2 text-center text-[11px] font-semibold text-emerald-800">Certificate download is enabled in the learner flow after publishing. This preview does not issue a real certificate.</p></div>}
          </section>
        </div>
      )}

      <PublishDialog
        open={isPublishOpen}
        project={project}
        onClose={() => setIsPublishOpen(false)}
        onPublishingConfigChange={handlePublishingConfigChange}
      />

      {isLessonDetailsOpen && <LessonDetailsDialog project={project} onClose={() => setIsLessonDetailsOpen(false)} onSave={saveLessonDetails} />}

      <InteractionEditorModal projectId={project.id} interactions={project.interactions} bookmarks={project.bookmarks}
        isOpen={isEditorModalOpen && Boolean(editingInteraction)}
        onClose={() => {
          setIsEditorModalOpen(false);
          setEditingInteraction(null);
          setEditorAnchorRect(null);
        }}
        onSave={handleSaveInteraction}
        initialInteraction={editingInteraction}
        anchorRect={editorAnchorRect}
        currentVideoTime={currentTime}
        transcript={project.transcript}
        videoTitle={project.title}
        videoDescription={project.description}
        videoDuration={project.duration}
      />

    </div>
  );
}

function EmptyPanel({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#DCDCD8] bg-[#FAFAF8] p-8 text-center">
      <FileText size={22} className="mx-auto text-[#B0B3B7]" />
      <p className="mt-2 text-xs font-extrabold text-[#50545A]">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-[11px] leading-relaxed text-[#8B8F95]">
        {description}
      </p>
    </div>
  );
}

function IconAction({
  title,
  danger = false,
  onClick,
  children,
}: {
  title: string;
  danger?: boolean;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${danger
          ? 'text-red-500 hover:bg-red-50 hover:text-red-600'
          : 'text-[#858A91] hover:bg-[#F4F4F2] hover:text-[#101010]'
        }`}
    >
      {children}
    </button>
  );
}
