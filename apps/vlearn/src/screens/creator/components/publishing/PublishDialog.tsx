import { X } from 'lucide-react';
import type { InteractiveVideoProject, ProjectPublishingConfig } from '../../../../../../../packages/domain/src/project/types';
import { PublishPanel } from './PublishPanel';

export function PublishDialog({
  open,
  project,
  onClose,
  onPublishingConfigChange,
}: {
  open: boolean;
  project: InteractiveVideoProject;
  onClose: () => void;
  onPublishingConfigChange: (config: ProjectPublishingConfig) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Publish interactive video"
        className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-5xl sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#E9E9E5] px-4 py-3.5 sm:px-6">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#fc7303]">Publish</p>
            <h2 className="mt-0.5 truncate text-base font-extrabold text-[#101010] sm:text-lg">
              {project.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#646970] hover:bg-[#F3F3F0] hover:text-[#101010]"
            aria-label="Close publish dialog"
          >
            <X size={19} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f6f3ee] p-4 sm:p-6">
          <PublishPanel
            project={project}
            onPublishingConfigChange={onPublishingConfigChange}
            compact
          />
        </div>
      </div>
    </div>
  );
}
