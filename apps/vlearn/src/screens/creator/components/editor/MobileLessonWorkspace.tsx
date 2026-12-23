import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';

type WorkspaceMode = 'editor' | 'learner';

interface MobileLessonWorkspaceProps {
  children: ReactNode;
  workspaceMode: WorkspaceMode;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  sequentialViewingEnabled: boolean;
  onToggleSequentialViewing: () => void;
  aiTutorEnabled: boolean;
  hasActiveAITutorInteraction: boolean;
  onToggleAITutor: () => void;
  onAskAI: () => void;
  onGenerateWithAI: () => void;
  onAddInteraction: (trigger: HTMLElement) => void;
  toolsOpen: boolean;
  onToolsOpenChange: (open: boolean) => void;
  hasOpenInteraction: boolean;
}

/** Portrait-only layout around the shared video player instance. */
export function MobileLessonWorkspace({
  children, workspaceMode, onWorkspaceModeChange, aiTutorEnabled,
  hasActiveAITutorInteraction, onAskAI, hasOpenInteraction,
}: MobileLessonWorkspaceProps) {
  const askAIUnavailable = !aiTutorEnabled || hasActiveAITutorInteraction;

  return (
    <>
      <div data-workspace-mode-switcher className="hidden grid-cols-2 rounded-lg border border-[#E5E5E2] bg-white p-0.5 max-md:grid">
        {(['editor', 'learner'] as WorkspaceMode[]).map((mode) => (
          <button key={mode} type="button" onClick={() => onWorkspaceModeChange(mode)} className={`min-h-[44px] rounded-md px-3 py-1.5 text-xs font-extrabold capitalize transition ${workspaceMode === mode ? 'bg-slate-800 text-white shadow-sm' : 'text-[#62666D] hover:bg-[#F7F7F5] hover:text-[#101010]'}`}>
            {mode === 'editor' ? 'Editor' : 'Preview lesson'}
          </button>
        ))}
      </div>

      <div className={`${hasOpenInteraction ? 'static z-auto backdrop-blur-none' : 'sticky top-14 z-20 backdrop-blur'} -mx-3 border-b border-[#E5E5E2] bg-[#F6F6F4]/96 px-3 pb-2 pt-1.5 shadow-[0_10px_22px_rgba(15,23,42,0.08)] md:static md:m-0 md:border-0 md:bg-transparent md:p-0 md:shadow-none md:backdrop-blur-none`}>
        {children}
      </div>

      {workspaceMode === 'learner' && (
        <div className="md:hidden">
          <button type="button" onClick={onAskAI} disabled={askAIUnavailable} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-cyan-200/80 bg-[linear-gradient(135deg,#0f766e_0%,#2563eb_100%)] px-3 text-xs font-extrabold text-white shadow-[0_10px_22px_rgba(37,99,235,0.20)] transition hover:shadow-[0_12px_26px_rgba(37,99,235,0.28)] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-none disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none">
            <Sparkles size={16} /> Ask AI
          </button>
        </div>
      )}


    </>
  );
}
