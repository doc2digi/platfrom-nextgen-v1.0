import { getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnyInteraction, Bookmark, InteractiveVideoProject, TranscriptSegment, VideoAspectRatio, VideoNote } from '../../../../../packages/domain/src/project/types';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { InteractionOverlay } from './components/editor/InteractionOverlay';
import { InteractionEditorModal } from './components/editor/InteractionEditorModal';
import { AddBookmarkModal } from './components/editor/AddBookmarkModal';
import { OnDemandAIQAModal } from './components/editor/OnDemandAIQAModal';
import { formatTime } from '../../../../../packages/domain/src/shared/helpers';
import { VLearnLogo } from '../../../../../packages/legacy-shared/src/components/brand/Logo';
import { ArrowLeft, ChevronDown, CirclePlus, Coins, Copy, Filter, Maximize2, Minimize2, Pause, Pencil, Play, Search, Settings, Share2, Sparkles, Trash2, Volume2, VolumeX, CheckCircle2 } from 'lucide-react';

type WorkspaceTab = 'questions' | 'notes' | 'captions' | 'chapters';
type InteractionFilter = 'all' | 'quiz' | 'blanks' | 'true-false' | 'pop-ups' | 'hotspots' | 'concept-check';

const filterOptions: Array<{ id: InteractionFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'blanks', label: 'Blanks' },
  { id: 'true-false', label: 'True/False' },
  { id: 'pop-ups', label: 'Pop-ups' },
  { id: 'hotspots', label: 'Hotspots' },
  { id: 'concept-check', label: 'Concept Check' },
];

export function ProjectWorkspaceScreen({ defaultTab = 'questions' }: { defaultTab?: WorkspaceTab }) {
  const { projects, selectedProjectId, setSelectedProjectId, updateProject } = useProjects();
  const { match, navigate } = useRouter();
  const { user, accountAccess } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);

  const projectId = 'projectId' in match ? match.projectId : selectedProjectId;
  const project = projects.find((item) => item.id === projectId) ?? projects[0];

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

  // View Mode: 'editor' vs 'learner'
  const [workspaceMode, setWorkspaceMode] = useState<'editor' | 'learner'>('editor');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(defaultTab);
  const [activeFilter, setActiveFilter] = useState<InteractionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Video State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(3); // Start at 00:03 matching mockup
  const [duration, setDuration] = useState(project?.duration || 46);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSpeedOpen, setIsSpeedOpen] = useState(false);

  // Mobile & Orientation Detection
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const checkMobileAndOrientation = () => {
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      const isSmall = window.innerWidth < 768 || window.innerHeight < 768;
      const isPort = window.innerHeight > window.innerWidth;
      setIsMobileDevice(isTouch || isSmall);
      setIsPortrait(isPort);
    };
    checkMobileAndOrientation();
    window.addEventListener('resize', checkMobileAndOrientation);
    window.addEventListener('orientationchange', checkMobileAndOrientation);
    return () => {
      window.removeEventListener('resize', checkMobileAndOrientation);
      window.removeEventListener('orientationchange', checkMobileAndOrientation);
    };
  }, []);

  // Enter/Exit Horizontal Landscape Fullscreen
  const enterLandscapeFullscreen = async () => {
    setIsFullscreen(true);
    try {
      const elem = playerContainerRef.current || document.documentElement;
      if (elem.requestFullscreen) {
        await elem.requestFullscreen();
      } else if ((elem as any).webkitRequestFullscreen) {
        await (elem as any).webkitRequestFullscreen();
      }
    } catch (e) {
      // CSS pseudo-fullscreen fallback
    }

    try {
      if ((window.screen?.orientation as any)?.lock) {
        await (window.screen.orientation as any).lock('landscape');
      }
    } catch (e) {}
  };

  const exitLandscapeFullscreen = async () => {
    setIsFullscreen(false);
    try {
      if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        }
      }
    } catch (e) {}

    try {
      if ((window.screen?.orientation as any)?.unlock) {
        (window.screen.orientation as any).unlock();
      }
    } catch (e) {}
  };

  const handleToggleFullscreen = () => {
    if (isFullscreen) {
      exitLandscapeFullscreen();
    } else {
      enterLandscapeFullscreen();
    }
  };

  // Sync native fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isNativeFs = !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
      if (!isNativeFs && isFullscreen && !isMobileDevice) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [isFullscreen, isMobileDevice]);

  // Scrubber hover state
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Modals & Selection
  const [selectedInteractionId, setSelectedInteractionId] = useState<string | null>(
    project?.interactions?.[0]?.id ?? null,
  );
  const [completedInteractions, setCompletedInteractions] = useState<Set<string>>(new Set());
  const [isEditorModalOpen, setIsEditorModalOpen] = useState(false);
  const [editingInteraction, setEditingInteraction] = useState<AnyInteraction | null>(null);
  const [isBookmarkModalOpen, setIsBookmarkModalOpen] = useState(false);

  const [isAskAIOpen, setIsAskAIOpen] = useState(false);

  // Auto-pause video at interaction checkpoint in Learner Mode
  useEffect(() => {
    if (workspaceMode === 'learner' && isPlaying) {
      const triggering = project?.interactions?.find(
        (int) => Math.abs(int.timestamp - currentTime) <= 0.4 && !completedInteractions.has(int.id),
      );
      if (triggering) {
        setIsPlaying(false);
        setSelectedInteractionId(triggering.id);
      }
    }
  }, [currentTime, isPlaying, workspaceMode, project?.interactions, completedInteractions]);

  // Inline additions for Notes/Chapters
  const [newNoteInput, setNewNoteInput] = useState('');
  const [newChapterInput, setNewChapterInput] = useState('');

  // Video element sync
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onLoadedMetadata = () => {
      if (video.duration && !isNaN(video.duration)) {
        setDuration(Math.round(video.duration));
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime);
    };

    const onEnded = () => {
      setIsPlaying(false);
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('ended', onEnded);

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('ended', onEnded);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      video.play().catch(() => setIsPlaying(false));
    } else {
      video.pause();
    }
  }, [isPlaying]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = muted ? 0 : volume;
    video.playbackRate = playbackRate;
  }, [volume, muted, playbackRate]);

  // Handle Play/Pause
  const handlePlayPause = () => {
    if (!isPlaying) {
      if (isMobileDevice && !isFullscreen) {
        enterLandscapeFullscreen();
      }
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  };

  // Handle Direct Seek
  const handleSeek = (timeInSec: number) => {
    const safeTime = Math.max(0, Math.min(duration, timeInSec));
    setCurrentTime(safeTime);
    if (videoRef.current) {
      videoRef.current.currentTime = safeTime;
    }
  };

  // Scrubber Dragging / Clicking Calculations
  const calculateScrubTime = (clientX: number) => {
    if (!scrubberRef.current) return 0;
    const rect = scrubberRef.current.getBoundingClientRect();
    const pos = (clientX - rect.left) / rect.width;
    const clampedPos = Math.max(0, Math.min(1, pos));
    return clampedPos * duration;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsScrubbing(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const newTime = calculateScrubTime(e.clientX);
    handleSeek(newTime);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubberRef.current) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    setHoverX(x);
    const time = (x / rect.width) * duration;
    setHoverTime(time);

    if (isScrubbing) {
      handleSeek(time);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      setIsScrubbing(false);
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const safeDuration = duration > 0 ? duration : 46;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  // Filter and Search Interactions
  const filteredInteractions = useMemo(() => {
    return (project?.interactions || []).filter((item) => {
      // Category filter
      if (activeFilter === 'quiz' && item.type !== 'multiple-choice') return false;
      if (activeFilter === 'blanks' && item.type !== 'fill-blank') return false;
      if (activeFilter === 'true-false' && item.type !== 'true-false') return false;
      if (activeFilter === 'pop-ups' && item.type !== 'popup-text' && item.type !== 'sticky-note') return false;
      if (activeFilter === 'hotspots' && item.type !== 'hotspot') return false;
      if (activeFilter === 'concept-check' && item.type !== 'concept-check') return false;

      // Text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch = item.title?.toLowerCase().includes(q);
        const typeMatch = item.type?.toLowerCase().includes(q);
        return titleMatch || typeMatch;
      }
      return true;
    });
  }, [project?.interactions, activeFilter, searchQuery]);

  // Interaction Mutations
  const handleSaveInteraction = (saved: AnyInteraction) => {
    updateProject(project.id, (cur) => {
      const exists = cur.interactions.some((i) => i.id === saved.id);
      const nextList = exists
        ? cur.interactions.map((i) => (i.id === saved.id ? saved : i))
        : [...cur.interactions, saved];
      return {
        ...cur,
        interactions: nextList.sort((a, b) => a.timestamp - b.timestamp),
        updatedTimestamp: Date.now(),
      };
    });
    setSelectedInteractionId(saved.id);
  };

  const handleDeleteInteraction = (id: string) => {
    updateProject(project.id, (cur) => ({
      ...cur,
      interactions: cur.interactions.filter((i) => i.id !== id),
      updatedTimestamp: Date.now(),
    }));
  };

  const handleDuplicateInteraction = (interaction: AnyInteraction) => {
    const copy: AnyInteraction = {
      ...interaction,
      id: `int-${Date.now().toString(36)}`,
      title: `${interaction.title} (Copy)`,
      timestamp: Math.min(duration, interaction.timestamp + 4),
    };
    handleSaveInteraction(copy);
  };

  // Notes & Chapters Mutations
  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteInput.trim()) return;
    const note: VideoNote = {
      id: `note-${Date.now().toString(36)}`,
      timestamp: Math.round(currentTime),
      text: newNoteInput.trim(),
      tag: 'important',
      createdAt: Date.now(),
    };
    updateProject(project.id, (cur) => ({
      ...cur,
      notes: [...(cur.notes || []), note],
    }));
    setNewNoteInput('');
  };

  const handleDeleteNote = (id: string) => {
    updateProject(project.id, (cur) => ({
      ...cur,
      notes: (cur.notes || []).filter((n) => n.id !== id),
    }));
  };

  const handleAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterInput.trim()) return;
    const bm: Bookmark = {
      id: `bm-${Date.now().toString(36)}`,
      label: newChapterInput.trim(),
      timestamp: Math.round(currentTime),
    };
    updateProject(project.id, (cur) => ({
      ...cur,
      bookmarks: [...cur.bookmarks, bm],
    }));
    setNewChapterInput('');
  };

  const handleDeleteChapter = (id: string) => {
    updateProject(project.id, (cur) => ({
      ...cur,
      bookmarks: cur.bookmarks.filter((b) => b.id !== id),
    }));
  };

  // Checkpoint Badge Helpers
  const getBadgeStyle = (type: string) => {
    switch (type) {
      case 'popup-text':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Pop-up Note',
        };
      case 'multiple-choice':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Quiz',
        };
      case 'concept-check':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'AI Tutor',
        };
      case 'fill-blank':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Blanks',
        };
      case 'true-false':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'True/False',
        };
      case 'hotspot':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Hotspots',
        };
      case 'code':
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Code Sandbox',
        };
      default:
        return {
          timeBg: 'bg-[#fc7303] text-white',
          typeBg: 'bg-[#fff0e5] text-[#fc7303]',
          label: 'Interaction',
        };
    }
  };

  // Timeline Marker Icons
  const renderMarkerIcon = (item: { id: string; type: string; timestamp: number }) => {
    return (
      <div className="w-5 h-5 rounded-full bg-[#fc7303] border-2 border-white shadow-md flex items-center justify-center text-white font-bold text-[10px]">
        {item.type === 'multiple-choice' && 'Q'}
        {item.type === 'popup-text' && 'T'}
        {item.type === 'fill-blank' && 'B'}
        {item.type === 'true-false' && '✓'}
        {item.type === 'concept-check' && '★'}
        {item.type === 'chapter' && '⚑'}
        {item.type === 'hotspot' && '●'}
        {!['multiple-choice', 'popup-text', 'fill-blank', 'true-false', 'concept-check', 'chapter', 'hotspot'].includes(item.type) && '•'}
      </div>
    );
  };

  // Active interaction for video overlay
  const activeInteraction = project.interactions.find(
    (int) => int.id === selectedInteractionId || Math.abs(int.timestamp - currentTime) <= 1.5,
  );

  return (
    <div
      className="min-h-screen font-sans bg-[#F5F5F5] text-[#101010]"
      data-testid="project-workspace-screen"
    >
      {/* ========================================================= */}
      {/* 1. TOP NAVIGATION BAR (DESKTOP)                            */}
      {/* ========================================================= */}
      <header className="hidden md:flex items-center justify-between px-6 py-3.5 bg-white border-b border-[#EBEBEB] text-[#101010] shadow-xs sticky top-0 z-40">
        {/* Left: Back to Dashboard */}
        <button
          type="button"
          onClick={() => navigate(workspaceRoutes.home)}
          className="flex items-center gap-2 text-sm font-semibold text-[#5A606A] hover:text-[#101010] transition-colors cursor-pointer"
        >
          <ArrowLeft size={17} />
          <span>Back to Dashboard</span>
        </button>

        {/* Center: VLearn Studio Brand Logo */}
        <div className="flex items-center gap-2.5">
          <VLearnLogo size={30} />
          <span className="font-extrabold text-lg tracking-tight text-[#101010]">VLearn Studio</span>
        </div>

        {/* Right: Credits, Share, Profile Avatar */}
        <div className="flex items-center gap-3">
          {/* Credits */}
          <button
            type="button"
            onClick={() => navigate('/app/account/billing')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#EBEBEB] bg-[#F5F5F5] text-[#101010] hover:bg-[#EAEAEA] text-xs font-semibold transition-colors cursor-pointer"
          >
            <Coins size={14} className="text-[#fc7303]" />
            <span>Credits</span>
          </button>

          {/* Share Button (Brand Blue) */}
          <button
            type="button"
            onClick={() => navigate(projectRoutes.share(project.id))}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Share2 size={14} />
            <span>Share</span>
          </button>

          {/* User Profile Avatar */}
          <div className="flex items-center gap-1 cursor-pointer pl-1">
            <img
              src={
                user?.photoURL ||
                'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=120&q=80'
              }
              alt="User"
              className="w-8 h-8 rounded-full object-cover ring-2 ring-[#fc7303]/20"
            />
            <ChevronDown size={14} className="text-[#8C93A0]" />
          </div>
        </div>
      </header>

      {/* ========================================================= */}
      {/* 2. TOP APP BAR (MOBILE)                                   */}
      {/* ========================================================= */}
      <div className="md:hidden px-4 py-3 bg-white border-b border-[#EBEBEB] flex items-center justify-between shadow-xs sticky top-0 z-40">
        <button
          type="button"
          onClick={() => navigate(workspaceRoutes.home)}
          className="p-1 text-[#5A606A] hover:text-[#101010]"
        >
          <ArrowLeft size={20} />
        </button>

        <h2 className="font-bold text-base tracking-tight truncate max-w-[200px] text-[#101010]">
          {project.title}
        </h2>

        {/* Saved Badge */}
        <div className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold">
          <CheckCircle2 size={12} className="text-emerald-600" />
          <span>Saved</span>
        </div>
      </div>

      {/* ========================================================= */}
      {/* 3. MAIN WORKSPACE CONTAINER                               */}
      {/* ========================================================= */}
      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-4">
        {/* Title Bar & Mode Switcher Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Desktop Title & Status */}
          <div className="hidden md:flex items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-[#101010]">{project.title}</h1>
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-xs font-semibold">
              <CheckCircle2 size={13} className="text-emerald-600" />
              <span>Saved</span>
            </div>
          </div>

          {/* Segmented Mode Toggle: [ Editor | Learner ] */}
          <div className="w-full sm:w-auto p-1 rounded-xl flex items-center border border-[#EBEBEB] bg-white shadow-xs">
            <button
              type="button"
              onClick={() => setWorkspaceMode('editor')}
              className={`flex-1 sm:flex-initial px-6 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                workspaceMode === 'editor'
                  ? 'bg-[#fc7303] text-white shadow-xs'
                  : 'text-[#5A606A] hover:text-[#101010]'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('learner')}
              className={`flex-1 sm:flex-initial px-6 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                workspaceMode === 'learner'
                  ? 'bg-[#fc7303] text-white shadow-xs'
                  : 'text-[#5A606A] hover:text-[#101010]'
              }`}
            >
              Learner
            </button>
          </div>
        </div>

        {/* ======================================================= */}
        {/* 4. TWO-COLUMN WORKSPACE GRID (STAGE + SIDEBAR)         */}
        {/* ======================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
          {/* ===================================================== */}
          {/* LEFT COLUMN: VIDEO PLAYER & ACTION BUTTONS (cols 7)   */}
          {/* ===================================================== */}
          <div className="lg:col-span-7 flex flex-col space-y-4">
            {/* Integrated Video Player Card */}
            <div
              ref={playerContainerRef}
              style={
                isFullscreen
                  ? isPortrait && isMobileDevice
                    ? {
                        position: 'fixed',
                        width: '100vh',
                        height: '100vw',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%) rotate(90deg)',
                        zIndex: 99999,
                      }
                    : {
                        position: 'fixed',
                        width: '100vw',
                        height: '100vh',
                        top: 0,
                        left: 0,
                        transform: 'none',
                        zIndex: 99999,
                      }
                  : undefined
              }
              className={`overflow-hidden transition-all ${
                isFullscreen
                  ? 'bg-black flex flex-col justify-center items-center border-none rounded-none p-0 m-0'
                  : 'rounded-2xl sm:rounded-3xl border border-[#EBEBEB] bg-white flex flex-col shadow-sm'
              }`}
            >
              {/* Video Surface */}
              <div
                className={`relative bg-[#101010] overflow-hidden group ${
                  isFullscreen
                    ? 'w-full h-full flex items-center justify-center m-auto'
                    : 'aspect-video'
                }`}
              >
                <video
                  ref={videoRef}
                  src={project.videoUrl}
                  poster={getProjectThumbnailUrl(project)}
                  playsInline
                  className={`w-full h-full ${isFullscreen ? 'object-contain' : 'object-cover'}`}
                />

                {/* Exit Fullscreen Float Button (top-right in fullscreen) */}
                {isFullscreen && (
                  <button
                    type="button"
                    onClick={exitLandscapeFullscreen}
                    className="absolute top-3 right-3 z-40 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white border border-white/20 backdrop-blur-xs transition-transform hover:scale-105 cursor-pointer shadow-lg"
                    title="Exit Fullscreen"
                    aria-label="Exit Fullscreen"
                  >
                    <Minimize2 size={18} />
                  </button>
                )}

                {/* Central Play/Pause Overlay Button (hidden when interaction overlay is active in learner mode) */}
                {(!activeInteraction || workspaceMode === 'editor' || isPlaying) && (
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    className="absolute inset-0 m-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/40 hover:bg-black/60 border-2 border-white/90 backdrop-blur-xs flex items-center justify-center text-white transition-transform hover:scale-105 cursor-pointer z-20 shadow-2xl"
                    title={isPlaying ? 'Pause video' : 'Play video'}
                  >
                    {isPlaying ? (
                      <Pause size={28} className="fill-white text-white" />
                    ) : (
                      <Play size={28} className="fill-white text-white translate-x-0.5" />
                    )}
                  </button>
                )}

                {/* Active In-Video Interactive Card Overlay */}
                {activeInteraction && (
                  <InteractionOverlay
                    interaction={activeInteraction}
                    mode={workspaceMode}
                    onComplete={(wasCorrect) => {
                      setCompletedInteractions((prev) => new Set(prev).add(activeInteraction.id));
                    }}
                    onResumeVideo={() => {
                      setCompletedInteractions((prev) => new Set(prev).add(activeInteraction.id));
                      setIsPlaying(true);
                    }}
                    onPositionUpdate={(id, x, y) => {
                      updateProject(project.id, (cur) => ({
                        ...cur,
                        interactions: cur.interactions.map((i) => (i.id === id ? { ...i, x, y } : i)),
                      }));
                    }}
                    onSizeUpdate={(id, width, height) => {
                      updateProject(project.id, (cur) => ({
                        ...cur,
                        interactions: cur.interactions.map((i) => (i.id === id ? { ...i, width, height } : i)),
                      }));
                    }}
                    onEdit={(int) => {
                      setEditingInteraction(int);
                      setIsEditorModalOpen(true);
                    }}
                    onDelete={handleDeleteInteraction}
                    videoTitle={project.title}
                    transcript={project.transcript}
                    isSelected={selectedInteractionId === activeInteraction.id}
                    onSelect={() => setSelectedInteractionId(activeInteraction.id)}
                  />
                )}

                {/* In Fullscreen mode: Floating HUD Controls at bottom of video */}
                {isFullscreen && (
                  <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-4 sm:p-5 pt-8 text-white z-30 transition-opacity">
                    {/* Scrubber Bar */}
                    <div className="relative pt-2 pb-1">
                      <div
                        ref={scrubberRef}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerLeave={() => !isScrubbing && setHoverTime(null)}
                        className="relative h-2 w-full bg-white/20 rounded-full cursor-pointer touch-none"
                      >
                        {/* Orange Progress Fill */}
                        <div
                          className="absolute top-0 bottom-0 left-0 bg-[#fc7303] rounded-full pointer-events-none"
                          style={{ width: `${progressPercent}%` }}
                        />

                        {/* Timeline Pin Markers */}
                        {[
                          { id: 'm1', type: 'multiple-choice', timestamp: 12 },
                          { id: 'm2', type: 'popup-text', timestamp: 16 },
                          { id: 'm3', type: 'fill-blank', timestamp: 20 },
                          { id: 'm4', type: 'chapter', timestamp: 24 },
                          { id: 'm5', type: 'popup-text', timestamp: 28 },
                          { id: 'm6', type: 'multiple-choice', timestamp: 32 },
                          { id: 'm7', type: 'concept-check', timestamp: 36, question: 'What is the key idea?' },
                          { id: 'm8', type: 'chapter', timestamp: 40 },
                          { id: 'm9', type: 'popup-text', timestamp: 44 },
                        ].map((marker) => {
                          const leftPos = Math.min(98, Math.max(2, (marker.timestamp / safeDuration) * 100));
                          return (
                            <div
                              key={marker.id}
                              style={{ left: `${leftPos}%` }}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSeek(marker.timestamp);
                              }}
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 cursor-pointer hover:scale-125 transition-transform"
                            >
                              {renderMarkerIcon(marker)}
                            </div>
                          );
                        })}

                        {/* Playhead Thumb */}
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 bg-white rounded-full shadow-[0_0_8px_rgba(252,115,3,0.8)] border-2 border-[#fc7303] pointer-events-none z-30"
                          style={{ left: `${progressPercent}%` }}
                        />
                      </div>

                      {/* Hover Tooltip */}
                      {hoverTime !== null && (
                        <div
                          className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#101010] text-white font-mono text-[10px] shadow pointer-events-none border border-white/20 z-30"
                          style={{ left: `${hoverX}px` }}
                        >
                          {formatTime(hoverTime)}
                        </div>
                      )}
                    </div>

                    {/* Control Bar: Play, Volume, Time, CC, Settings, Fullscreen */}
                    <div className="flex items-center justify-between pt-1 text-white">
                      {/* Left Controls */}
                      <div className="flex items-center gap-3 sm:gap-4">
                        <button
                          type="button"
                          onClick={handlePlayPause}
                          className="text-white hover:text-[#fc7303] transition-colors cursor-pointer"
                          title={isPlaying ? 'Pause' : 'Play'}
                        >
                          {isPlaying ? <Pause size={18} className="fill-current" /> : <Play size={18} className="fill-current" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => setMuted(!muted)}
                          className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                        >
                          {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                        </button>

                        {/* Timestamp display: 00:03 / 00:46 */}
                        <span className="font-mono text-xs sm:text-sm font-semibold tracking-tight text-white">
                          {formatTime(currentTime)} / {formatTime(duration)}
                        </span>
                      </div>

                      {/* Right Controls: CC, Speed/Settings, Fullscreen */}
                      <div className="flex items-center gap-3 sm:gap-4">
                        {/* Closed Caption Pill */}
                        <button
                          type="button"
                          onClick={() => setSubtitlesOn(!subtitlesOn)}
                          className={`px-1.5 py-0.5 rounded-md border text-[11px] font-bold tracking-wider transition-colors cursor-pointer ${
                            subtitlesOn
                              ? 'border-[#fc7303] bg-[#fc7303]/20 text-[#fc7303]'
                              : 'border-white/20 text-slate-300 hover:border-white/40'
                          }`}
                        >
                          CC
                        </button>

                        {/* Settings Gear */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setIsSpeedOpen(!isSpeedOpen)}
                            className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                          >
                            <Settings size={18} />
                          </button>

                          {isSpeedOpen && (
                            <div className="absolute right-0 bottom-full mb-2 w-32 rounded-xl border border-white/10 p-1 shadow-2xl z-40 text-xs font-semibold bg-[#1c1c1c] text-white">
                              {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                                <button
                                  key={rate}
                                  type="button"
                                  onClick={() => {
                                    setPlaybackRate(rate);
                                    setIsSpeedOpen(false);
                                  }}
                                  className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                                    playbackRate === rate
                                      ? 'bg-[#fc7303] text-white'
                                      : 'hover:bg-white/10'
                                  }`}
                                >
                                  {rate === 1 ? 'Normal (1x)' : `${rate}x`}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Fullscreen */}
                        <button
                          type="button"
                          onClick={handleToggleFullscreen}
                          className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                        >
                          <Minimize2 size={18} />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Integrated Timeline Scrubber Track (when NOT in fullscreen) */}
              {!isFullscreen && (
                <div className="p-4 sm:p-5 pt-3 space-y-3.5 bg-white">
                  {/* Scrubber Bar */}
                  <div className="relative pt-2 pb-1">
                    <div
                      ref={scrubberRef}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerLeave={() => !isScrubbing && setHoverTime(null)}
                      className="relative h-2 w-full bg-[#E5E7EB] rounded-full cursor-pointer touch-none"
                    >
                      {/* Blue Progress Fill */}
                      <div
                        className="absolute top-0 bottom-0 left-0 bg-[#fc7303] rounded-full pointer-events-none"
                        style={{ width: `${progressPercent}%` }}
                      />

                      {/* Timeline Pin Markers */}
                      {[
                        { id: 'm1', type: 'multiple-choice', timestamp: 12 },
                        { id: 'm2', type: 'popup-text', timestamp: 16 },
                        { id: 'm3', type: 'fill-blank', timestamp: 20 },
                        { id: 'm4', type: 'chapter', timestamp: 24 },
                        { id: 'm5', type: 'popup-text', timestamp: 28 },
                        { id: 'm6', type: 'multiple-choice', timestamp: 32 },
                        { id: 'm7', type: 'concept-check', timestamp: 36, question: 'What is the key idea?' },
                        { id: 'm8', type: 'chapter', timestamp: 40 },
                        { id: 'm9', type: 'popup-text', timestamp: 44 },
                      ].map((marker) => {
                        const leftPos = Math.min(98, Math.max(2, (marker.timestamp / safeDuration) * 100));
                        return (
                          <div
                            key={marker.id}
                            style={{ left: `${leftPos}%` }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSeek(marker.timestamp);
                            }}
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 cursor-pointer hover:scale-125 transition-transform"
                          >
                            {renderMarkerIcon(marker)}
                          </div>
                        );
                      })}

                      {/* Playhead Thumb */}
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 bg-white rounded-full shadow-[0_0_8px_rgba(252, 115, 3,0.5)] border-2 border-[#fc7303] pointer-events-none z-30"
                        style={{ left: `${progressPercent}%` }}
                      />
                    </div>

                    {/* Hover Tooltip */}
                    {hoverTime !== null && (
                      <div
                        className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#101010] text-white font-mono text-[10px] shadow pointer-events-none border border-[#101010] z-30"
                        style={{ left: `${hoverX}px` }}
                      >
                        {formatTime(hoverTime)}
                      </div>
                    )}
                  </div>

                  {/* Control Bar: Play, Volume, Time, CC, Settings, Fullscreen */}
                  <div className="flex items-center justify-between pt-1 text-[#101010]">
                    {/* Left Controls */}
                    <div className="flex items-center gap-3 sm:gap-4">
                      <button
                        type="button"
                        onClick={handlePlayPause}
                        className="text-[#101010] hover:text-[#fc7303] transition-colors cursor-pointer"
                        title={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? <Pause size={18} className="fill-current" /> : <Play size={18} className="fill-current" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => setMuted(!muted)}
                        className="text-[#5A606A] hover:text-[#101010] transition-colors cursor-pointer"
                      >
                        {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                      </button>

                      {/* Timestamp display: 00:03 / 00:46 */}
                      <span className="font-mono text-xs sm:text-sm font-semibold tracking-tight text-[#101010]">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </span>
                    </div>

                    {/* Right Controls: CC, Speed/Settings, Fullscreen */}
                    <div className="flex items-center gap-3 sm:gap-4">
                      {/* Closed Caption Pill */}
                      <button
                        type="button"
                        onClick={() => setSubtitlesOn(!subtitlesOn)}
                        className={`px-1.5 py-0.5 rounded-md border text-[11px] font-bold tracking-wider transition-colors cursor-pointer ${
                          subtitlesOn
                            ? 'border-[#fc7303] bg-[#fff0e5] text-[#fc7303]'
                            : 'border-[#EBEBEB] text-[#5A606A] hover:border-[#8C93A0]'
                        }`}
                      >
                        CC
                      </button>

                      {/* Settings Gear */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setIsSpeedOpen(!isSpeedOpen)}
                          className="text-[#5A606A] hover:text-[#101010] transition-colors cursor-pointer"
                        >
                          <Settings size={18} />
                        </button>

                        {isSpeedOpen && (
                          <div className="absolute right-0 bottom-full mb-2 w-32 rounded-xl border border-[#EBEBEB] p-1 shadow-xl z-40 text-xs font-semibold bg-white text-[#101010]">
                            {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                onClick={() => {
                                  setPlaybackRate(rate);
                                  setIsSpeedOpen(false);
                                }}
                                className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                                  playbackRate === rate
                                    ? 'bg-[#fc7303] text-white'
                                    : 'hover:bg-[#F5F5F5]'
                                }`}
                              >
                                {rate === 1 ? 'Normal (1x)' : `${rate}x`}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Fullscreen */}
                      <button
                        type="button"
                        onClick={handleToggleFullscreen}
                        className="text-[#5A606A] hover:text-[#101010] transition-colors cursor-pointer"
                      >
                        <Maximize2 size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Two Large Action Buttons (Side by Side) */}
            <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
              {/* Ask AI Tutor Button */}
              <button
                type="button"
                onClick={() => setIsAskAIOpen(true)}
                className="py-3.5 sm:py-4 px-4 rounded-2xl border-2 border-[#fc7303] bg-white hover:bg-[#fff0e5] text-[#fc7303] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
              >
                <Sparkles size={18} className="shrink-0" />
                <span>Ask AI Tutor</span>
              </button>

              {/* Add Interaction Button */}
              <button
                type="button"
                onClick={() => {
                  setEditingInteraction(null);
                  setIsEditorModalOpen(true);
                }}
                className="py-3.5 sm:py-4 px-4 rounded-2xl bg-[#fc7303] hover:bg-[#e36300] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
              >
                <CirclePlus size={18} className="shrink-0" />
                <span>Add interaction</span>
              </button>
            </div>
          </div>

          {/* ===================================================== */}
          {/* RIGHT COLUMN: TABS, SEARCH, FILTERS & CARDS (cols 5)  */}
          {/* ===================================================== */}
          <div className="lg:col-span-5 flex flex-col space-y-4">
            {/* 1. Tabs Row with Pill Counts and Active Blue Line */}
            <div className="flex items-center justify-between border-b border-[#EBEBEB] pb-2">
              {[
                { id: 'questions', label: 'Questions', count: project.interactions.length },
                { id: 'notes', label: 'Notes', count: project.notes?.length || 3 },
                { id: 'captions', label: 'Captions', count: project.transcript?.length || 3 },
                { id: 'chapters', label: 'Chapters', count: project.bookmarks?.length || 6 },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id as WorkspaceTab)}
                    className={`relative pb-2 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-[#fc7303]'
                        : 'text-[#5A606A] hover:text-[#101010]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono ${
                        isActive
                          ? 'bg-[#fff0e5] text-[#fc7303]'
                          : 'bg-[#F5F5F5] text-[#5A606A]'
                      }`}
                    >
                      {tab.count}
                    </span>

                    {/* Active Blue Underline Bar */}
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#fc7303] rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* TAB CONTENT: QUESTIONS */}
            {activeTab === 'questions' && (
              <>
                {/* Search Field with Funnel Filter Button */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EBEBEB] bg-white text-[#101010] shadow-xs">
                    <Search size={15} className="text-[#8C93A0] shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search interactions"
                      className="w-full bg-transparent text-xs sm:text-sm focus:outline-none placeholder-[#8C93A0] text-[#101010]"
                    />
                  </div>

                  {/* Filter Button */}
                  <button
                    type="button"
                    className="p-2.5 rounded-xl border border-[#EBEBEB] bg-white text-[#5A606A] hover:bg-[#F5F5F5] hover:text-[#101010] shadow-xs transition-colors cursor-pointer"
                  >
                    <Filter size={17} />
                  </button>
                </div>

                {/* Filter Pills Row: All, Quiz, Blanks, True/False, Pop-ups, Hotspots, AI Tutor */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs font-semibold">
                  {filterOptions.map((opt) => {
                    const isSelected = activeFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setActiveFilter(opt.id)}
                        className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#fc7303] text-white shadow-xs font-bold'
                            : 'bg-white text-[#5A606A] border border-[#EBEBEB] hover:bg-[#F5F5F5] hover:text-[#101010] shadow-xs'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* List of Interaction Cards */}
                <div className="space-y-3">
                  {filteredInteractions.map((int) => {
                    const style = getBadgeStyle(int.type);
                    return (
                      <div
                        key={int.id}
                        onClick={() => {
                          handleSeek(int.timestamp);
                          setSelectedInteractionId(int.id);
                        }}
                        className="p-4 rounded-2xl border border-[#EBEBEB] bg-white hover:border-[#fc7303]/50 hover:shadow-sm transition-all cursor-pointer space-y-2.5"
                      >
                        {/* Header: Time Badge + Type Badge + Actions */}
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            {/* Time Pill */}
                            <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-md ${style.timeBg}`}>
                              {formatTime(int.timestamp)}
                            </span>
                            {/* Category Label Pill */}
                            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${style.typeBg}`}>
                              {style.label}
                            </span>
                          </div>

                          {/* Right Actions: Edit, Duplicate, Delete */}
                          <div
                            className="flex items-center gap-2 text-[#8C93A0]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setEditingInteraction(int);
                                setIsEditorModalOpen(true);
                              }}
                              className="hover:text-[#101010] p-0.5 transition-colors"
                              title="Edit interaction"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateInteraction(int)}
                              className="hover:text-[#101010] p-0.5 transition-colors"
                              title="Duplicate interaction"
                            >
                              <Copy size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInteraction(int.id)}
                              className="text-red-500 hover:text-red-600 p-0.5 transition-colors"
                              title="Delete interaction"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>

                        {/* Card Title */}
                        <h3 className="font-bold text-sm sm:text-base leading-snug tracking-tight text-[#101010]">
                          {int.title}
                        </h3>

                        {/* Blue Pauses Video Indicator */}
                        <p className="text-xs font-medium text-[#fc7303]">
                          {int.pauseVideo ? 'Pauses video' : `Overlay for ${int.duration || 5}s`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* TAB CONTENT: NOTES */}
            {activeTab === 'notes' && (
              <div className="space-y-3">
                <form onSubmit={handleAddNote} className="flex gap-2">
                  <input
                    type="text"
                    value={newNoteInput}
                    onChange={(e) => setNewNoteInput(e.target.value)}
                    placeholder="Add note at current time..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[#EBEBEB] bg-white text-[#101010] text-xs sm:text-sm focus:outline-none focus:border-[#fc7303]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    Add
                  </button>
                </form>

                <div className="space-y-2.5">
                  {(project.notes || []).map((note) => (
                    <div
                      key={note.id}
                      onClick={() => handleSeek(note.timestamp)}
                      className="p-3.5 rounded-2xl border border-[#EBEBEB] bg-white shadow-xs hover:border-[#fc7303]/40 transition-all cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#fc7303] text-white">
                          {formatTime(note.timestamp)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNote(note.id);
                          }}
                          className="text-red-500 hover:text-red-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm text-[#101010]">{note.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB CONTENT: CAPTIONS */}
            {activeTab === 'captions' && (
              <div className="space-y-2.5">
                {(project.transcript || []).map((seg, idx) => (
                  <div
                    key={seg.id || idx}
                    onClick={() => handleSeek(seg.startTime)}
                    className={`p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1 ${
                      currentTime >= seg.startTime && (seg.endTime ? currentTime <= seg.endTime : true)
                        ? 'border-[#fc7303] bg-[#fff0e5]'
                        : 'border-[#EBEBEB] bg-white shadow-xs hover:border-slate-300'
                    }`}
                  >
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#fc7303] text-white inline-block">
                      {formatTime(seg.startTime)}
                    </span>
                    <p className="text-xs sm:text-sm leading-relaxed text-[#101010]">{seg.text}</p>
                  </div>
                ))}
              </div>
            )}

            {/* TAB CONTENT: CHAPTERS */}
            {activeTab === 'chapters' && (
              <div className="space-y-3">
                <form onSubmit={handleAddChapter} className="flex gap-2">
                  <input
                    type="text"
                    value={newChapterInput}
                    onChange={(e) => setNewChapterInput(e.target.value)}
                    placeholder="New chapter bookmark title..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[#EBEBEB] bg-white text-[#101010] text-xs sm:text-sm focus:outline-none focus:border-[#fc7303]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    Add
                  </button>
                </form>

                <div className="space-y-2.5">
                  {(project.bookmarks || []).map((bm) => (
                    <div
                      key={bm.id}
                      onClick={() => handleSeek(bm.timestamp)}
                      className="p-3.5 rounded-2xl border border-[#EBEBEB] bg-white shadow-xs hover:border-[#fc7303]/40 transition-all cursor-pointer flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#fc7303] text-white">
                          {formatTime(bm.timestamp)}
                        </span>
                        <span className="font-semibold text-xs sm:text-sm text-[#101010]">{bm.label}</span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteChapter(bm.id);
                        }}
                        className="text-red-500 hover:text-red-600"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ========================================================= */}
      {/* 5. MODALS & POPUPS                                        */}
      {/* ========================================================= */}
      <InteractionEditorModal projectId={project.id}
        isOpen={isEditorModalOpen}
        onClose={() => {
          setIsEditorModalOpen(false);
          setEditingInteraction(null);
        }}
        onSave={handleSaveInteraction}
        initialInteraction={editingInteraction}
        currentVideoTime={currentTime}
      />

      <AddBookmarkModal
        isOpen={isBookmarkModalOpen}
        onClose={() => setIsBookmarkModalOpen(false)}
        onAddBookmark={(label, timestamp) => {
          updateProject(project.id, (cur) => ({
            ...cur,
            bookmarks: [...cur.bookmarks, { id: `bm-${Date.now().toString(36)}`, label, timestamp }],
          }));
        }}
        currentTime={currentTime}
      />

      <OnDemandAIQAModal projectId={project.id} settings={project.publishing?.aiQA}
        isOpen={isAskAIOpen}
        onClose={() => setIsAskAIOpen(false)}
        onResumeVideo={() => setIsPlaying(true)}
        currentTime={currentTime}
        videoTitle={project.title}
        videoDescription={project.description}
        transcript={project.transcript}
      />
    </div>
  );
}
